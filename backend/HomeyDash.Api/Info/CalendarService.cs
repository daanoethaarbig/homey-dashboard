using HomeyDash.Api.Settings;
using Ical.Net;
using Ical.Net.CalendarComponents;
using Ical.Net.DataTypes;

namespace HomeyDash.Api.Info;

/// <summary>Start/End: ISO UTC for timed events, "yyyy-MM-dd" for all-day events (End exclusive).</summary>
public record CalendarEventDto(string Title, string Start, string End, bool AllDay, string? Location, string Calendar, string Color);
public record CalendarDto(List<CalendarEventDto> Events, List<string> Errors);

/// <summary>Reads private iCal links (e.g. Google Calendar "secret address in iCal format"). Cached 5 minutes per link.</summary>
public class CalendarService(HttpClient http, SettingsStore settings, ILogger<CalendarService> log)
{
    private readonly Dictionary<string, (DateTimeOffset At, Calendar Cal)> _cache = new();
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task<CalendarDto> GetAsync(int days, CancellationToken ct)
    {
        var sources = settings.Get().Calendars.Where(c => !string.IsNullOrWhiteSpace(c.Url)).ToList();
        var events = new List<CalendarEventDto>();
        var errors = new List<string>();
        // From yesterday: events that started earlier but are still running are included; the client drops ended ones.
        var from = new CalDateTime(DateTime.UtcNow.Date.AddDays(-1), true);
        var until = new CalDateTime(DateTime.UtcNow.Date.AddDays(days + 1), true);

        foreach (var src in sources)
        {
            try
            {
                var cal = await LoadAsync(src.Url, ct);
                foreach (var o in cal.GetOccurrences(from).TakeWhileBefore(until))
                {
                    if (o.Source is not CalendarEvent e) continue;
                    var start = o.Period.StartTime;
                    var end = o.Period.EffectiveEndTime ?? start;
                    var allDay = !start.HasTime;
                    events.Add(new CalendarEventDto(
                        string.IsNullOrWhiteSpace(e.Summary) ? "(geen titel)" : e.Summary,
                        allDay ? start.Date.ToString("yyyy-MM-dd") : start.AsUtc.ToString("o"),
                        allDay ? end.Date.ToString("yyyy-MM-dd") : end.AsUtc.ToString("o"),
                        allDay, e.Location, src.Name, src.Color));
                }
            }
            catch (Exception ex)
            {
                log.LogWarning("Calendar {Name} failed: {Message}", src.Name, ex.Message);
                errors.Add($"{src.Name}: {ex.Message}");
            }
        }
        return new CalendarDto(events.OrderBy(e => e.Start, StringComparer.Ordinal).Take(200).ToList(), errors);
    }

    private async Task<Calendar> LoadAsync(string url, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            if (_cache.TryGetValue(url, out var c) && DateTimeOffset.UtcNow - c.At < TimeSpan.FromMinutes(5)) return c.Cal;
            // webcal:// is just https with another name.
            var fetchUrl = url.StartsWith("webcal://", StringComparison.OrdinalIgnoreCase) ? "https://" + url[9..] : url;
            var text = await http.GetStringAsync(fetchUrl, ct);
            var cal = Calendar.Load(text) ?? throw new InvalidDataException("Geen geldige iCal-agenda");
            _cache[url] = (DateTimeOffset.UtcNow, cal);
            return cal;
        }
        finally { _gate.Release(); }
    }
}
