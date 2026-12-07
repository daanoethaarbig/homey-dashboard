using HomeyDash.Api.Info;
using Ical.Net;

namespace HomeyDash.Api.Tests;

public class WasteServiceTests
{
    private static string AllDay(DateOnly d, string title) =>
        $"BEGIN:VEVENT\r\nUID:{title}{d:yyyyMMdd}\r\nDTSTART;VALUE=DATE:{d:yyyyMMdd}\r\nDTEND;VALUE=DATE:{d.AddDays(1):yyyyMMdd}\r\nSUMMARY:{title}\r\nEND:VEVENT\r\n";

    [Fact]
    public void Pickups_within_the_window_in_date_order()
    {
        var today = new DateOnly(2026, 12, 5);
        var ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\n" +
                  AllDay(today.AddDays(8), "Papier") + AllDay(today.AddDays(1), "GFT") + AllDay(today.AddDays(20), "PMD") +
                  "END:VCALENDAR\r\n";
        var pickups = WasteService.Pickups(Calendar.Load(ics)!, today, 14);
        Assert.Equal([new WastePickup("2026-12-06", "GFT"), new WastePickup("2026-12-13", "Papier")], pickups);
    }

    [Fact]
    public void Pickups_include_today_and_timed_events()
    {
        var today = new DateOnly(2026, 12, 5);
        var ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\n" + AllDay(today, "Restafval") +
                  "BEGIN:VEVENT\r\nUID:t1\r\nDTSTART:20261207T070000\r\nDTEND:20261207T080000\r\nSUMMARY:Oud papier\r\nEND:VEVENT\r\n" +
                  "END:VCALENDAR\r\n";
        var pickups = WasteService.Pickups(Calendar.Load(ics)!, today, 14);
        Assert.Equal([new WastePickup("2026-12-05", "Restafval"), new WastePickup("2026-12-07", "Oud papier")], pickups);
    }
}
