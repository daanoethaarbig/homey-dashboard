using System.Globalization;
using System.Text.Json;
using HomeyDash.Api.Settings;

namespace HomeyDash.Api.Info;

public record CurrentWeather(double Temperature, double ApparentTemperature, int Code, bool IsDay, double WindSpeed, int Humidity);
public record HourWeather(string Time, double Temperature, int Code, int PrecipitationProbability);
public record DayWeather(string Date, int Code, double Max, double Min, int PrecipitationProbability, string Sunrise, string Sunset);
public record WeatherDto(string? Location, CurrentWeather Current, List<HourWeather> Hourly, List<DayWeather> Daily, DateTimeOffset FetchedAt);
public record GeoResult(string Name, string? Region, string? Country, double Latitude, double Longitude);

/// <summary>
/// Open-Meteo (free, no API key). One request per 10 minutes regardless of how many screens are open.
/// </summary>
public class WeatherService(HttpClient http, SettingsStore settings, ILogger<WeatherService> log)
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private (string Key, WeatherDto Data)? _cache;

    public async Task<WeatherDto?> GetAsync(CancellationToken ct)
    {
        var w = settings.Get().Weather;
        if (w.Latitude is not { } lat || w.Longitude is not { } lon) return null;
        var key = $"{lat:F3},{lon:F3}";

        await _gate.WaitAsync(ct);
        try
        {
            if (_cache is { } c && c.Key == key && DateTimeOffset.UtcNow - c.Data.FetchedAt < TimeSpan.FromMinutes(10)) return c.Data;
            var inv = CultureInfo.InvariantCulture;
            var url = "https://api.open-meteo.com/v1/forecast" +
                      $"?latitude={lat.ToString(inv)}&longitude={lon.ToString(inv)}" +
                      "&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m" +
                      "&hourly=temperature_2m,weather_code,precipitation_probability" +
                      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset" +
                      "&timezone=auto&forecast_days=6";
            try
            {
                await using var s = await http.GetStreamAsync(url, ct);
                using var doc = await JsonDocument.ParseAsync(s, cancellationToken: ct);
                var data = Parse(doc.RootElement, w.LocationName);
                _cache = (key, data);
                return data;
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
            {
                log.LogWarning("Weather fetch failed: {Message}", ex.Message);
                return _cache?.Data; // stale is better than nothing
            }
        }
        finally { _gate.Release(); }
    }

    public async Task<List<GeoResult>> SearchAsync(string query, CancellationToken ct)
    {
        var url = $"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(query)}&count=6&language=nl&format=json";
        await using var s = await http.GetStreamAsync(url, ct);
        using var doc = await JsonDocument.ParseAsync(s, cancellationToken: ct);
        if (!doc.RootElement.TryGetProperty("results", out var results)) return [];
        return results.EnumerateArray().Select(r => new GeoResult(
            r.GetProperty("name").GetString() ?? "",
            r.TryGetProperty("admin1", out var a) ? a.GetString() : null,
            r.TryGetProperty("country", out var c) ? c.GetString() : null,
            r.GetProperty("latitude").GetDouble(), r.GetProperty("longitude").GetDouble())).ToList();
    }

    private static WeatherDto Parse(JsonElement root, string? location)
    {
        var cur = root.GetProperty("current");
        var current = new CurrentWeather(
            cur.GetProperty("temperature_2m").GetDouble(), cur.GetProperty("apparent_temperature").GetDouble(),
            cur.GetProperty("weather_code").GetInt32(), cur.GetProperty("is_day").GetInt32() == 1,
            cur.GetProperty("wind_speed_10m").GetDouble(), (int)cur.GetProperty("relative_humidity_2m").GetDouble());

        // Hourly: the next 12 hours from the current hour (times are local to the location, no offset).
        var h = root.GetProperty("hourly");
        var times = h.GetProperty("time").EnumerateArray().Select(x => x.GetString()!).ToList();
        var nowHour = cur.GetProperty("time").GetString()![..13]; // "2026-12-02T14"
        var startIdx = Math.Max(0, times.FindIndex(t => string.CompareOrdinal(t[..13], nowHour) >= 0));
        var hourly = Enumerable.Range(startIdx, Math.Min(12, times.Count - startIdx)).Select(i => new HourWeather(
            times[i], Num(h, "temperature_2m", i), (int)Num(h, "weather_code", i), (int)Num(h, "precipitation_probability", i))).ToList();

        var d = root.GetProperty("daily");
        var days = d.GetProperty("time").GetArrayLength();
        var daily = Enumerable.Range(0, days).Select(i => new DayWeather(
            d.GetProperty("time")[i].GetString()!, (int)Num(d, "weather_code", i), Num(d, "temperature_2m_max", i),
            Num(d, "temperature_2m_min", i), (int)Num(d, "precipitation_probability_max", i),
            d.GetProperty("sunrise")[i].GetString()!, d.GetProperty("sunset")[i].GetString()!)).ToList();

        return new WeatherDto(location, current, hourly, daily, DateTimeOffset.UtcNow);
    }

    private static double Num(JsonElement obj, string prop, int i) =>
        obj.GetProperty(prop)[i] is { ValueKind: JsonValueKind.Number } v ? v.GetDouble() : 0;
}
