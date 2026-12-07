using HomeyDash.Api.Settings;
using Ical.Net;
using Ical.Net.CalendarComponents;
using Ical.Net.DataTypes;

namespace HomeyDash.Api.Info;

/// <summary>Date = "yyyy-MM-dd"; Type = the event title ("GFT", "Oud papier", …).</summary>
public record WastePickup(string Date, string Type);

/// <summary>Waste collection days from the afvalkalender's iCal link in the settings.</summary>
public class WasteService(IcalLoader ical, SettingsStore settings, ILogger<WasteService> log)
{
    /// <summary>Null when no link is set or the calendar cannot be read.</summary>
    public async Task<List<WastePickup>?> GetAsync(int days, CancellationToken ct)
    {
        var url = settings.Get().Waste.CalendarUrl;
        if (string.IsNullOrWhiteSpace(url)) return null;
        try
        {
            var cal = await ical.LoadAsync(url.Trim(), ct);
            return Pickups(cal, DateOnly.FromDateTime(DateTime.Now), days);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested) // network, or a calendar Ical.Net cannot read
        {
            log.LogWarning("Waste calendar failed: {Message}", ex.Message);
            return null;
        }
    }

    /// <summary>Pickups from `from` up to and including `from + days − 1`, by date, then type.</summary>
    public static List<WastePickup> Pickups(Calendar cal, DateOnly from, int days)
    {
        var start = new CalDateTime(from.ToDateTime(TimeOnly.MinValue), false);
        var until = new CalDateTime(from.AddDays(days).ToDateTime(TimeOnly.MinValue), false);
        return cal.GetOccurrences(start).TakeWhileBefore(until)
            .Where(o => o.Source is CalendarEvent)
            .Select(o => new WastePickup(
                o.Period.StartTime.Date.ToString("yyyy-MM-dd"),
                string.IsNullOrWhiteSpace(((CalendarEvent)o.Source).Summary) ? "Afval" : ((CalendarEvent)o.Source).Summary!.Trim()))
            .Where(p => string.CompareOrdinal(p.Date, from.ToString("yyyy-MM-dd")) >= 0)
            .Distinct()
            .OrderBy(p => p.Date, StringComparer.Ordinal).ThenBy(p => p.Type, StringComparer.Ordinal)
            .ToList();
    }
}
