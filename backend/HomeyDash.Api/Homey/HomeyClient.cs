using System.Net.Http.Json;
using System.Text.Json;

namespace HomeyDash.Api.Homey;

public class HomeyException(string message, int? statusCode = null, Exception? inner = null) : Exception(message, inner)
{
    public int? StatusCode { get; } = statusCode;
}

public record CapabilityInfo(string Id, string Title, string Type, string? Units, double? Min, double? Max,
    double? Step, int? Decimals, bool Setable, bool Getable, JsonElement Value);
public record DeviceInfo(string Id, string Name, string? Class, string? ZoneId, string? ZoneName, bool Available,
    List<CapabilityInfo> Capabilities);
public record FlowInfo(string Id, string Name, bool Advanced, bool Enabled, bool Triggerable);
public record MoodInfo(string Id, string Name, string? ZoneId);
public record ZoneInfo(string Id, string Name, string? ParentId, int Index, string? Icon);
public record InsightLogInfo(string Uri, string Id, string Title, string? OwnerName, string? Units, int? Decimals);
public record InsightPoint(string T, double? V);
public record NotificationInfo(string Id, string Excerpt, string? DateCreated, string? OwnerName);
public record VariableInfo(string Id, string Name, string Type, JsonElement Value);

/// <summary>
/// Thin wrapper around the Homey Web API v3 (local). Paths are taken from the HomeyAPIV3Local docs
/// (athombv.github.io/node-homey-api). Every list endpoint returns an object keyed by id.
/// </summary>
public class HomeyClient(HttpClient http, ILogger<HomeyClient> log)
{
    // ---------- raw ----------

    /// <summary>GET /api/manager/devices/device. The caller must dispose the document.</summary>
    public Task<JsonDocument> GetDevicesRawAsync(CancellationToken ct = default) =>
        GetDocAsync("manager/devices/device", ct);

    public async Task SetCapabilityAsync(string deviceId, string capability, JsonElement value, CancellationToken ct = default)
    {
        var path = $"manager/devices/device/{Uri.EscapeDataString(deviceId)}/capability/{Uri.EscapeDataString(capability)}";
        using var res = await Send(() => http.PutAsJsonAsync(path, new { value }, ct));
        await EnsureOk(res, path, ct);
    }

    public async Task TriggerFlowAsync(string flowId, bool advanced, CancellationToken ct = default)
    {
        var path = advanced
            ? $"manager/flow/advancedflow/{Uri.EscapeDataString(flowId)}/trigger"
            : $"manager/flow/flow/{Uri.EscapeDataString(flowId)}/trigger";
        using var res = await Send(() => http.PostAsync(path, null, ct));
        await EnsureOk(res, path, ct);
    }

    /// <summary>POST /api/manager/moods/mood/:id/set (ManagerMoods.setMood).</summary>
    public async Task SetMoodAsync(string moodId, CancellationToken ct = default)
    {
        var path = $"manager/moods/mood/{Uri.EscapeDataString(moodId)}/set";
        using var res = await Send(() => http.PostAsync(path, null, ct));
        await EnsureOk(res, path, ct);
    }

    // ---------- shaped for the editor ----------

    public async Task<List<ZoneInfo>> GetZonesAsync(CancellationToken ct = default)
    {
        using var doc = await GetDocAsync("manager/zones/zone", ct);
        // Homey's own "index" when it has one, else by name (Homey returns zones keyed by uuid, in no useful order).
        // Index in the result = that final position, so the frontend can simply sort on it.
        return doc.RootElement.EnumerateObject()
            .Select(z => (Id: z.Name, Name: Str(z.Value, "name") ?? z.Name, Parent: Str(z.Value, "parent"),
                Index: Num(z.Value, "index"), Icon: Str(z.Value, "icon")))
            .OrderBy(z => z.Index ?? double.MaxValue).ThenBy(z => z.Name, StringComparer.CurrentCultureIgnoreCase)
            .Select((z, i) => new ZoneInfo(z.Id, z.Name, z.Parent, i, z.Icon))
            .ToList();
    }

    public async Task<List<DeviceInfo>> GetDevicesAsync(CancellationToken ct = default)
    {
        var zones = (await GetZonesAsync(ct)).ToDictionary(z => z.Id, z => z.Name);
        using var doc = await GetDevicesRawAsync(ct);
        var list = new List<DeviceInfo>();
        foreach (var d in doc.RootElement.EnumerateObject())
        {
            var caps = new List<CapabilityInfo>();
            if (d.Value.TryGetProperty("capabilitiesObj", out var capsObj) && capsObj.ValueKind == JsonValueKind.Object)
                foreach (var c in capsObj.EnumerateObject())
                {
                    var v = c.Value;
                    caps.Add(new CapabilityInfo(c.Name, Str(v, "title") ?? c.Name, Str(v, "type") ?? "string",
                        Str(v, "units"), Num(v, "min"), Num(v, "max"), Num(v, "step"), (int?)Num(v, "decimals"),
                        Bool(v, "setable") ?? false, Bool(v, "getable") ?? true,
                        v.TryGetProperty("value", out var val) ? val.Clone() : DeviceStateCache.JsonNull));
                }
            var zoneId = Str(d.Value, "zone");
            // A socket with "what's plugged in" set (e.g. a lamp) keeps class "socket" and gets virtualClass "light".
            var cls = Str(d.Value, "virtualClass") ?? Str(d.Value, "class");
            list.Add(new DeviceInfo(d.Name, Str(d.Value, "name") ?? d.Name, cls, zoneId,
                zoneId != null && zones.TryGetValue(zoneId, out var zn) ? zn : null,
                Bool(d.Value, "available") ?? true, caps));
        }
        return list.OrderBy(x => x.ZoneName).ThenBy(x => x.Name).ToList();
    }

    public async Task<List<FlowInfo>> GetFlowsAsync(CancellationToken ct = default)
    {
        var result = new List<FlowInfo>();
        foreach (var (path, advanced) in new[] { ("manager/flow/flow", false), ("manager/flow/advancedflow", true) })
        {
            using var doc = await GetDocAsync(path, ct);
            foreach (var f in doc.RootElement.EnumerateObject())
                result.Add(new FlowInfo(f.Name, Str(f.Value, "name") ?? f.Name, advanced,
                    Bool(f.Value, "enabled") ?? true,
                    // Not verified in the docs: if the property is missing we assume the flow can be started.
                    Bool(f.Value, "triggerable") ?? true));
        }
        return result.OrderBy(f => f.Name).ToList();
    }

    public async Task<List<MoodInfo>> GetMoodsAsync(CancellationToken ct = default)
    {
        using var doc = await GetDocAsync("manager/moods/mood", ct);
        return doc.RootElement.EnumerateObject()
            .Select(m => new MoodInfo(m.Name, Str(m.Value, "name") ?? m.Name, Str(m.Value, "zone")))
            .OrderBy(m => m.Name).ToList();
    }

    // ---------- insights ----------

    /// <summary>GET /api/manager/insights/log. Only numeric logs (charts). Homey Pro returns an array of
    /// { id: "&lt;ownerUri&gt;:&lt;capability&gt;", ownerUri, ownerName, type, title, units, decimals };
    /// an object keyed by id is accepted too.</summary>
    public async Task<List<InsightLogInfo>> GetInsightLogsAsync(CancellationToken ct = default)
    {
        using var doc = await GetDocAsync("manager/insights/log", ct);
        var root = doc.RootElement;
        var items = root.ValueKind switch
        {
            JsonValueKind.Array => root.EnumerateArray().Select(e => (Key: (string?)null, Value: e)).ToList(),
            JsonValueKind.Object => root.EnumerateObject().Select(p => (Key: (string?)p.Name, Value: p.Value)).ToList(),
            _ => [],
        };
        var list = new List<InsightLogInfo>();
        foreach (var (key, v) in items)
        {
            if (v.ValueKind != JsonValueKind.Object) continue;
            if (Str(v, "type") is { } type && type != "number") continue;
            var uri = Str(v, "ownerUri") ?? Str(v, "uri") ?? "";
            var id = Str(v, "id") ?? key;
            if (uri.Length == 0 || id is null) continue;
            list.Add(new InsightLogInfo(uri, FullLogId(uri, id), Str(v, "title") ?? id, Str(v, "ownerName"), Str(v, "units"), (int?)Num(v, "decimals")));
        }
        return list.OrderBy(l => l.OwnerName).ThenBy(l => l.Title).ToList();
    }

    /// <summary>The entry endpoint needs the full log id ("&lt;ownerUri&gt;:&lt;capability&gt;"), not just the capability.</summary>
    private static string FullLogId(string uri, string id) =>
        id.StartsWith(uri + ":", StringComparison.Ordinal) ? id : $"{uri}:{id}";

    /// <summary>GET /api/manager/insights/log/:ownerUri/:fullId/entry?resolution=… Homey Pro answers
    /// { updatesIn, values: [ { t, v } ] }; [ [t, v] ] and a bare array are accepted too.</summary>
    public async Task<List<InsightPoint>> GetInsightEntriesAsync(string uri, string id, string resolution, CancellationToken ct = default)
    {
        id = FullLogId(uri, id); // widgets saved with only the capability id keep working
        var path = $"manager/insights/log/{Uri.EscapeDataString(uri)}/{Uri.EscapeDataString(id)}/entry?resolution={Uri.EscapeDataString(resolution)}";
        using var doc = await GetDocAsync(path, ct);
        var root = doc.RootElement;
        var values = root.ValueKind == JsonValueKind.Array ? root
            : root.ValueKind == JsonValueKind.Object && root.TryGetProperty("values", out var vs) ? vs : default;
        var points = new List<InsightPoint>();
        if (values.ValueKind != JsonValueKind.Array) return points;
        foreach (var p in values.EnumerateArray())
        {
            JsonElement t, v;
            if (p.ValueKind == JsonValueKind.Object && p.TryGetProperty("t", out t) && p.TryGetProperty("v", out v)) { }
            else if (p.ValueKind == JsonValueKind.Array && p.GetArrayLength() >= 2) { t = p[0]; v = p[1]; }
            else continue;
            var time = t.ValueKind == JsonValueKind.String ? t.GetString()
                : t.ValueKind == JsonValueKind.Number ? DateTimeOffset.FromUnixTimeMilliseconds((long)t.GetDouble()).ToString("o") : null;
            if (time is null) continue;
            points.Add(new InsightPoint(time, v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null));
        }
        return points;
    }

    // ---------- notifications ----------

    /// <summary>GET /api/manager/notifications/notification, newest first.</summary>
    public async Task<List<NotificationInfo>> GetNotificationsAsync(int take, CancellationToken ct = default)
    {
        using var doc = await GetDocAsync("manager/notifications/notification", ct);
        return doc.RootElement.EnumerateObject()
            .Select(n => new NotificationInfo(n.Name, Str(n.Value, "excerpt") ?? "", Str(n.Value, "dateCreated"), Str(n.Value, "ownerName")))
            .OrderByDescending(n => DateTimeOffset.TryParse(n.DateCreated, out var d) ? d : DateTimeOffset.MinValue)
            .Take(take).ToList();
    }

    // ---------- logic variables ----------

    /// <summary>GET /api/manager/logic/variable. The caller must dispose the document.</summary>
    public Task<JsonDocument> GetVariablesRawAsync(CancellationToken ct = default) => GetDocAsync("manager/logic/variable", ct);

    public async Task<List<VariableInfo>> GetVariablesAsync(CancellationToken ct = default)
    {
        using var doc = await GetVariablesRawAsync(ct);
        return doc.RootElement.EnumerateObject()
            .Select(v => new VariableInfo(v.Name, Str(v.Value, "name") ?? v.Name, Str(v.Value, "type") ?? "string",
                v.Value.TryGetProperty("value", out var val) ? val.Clone() : DeviceStateCache.JsonNull))
            .OrderBy(v => v.Name).ToList();
    }

    /// <summary>PUT /api/manager/logic/variable/:id. Docs name the body parameter "variable" but show no JSON,
    /// so { variable: { value } } is tried first and { value } as fallback.</summary>
    public async Task SetVariableAsync(string id, JsonElement value, CancellationToken ct = default)
    {
        var path = $"manager/logic/variable/{Uri.EscapeDataString(id)}";
        using (var res = await Send(() => http.PutAsJsonAsync(path, new { variable = new { value } }, ct)))
        {
            if (res.IsSuccessStatusCode) return;
            if ((int)res.StatusCode is not (400 or 422)) { await EnsureOk(res, path, ct); return; }
        }
        using var res2 = await Send(() => http.PutAsJsonAsync(path, new { value }, ct));
        await EnsureOk(res2, path, ct);
    }

    // ---------- helpers ----------

    private async Task<JsonDocument> GetDocAsync(string path, CancellationToken ct)
    {
        using var res = await Send(() => http.GetAsync(path, HttpCompletionOption.ResponseHeadersRead, ct));
        await EnsureOk(res, path, ct);
        await using var stream = await res.Content.ReadAsStreamAsync(ct);
        return await JsonDocument.ParseAsync(stream, cancellationToken: ct);
    }

    private static async Task<HttpResponseMessage> Send(Func<Task<HttpResponseMessage>> send)
    {
        try { return await send(); }
        catch (HttpRequestException ex) { throw new HomeyException($"Homey unreachable: {ex.Message}", null, ex); }
        catch (TaskCanceledException ex) when (ex.InnerException is TimeoutException)
        { throw new HomeyException("Homey request timed out", null, ex); }
    }

    private async Task EnsureOk(HttpResponseMessage res, string path, CancellationToken ct)
    {
        if (res.IsSuccessStatusCode) return;
        var body = await res.Content.ReadAsStringAsync(ct);
        if (body.Length > 300) body = body[..300];
        log.LogWarning("Homey {Path} returned {Status}: {Body}", path, (int)res.StatusCode, body);
        throw new HomeyException($"Homey returned {(int)res.StatusCode} for {path}: {body}", (int)res.StatusCode);
    }

    private static string? Str(JsonElement e, string p) =>
        e.TryGetProperty(p, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    private static double? Num(JsonElement e, string p) =>
        e.TryGetProperty(p, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null;
    private static bool? Bool(JsonElement e, string p) =>
        e.TryGetProperty(p, out var v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False ? v.GetBoolean() : null;
}
