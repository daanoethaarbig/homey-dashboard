using System.Text.Json;
using HomeyDash.Api.Settings;

namespace HomeyDash.Api.Info;

/// <summary>Price in €/kWh for the hour starting at Start.</summary>
public record PriceHour(DateTimeOffset Start, double Price);
/// <summary>Hours already include Markup.</summary>
public record EnergyPricesDto(List<PriceHour> Hours, double Markup, DateTimeOffset FetchedAt);

/// <summary>
/// Dutch day-ahead electricity prices from EnergyZero (free, no API key), incl. btw, for today and tomorrow.
/// Tomorrow is published around 13:00–15:00. Cached 30 minutes; refetched sooner while tomorrow is missing in the afternoon.
/// </summary>
public class EnergyPriceService(HttpClient http, SettingsStore settings, ILogger<EnergyPriceService> log)
{
    private static readonly TimeZoneInfo Amsterdam = FindAmsterdam();
    private readonly SemaphoreSlim _gate = new(1, 1);
    private (DateOnly Day, List<PriceHour> Hours, DateTimeOffset FetchedAt)? _cache;

    public async Task<EnergyPricesDto?> GetAsync(CancellationToken ct)
    {
        var markup = settings.Get().EnergyPrice.Markup;
        var localNow = TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, Amsterdam);
        var today = DateOnly.FromDateTime(localNow.DateTime);

        await _gate.WaitAsync(ct);
        try
        {
            if (_cache is not { } c || c.Day != today || IsStale(c.Hours, c.FetchedAt, localNow, today))
            {
                try
                {
                    var from = StartOfDayUtc(today);
                    var till = StartOfDayUtc(today.AddDays(2)).AddMilliseconds(-1);
                    var url = "https://api.energyzero.nl/v1/energyprices" +
                              $"?fromDate={from:yyyy-MM-ddTHH:mm:ss.fffZ}&tillDate={till:yyyy-MM-ddTHH:mm:ss.fffZ}&interval=4&usageType=1&inclBtw=true";
                    var hours = Parse(await http.GetStringAsync(url, ct));
                    if (hours.Count > 0) _cache = (today, hours, DateTimeOffset.UtcNow);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested) // network or an answer we cannot read
                {
                    log.LogWarning("Energy prices fetch failed: {Message}", ex.Message);
                }
            }
            if (_cache is not { } data) return null;
            return new EnergyPricesDto(data.Hours.Select(h => h with { Price = Math.Round(h.Price + markup, 4) }).ToList(), markup, data.FetchedAt);
        }
        finally { _gate.Release(); }
    }

    private static bool IsStale(List<PriceHour> hours, DateTimeOffset fetchedAt, DateTimeOffset localNow, DateOnly today)
    {
        var age = DateTimeOffset.UtcNow - fetchedAt;
        if (age > TimeSpan.FromMinutes(30)) return true;
        var tomorrowMissing = hours.All(h => h.Start < StartOfDayUtc(today.AddDays(1)));
        return tomorrowMissing && localNow.Hour >= 13 && age > TimeSpan.FromMinutes(5);
    }

    private static DateTimeOffset StartOfDayUtc(DateOnly day)
    {
        var local = day.ToDateTime(TimeOnly.MinValue);
        return new DateTimeOffset(local, Amsterdam.GetUtcOffset(local)).ToUniversalTime();
    }

    /// <summary>Reads Prices[].readingDate/price; quarter-hour prices are averaged per hour; unreadable entries are skipped.</summary>
    public static List<PriceHour> Parse(string json)
    {
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.GetProperty("Prices").EnumerateArray()
            .Where(p => p.TryGetProperty("readingDate", out var d) && d.ValueKind == JsonValueKind.String && d.TryGetDateTimeOffset(out _)
                        && p.TryGetProperty("price", out var v) && v.ValueKind == JsonValueKind.Number)
            .Select(p => (At: p.GetProperty("readingDate").GetDateTimeOffset().ToUniversalTime(), Price: p.GetProperty("price").GetDouble()))
            .GroupBy(p => new DateTimeOffset(p.At.Year, p.At.Month, p.At.Day, p.At.Hour, 0, 0, TimeSpan.Zero))
            .OrderBy(g => g.Key)
            .Select(g => new PriceHour(g.Key, g.Average(p => p.Price)))
            .ToList();
    }

    private static TimeZoneInfo FindAmsterdam()
    {
        foreach (var id in new[] { "Europe/Amsterdam", "W. Europe Standard Time" })
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(id); } catch (Exception) { /* try the next id */ }
        }
        return TimeZoneInfo.Local;
    }
}
