using System.Collections.Concurrent;
using System.Text.Json;

namespace HomeyDash.Api.Homey;

public record CapabilityChange(string DeviceId, string Capability, JsonElement Value);

/// <summary>Last known value of every device capability. Shared by the poller, the hub and the REST API.</summary>
public class DeviceStateCache
{
    /// <summary>JSON null. A default(JsonElement) cannot be serialized, so missing values use this.</summary>
    public static readonly JsonElement JsonNull = JsonDocument.Parse("null").RootElement.Clone();

    private readonly ConcurrentDictionary<(string Device, string Cap), (string Raw, JsonElement Value)> _values = new();

    public bool HomeyOnline { get; set; }
    public DateTimeOffset? LastPoll { get; set; }

    /// <summary>Stores the value and returns true when it differs from the previous one.</summary>
    public bool Set(string deviceId, string capability, JsonElement value)
    {
        if (value.ValueKind == JsonValueKind.Undefined) value = JsonNull;
        var raw = value.GetRawText();
        var key = (deviceId, capability);
        if (_values.TryGetValue(key, out var old) && old.Raw == raw) return false;
        _values[key] = (raw, value.Clone());
        return true;
    }

    /// <summary>Drops devices that no longer exist in Homey.</summary>
    public void RemoveDevicesExcept(HashSet<string> deviceIds)
    {
        foreach (var key in _values.Keys)
            if (!deviceIds.Contains(key.Device)) _values.TryRemove(key, out _);
    }

    /// <summary>{ deviceId: { capability: value } } for the initial page load.</summary>
    public Dictionary<string, Dictionary<string, JsonElement>> Snapshot() =>
        _values.GroupBy(kv => kv.Key.Device)
            .ToDictionary(g => g.Key, g => g.ToDictionary(kv => kv.Key.Cap, kv => kv.Value.Value));
}
