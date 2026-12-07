using Ical.Net;

namespace HomeyDash.Api.Info;

/// <summary>
/// Fetches and parses iCal links (webcal:// is https with another name). Cached 5 minutes per link;
/// when a refetch fails, the last good calendar is returned.
/// </summary>
public class IcalLoader(HttpClient http, TimeProvider? time = null)
{
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly Dictionary<string, (DateTimeOffset At, Calendar Cal)> _cache = new();
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<Calendar> LoadAsync(string url, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var hasCache = _cache.TryGetValue(url, out var c);
            if (hasCache && _time.GetUtcNow() - c.At < TimeSpan.FromMinutes(5)) return c.Cal;
            var fetchUrl = url.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase) ? "https://" + url[9..] : url;
            string text;
            try { text = await http.GetStringAsync(fetchUrl, ct); }
            catch (Exception ex) when (hasCache && !ct.IsCancellationRequested && ex is HttpRequestException or TaskCanceledException)
            {
                return c.Cal; // the source is down: stale is better than nothing
            }
            var cal = Calendar.Load(text) ?? throw new InvalidDataException("Geen geldige iCal-agenda");
            _cache[url] = (_time.GetUtcNow(), cal);
            return cal;
        }
        finally { _gate.Release(); }
    }
}
