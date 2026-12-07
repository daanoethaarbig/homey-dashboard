using HomeyDash.Api.Settings;
using Ical.Net;
using Ical.Net.CalendarComponents;
using Ical.Net.DataTypes;

namespace HomeyDash.Api.Info;

/// <summary>Start/End: ISO UTC for timed events, "yyyy-MM-dd" for all-day events (End exclusive).</summary>
public record CalendarEventDto(string Title, string Start, string End, bool AllDay, string? Location, string Calendar, string Color, bool Busy = false);
public record CalendarDto(List<CalendarEventDto> Events, List<string> Errors);

/// <summary>Reads private iCal links (e.g. Google Calendar "secret address in iCal format"). Cached 5 minutes per link.</summary>
public class CalendarService(IcalLoader ical, SettingsStore settings, GoogleCalendarClient google, MicrosoftCalendarClient microsoft, ILogger<CalendarService> log)
{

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
                var cal = await ical.LoadAsync(src.Url, ct);
                events.AddRange(FromIcal(cal, src, from, until));
            }
            catch (Exception ex)
            {
                log.LogWarning("Calendar {Name} failed: {Message}", src.Name, ex.Message);
                errors.Add($"{src.Name}: {ex.Message}");
            }
        }
        // Google Agenda accounts connected with OAuth (see GoogleController).
        var (googleEvents, googleErrors) = await google.GetEventsAsync(from.AsUtc, until.AsUtc, ct);
        events.AddRange(googleEvents);
        errors.AddRange(googleErrors);

        // Outlook accounts after Google: this order decides who wins when duplicates are merged.
        var (microsoftEvents, microsoftErrors) = await microsoft.GetEventsAsync(from.AsUtc, until.AsUtc, ct);
        events.AddRange(microsoftEvents);
        errors.AddRange(microsoftErrors);

        return new CalendarDto(CalendarEvents.Finish(events), errors);
    }

    public static IEnumerable<CalendarEventDto> FromIcal(Calendar cal, CalendarSource src, CalDateTime from, CalDateTime until)
    {
        foreach (var o in cal.GetOccurrences(from).TakeWhileBefore(until))
        {
            if (o.Source is not CalendarEvent e) continue;
            var start = o.Period.StartTime;
            var end = o.Period.EffectiveEndTime ?? start;
            var allDay = !start.HasTime;
            var priv = string.Equals(e.Class, "PRIVATE", StringComparison.OrdinalIgnoreCase)
                       || string.Equals(e.Class, "CONFIDENTIAL", StringComparison.OrdinalIgnoreCase);
            yield return new CalendarEventDto(
                string.IsNullOrWhiteSpace(e.Summary) ? "(geen titel)" : e.Summary,
                allDay ? start.Date.ToString("yyyy-MM-dd") : start.AsUtc.ToString("o"),
                allDay ? end.Date.ToString("yyyy-MM-dd") : end.AsUtc.ToString("o"),
                allDay, e.Location, src.Name, src.Color, CalendarEvents.IsBusy(src.Display, priv));
        }
    }
}
