using System.Globalization;
using HomeyDash.Api.Settings;

namespace HomeyDash.Api.Info;

/// <summary>Time = "HH:mm" local Dutch time, as Buienradar gives it.</summary>
public record RainPoint(string Time, double MmPerHour);
public record RainDto(List<RainPoint> Points, DateTimeOffset FetchedAt);

/// <summary>
/// Buienradar's rain forecast for the next 2 hours in 5-minute steps (free, no API key).
/// Uses the weather location from the settings. Cached 5 minutes; on errors the last data is returned,
/// but never older than 2 hours (Buienradar only gives clock times, so older points would look upcoming).
/// </summary>
public class RainService(HttpClient http, SettingsStore settings, ILogger<RainService> log, TimeProvider? time = null)
{
    private static readonly TimeSpan MaxStale = TimeSpan.FromHours(2);
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private (string Key, RainDto Data)? _cache;

    public async Task<RainDto?> GetAsync(CancellationToken ct)
    {
        var w = settings.Get().Weather;
        if (w.Latitude is not { } lat || w.Longitude is not { } lon) return null;
        var inv = CultureInfo.InvariantCulture;
        var key = $"{lat.ToString("F2", inv)},{lon.ToString("F2", inv)}";

        await _gate.WaitAsync(ct);
        try
        {
            if (_cache is { } c && c.Key == key && _time.GetUtcNow() - c.Data.FetchedAt < TimeSpan.FromMinutes(5)) return c.Data;
            try
            {
                var body = await http.GetStringAsync($"https://gpsgadget.buienradar.nl/data/raintext?lat={key.Split(',')[0]}&lon={key.Split(',')[1]}", ct);
                var points = Parse(body);
                if (points.Count == 0) return Stale(key); // an empty answer is an outage, not "dry"
                var data = new RainDto(points, _time.GetUtcNow());
                _cache = (key, data);
                return data;
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
            {
                log.LogWarning("Rain fetch failed: {Message}", ex.Message);
                return Stale(key);
            }
        }
        finally { _gate.Release(); }
    }

    private RainDto? Stale(string key) =>
        _cache is { } c && c.Key == key && _time.GetUtcNow() - c.Data.FetchedAt < MaxStale ? c.Data : null;

    /// <summary>Lines "077|14:10": 0–255, mm/h = 10^((value − 109) / 32); 0 is dry.</summary>
    public static List<RainPoint> Parse(string body)
    {
        var points = new List<RainPoint>();
        foreach (var raw in body.Split('\n'))
        {
            var parts = raw.Trim().Split('|');
            if (parts.Length != 2 || !int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var v)) continue;
            if (!TimeOnly.TryParseExact(parts[1], "HH:mm", out _)) continue;
            points.Add(new RainPoint(parts[1], v <= 0 ? 0 : Math.Pow(10, (v - 109) / 32.0)));
        }
        return points;
    }
}
