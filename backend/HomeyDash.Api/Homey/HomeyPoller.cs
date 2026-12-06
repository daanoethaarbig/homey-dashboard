using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Homey;

/// <summary>
/// Polls all devices, diffs every capability value against the cache and pushes only the changes over SignalR.
/// Polls fast while browsers are connected and slowly when nobody is watching.
/// Can later be replaced by Homey's realtime socket without touching the SignalR side.
/// </summary>
public class HomeyPoller(
    HomeyClient homey,
    DeviceStateCache cache,
    IHubContext<HomeyHub> hub,
    HubConnectionCounter viewers,
    HomeyPollSignal signal,
    IOptions<HomeyOptions> options,
    ILogger<HomeyPoller> log) : BackgroundService
{
    /// <summary>A single slow answer or network hiccup is normal on a LAN. Only report Homey as offline after
    /// this many failed polls in a row AND this long without a successful poll.</summary>
    private const int OfflineAfterFailures = 3;
    private static readonly TimeSpan OfflineAfter = TimeSpan.FromSeconds(20);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var failures = 0;
        var lastSuccess = DateTimeOffset.UtcNow;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                await PollOnceAsync(ct);
                if (failures >= OfflineAfterFailures) log.LogInformation("Homey reachable again after {Failures} failed polls", failures);
                failures = 0;
                lastSuccess = DateTimeOffset.UtcNow;
                await SetOnline(true, ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception ex)
            {
                failures++;
                // Every failure is logged briefly (to see what goes wrong); the full exception only now and then.
                if (failures == 1 || failures % 30 == 0) log.LogWarning(ex, "Polling Homey failed ({Failures}x)", failures);
                else log.LogInformation("Polling Homey failed ({Failures}x): {Message}", failures, ex.Message);
                if (failures >= OfflineAfterFailures && DateTimeOffset.UtcNow - lastSuccess >= OfflineAfter)
                    await SetOnline(false, ct);
            }

            var o = options.Value;
            var seconds = viewers.Count > 0 ? o.PollIntervalSeconds : o.IdlePollIntervalSeconds;
            // First failures: retry at the normal pace (it is usually a hiccup). Then back off while offline.
            if (failures >= OfflineAfterFailures) seconds = Math.Min(30, seconds * Math.Min(failures, 10));
            try { await signal.WaitAsync(TimeSpan.FromSeconds(seconds), ct); }
            catch (OperationCanceledException) { break; }
        }
    }

    private async Task PollOnceAsync(CancellationToken ct)
    {
        using var doc = await homey.GetDevicesRawAsync(ct);
        var changes = new List<CapabilityChange>();
        var seen = new HashSet<string>();

        foreach (var device in doc.RootElement.EnumerateObject())
        {
            seen.Add(device.Name);
            if (!device.Value.TryGetProperty("capabilitiesObj", out var caps) || caps.ValueKind != JsonValueKind.Object)
                continue;
            foreach (var cap in caps.EnumerateObject())
            {
                var value = cap.Value.TryGetProperty("value", out var v) ? v.Clone() : DeviceStateCache.JsonNull;
                if (cache.Set(device.Name, cap.Name, value))
                    changes.Add(new CapabilityChange(device.Name, cap.Name, value));
            }
        }

        await PollVariablesAsync(changes, seen, ct);

        cache.RemoveDevicesExcept(seen);
        cache.LastPoll = DateTimeOffset.UtcNow;

        if (changes.Count > 0 && viewers.Count > 0)
            await hub.Clients.All.SendAsync("CapabilitiesChanged", changes, ct);
    }

    private bool _variablesFailed;

    /// <summary>Logic variables ride along in the cache as pseudo-device "var:&lt;id&gt;" with capability "value",
    /// so tiles and pop-up rules get them live for free. A missing API-key scope only disables this part.</summary>
    private async Task PollVariablesAsync(List<CapabilityChange> changes, HashSet<string> seen, CancellationToken ct)
    {
        try
        {
            using var doc = await homey.GetVariablesRawAsync(ct);
            foreach (var v in doc.RootElement.EnumerateObject())
            {
                var key = VariableKey(v.Name);
                seen.Add(key);
                var value = v.Value.TryGetProperty("value", out var val) ? val.Clone() : DeviceStateCache.JsonNull;
                if (cache.Set(key, "value", value)) changes.Add(new CapabilityChange(key, "value", value));
            }
            if (_variablesFailed) log.LogInformation("Homey variables readable again");
            _variablesFailed = false;
        }
        catch (HomeyException ex)
        {
            if (!_variablesFailed) log.LogWarning("Reading Homey variables failed (API-key scope?): {Message}", ex.Message);
            _variablesFailed = true;
            foreach (var key in cache.Snapshot().Keys.Where(k => k.StartsWith("var:"))) seen.Add(key); // keep last values
        }
    }

    public static string VariableKey(string id) => "var:" + id;

    private async Task SetOnline(bool online, CancellationToken ct)
    {
        if (cache.HomeyOnline == online) return;
        cache.HomeyOnline = online;
        await hub.Clients.All.SendAsync("HomeyStatus", online, ct);
    }
}
