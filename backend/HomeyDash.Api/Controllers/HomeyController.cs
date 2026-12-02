using HomeyDash.Api.Dtos;
using HomeyDash.Api.Homey;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace HomeyDash.Api.Controllers;

/// <summary>Proxy to Homey. The browser never sees the API key. HomeyException → 502 (see Program.cs).</summary>
[ApiController, Route("api/homey")]
public class HomeyController(HomeyClient homey, DeviceStateCache cache) : ControllerBase
{
    [HttpGet("devices")]
    public Task<List<DeviceInfo>> Devices(CancellationToken ct) => homey.GetDevicesAsync(ct);

    [HttpGet("flows")]
    public Task<List<FlowInfo>> Flows(CancellationToken ct) => homey.GetFlowsAsync(ct);

    [HttpGet("moods")]
    public Task<List<MoodInfo>> Moods(CancellationToken ct) => homey.GetMoodsAsync(ct);

    [HttpGet("zones")]
    public Task<List<ZoneInfo>> Zones(CancellationToken ct) => homey.GetZonesAsync(ct);

    /// <summary>Current values from the poller cache: { online, lastPoll, devices: { id: { cap: value } } }.</summary>
    [HttpGet("state")]
    public object State() => new { online = cache.HomeyOnline, lastPoll = cache.LastPoll, devices = cache.Snapshot() };

    [HttpPut("devices/{deviceId}/capabilities/{capability}")]
    public async Task<IActionResult> SetCapability(string deviceId, string capability, SetCapabilityRequest req,
        [FromServices] IHubContext<HomeyHub> hub, [FromServices] HomeyPollSignal poll, CancellationToken ct)
    {
        await homey.SetCapabilityAsync(deviceId, capability, req.Value, ct);

        // Tell every screen right away instead of waiting for the next poll, then poll to pick up side effects
        // (e.g. a dim change that also flips onoff).
        if (cache.Set(deviceId, capability, req.Value))
            await hub.Clients.All.SendAsync("CapabilitiesChanged",
                new[] { new CapabilityChange(deviceId, capability, req.Value.Clone()) }, ct);
        poll.PollNow();
        return NoContent();
    }

    [HttpPost("flows/{flowId}/trigger")]
    public async Task<IActionResult> TriggerFlow(string flowId, [FromQuery] bool advanced, CancellationToken ct)
    {
        await homey.TriggerFlowAsync(flowId, advanced, ct);
        return NoContent();
    }

    // ---------- insights ----------

    [HttpGet("insights")]
    public Task<List<InsightLogInfo>> InsightLogs(CancellationToken ct) => homey.GetInsightLogsAsync(ct);

    private static readonly HashSet<string> Resolutions =
    [
        "lastHour", "last6Hours", "last24Hours", "last7Days", "last14Days", "last31Days",
        "today", "yesterday", "thisWeek", "lastWeek", "thisMonth", "lastMonth", "thisYear", "lastYear", "last2Years"
    ];

    /// <summary>Data points for one log. Query: uri (e.g. homey:device:&lt;id&gt;), id (e.g. measure_power), resolution.</summary>
    [HttpGet("insights/entries")]
    public async Task<ActionResult<List<InsightPoint>>> InsightEntries(
        [FromQuery] string uri, [FromQuery] string id, [FromQuery] string resolution = "today", CancellationToken ct = default)
    {
        if (!Resolutions.Contains(resolution)) return BadRequest($"Unknown resolution '{resolution}'");
        return await homey.GetInsightEntriesAsync(uri, id, resolution, ct);
    }

    // ---------- notifications ----------

    [HttpGet("notifications")]
    public Task<List<NotificationInfo>> Notifications([FromQuery] int take = 10, CancellationToken ct = default) =>
        homey.GetNotificationsAsync(Math.Clamp(take, 1, 50), ct);

    // ---------- variables ----------

    [HttpGet("variables")]
    public Task<List<VariableInfo>> Variables(CancellationToken ct) => homey.GetVariablesAsync(ct);

    [HttpPut("variables/{id}")]
    public async Task<IActionResult> SetVariable(string id, SetCapabilityRequest req,
        [FromServices] IHubContext<HomeyHub> hub, [FromServices] HomeyPollSignal poll, CancellationToken ct)
    {
        await homey.SetVariableAsync(id, req.Value, ct);
        var key = HomeyPoller.VariableKey(id);
        if (cache.Set(key, "value", req.Value))
            await hub.Clients.All.SendAsync("CapabilitiesChanged", new[] { new CapabilityChange(key, "value", req.Value.Clone()) }, ct);
        poll.PollNow();
        return NoContent();
    }

    [HttpPost("moods/{moodId}/activate")]
    public async Task<IActionResult> ActivateMood(string moodId, [FromServices] HomeyPollSignal poll, CancellationToken ct)
    {
        await homey.SetMoodAsync(moodId, ct);
        poll.PollNow();
        return NoContent();
    }
}
