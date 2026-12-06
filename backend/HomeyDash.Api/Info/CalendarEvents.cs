using HomeyDash.Api.Settings;

namespace HomeyDash.Api.Info;

public static class CalendarEvents
{
    public static bool IsBusy(CalendarDisplay display, bool privateInSource) => display == CalendarDisplay.Busy || privateInSource;

    /// <summary>Merges duplicates (same title/time in several calendars), masks busy events, sorts by start and caps at 200.</summary>
    public static List<CalendarEventDto> Finish(IEnumerable<CalendarEventDto> events) =>
        events.GroupBy(e => (e.Title, e.Start, e.End, e.AllDay))
            .Select(g => g.First() with { Busy = g.Any(e => e.Busy) })
            .Select(e => e.Busy ? e with { Title = "Bezet", Location = null } : e)
            .OrderBy(e => e.Start, StringComparer.Ordinal)
            .Take(200)
            .ToList();
}
