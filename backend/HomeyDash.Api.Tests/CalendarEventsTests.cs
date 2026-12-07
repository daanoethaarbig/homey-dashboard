using System.Text.Json;
using HomeyDash.Api.Info;
using HomeyDash.Api.Settings;
using Ical.Net;
using Ical.Net.DataTypes;

namespace HomeyDash.Api.Tests;

public class CalendarEventsTests
{
    [Fact] public void Busy_event_shows_Bezet_without_location()
    {
        var r = CalendarEvents.Finish([new("Tandarts", "2026-12-07T09:00:00.0000000Z", "2026-12-07T10:00:00.0000000Z", false, "Utrecht", "Werk", "#111111", Busy: true)]);
        Assert.Equal("Bezet", r[0].Title); Assert.Null(r[0].Location);
    }
    [Fact] public void Same_event_in_two_calendars_is_shown_once_with_first_colour()
    {
        var a = new CalendarEventDto("Etentje", "2026-12-07T18:00:00.0000000Z", "2026-12-07T20:00:00.0000000Z", false, null, "Gezin", "#aa0000");
        var b = a with { Calendar = "Outlook", Color = "#0000aa" };
        var r = CalendarEvents.Finish([a, b]);
        Assert.Single(r); Assert.Equal("#aa0000", r[0].Color); Assert.Equal("Etentje", r[0].Title);
    }
    [Fact] public void Duplicate_where_one_copy_is_busy_becomes_Bezet()
    {
        var a = new CalendarEventDto("Overleg", "2026-12-07T09:00:00.0000000Z", "2026-12-07T10:00:00.0000000Z", false, "Kamer 3", "Gezin", "#aa0000");
        var r = CalendarEvents.Finish([a, a with { Busy = true }]);
        Assert.Single(r); Assert.Equal("Bezet", r[0].Title); Assert.Null(r[0].Location);
    }
    [Fact] public void Busy_all_day_event_is_also_Bezet()
    {
        var r = CalendarEvents.Finish([new("Vakantie", "2026-12-07", "2026-12-08", true, null, "Werk", "#111111", Busy: true)]);
        Assert.Equal("Bezet", r[0].Title); Assert.True(r[0].AllDay);
    }
    [Fact] public void Different_times_are_not_merged()
    {
        var a = new CalendarEventDto("Sport", "2026-12-07T09:00:00.0000000Z", "2026-12-07T10:00:00.0000000Z", false, null, "A", "#111111");
        Assert.Equal(2, CalendarEvents.Finish([a, a with { Start = "2026-12-08T09:00:00.0000000Z", End = "2026-12-08T10:00:00.0000000Z" }]).Count);
    }
    [Fact] public void Result_is_sorted_by_start_and_capped_at_200()
    {
        var events = Enumerable.Range(0, 250).Reverse()
            .Select(i => new CalendarEventDto($"E{i}", new DateTime(2026, 12, 7, 0, 0, 0, DateTimeKind.Utc).AddMinutes(i).ToString("o"),
                new DateTime(2026, 12, 7, 0, 0, 0, DateTimeKind.Utc).AddMinutes(i + 1).ToString("o"), false, null, "A", "#111111"));
        var r = CalendarEvents.Finish(events);
        Assert.Equal(200, r.Count);
        Assert.Equal("E0", r[0].Title);
        Assert.Equal("E199", r[^1].Title);
    }

    private static string Ics(string extra) =>
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:test\r\nBEGIN:VEVENT\r\nUID:x1\r\nDTSTART:20261207T090000Z\r\nDTEND:20261207T100000Z\r\nSUMMARY:Geheim\r\nLOCATION:Thuis\r\n" +
        extra + "END:VEVENT\r\nEND:VCALENDAR\r\n";
    private static List<CalendarEventDto> Read(string ics, CalendarDisplay display = CalendarDisplay.Full) =>
        CalendarService.FromIcal(Calendar.Load(ics)!, new CalendarSource { Name = "T", Color = "#111111", Display = display },
            new CalDateTime(new DateTime(2026, 12, 6, 0, 0, 0, DateTimeKind.Utc), true),
            new CalDateTime(new DateTime(2026, 12, 9, 0, 0, 0, DateTimeKind.Utc), true)).ToList();

    [Fact] public void Private_ical_event_is_busy()
    {
        Assert.True(Assert.Single(Read(Ics("CLASS:PRIVATE\r\n"))).Busy);
        Assert.True(Assert.Single(Read(Ics("CLASS:confidential\r\n"))).Busy);
        Assert.False(Assert.Single(Read(Ics(""))).Busy);
        Assert.False(Assert.Single(Read(Ics("CLASS:PUBLIC\r\n"))).Busy);
        Assert.True(Assert.Single(Read(Ics(""), CalendarDisplay.Busy)).Busy);
    }

    [Fact] public void Display_serializes_camelCase_and_defaults_to_Full()
    {
        Assert.Equal("\"busy\"", JsonSerializer.Serialize(CalendarDisplay.Busy));
        Assert.Equal("\"full\"", JsonSerializer.Serialize(CalendarDisplay.Full));
        var src = JsonSerializer.Deserialize<CalendarSource>("{\"name\":\"A\",\"url\":\"u\"}", new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        Assert.Equal(CalendarDisplay.Full, src.Display);
        Assert.Equal(CalendarDisplay.Busy, JsonSerializer.Deserialize<CalendarSource>("{\"display\":\"busy\"}", new JsonSerializerOptions(JsonSerializerDefaults.Web))!.Display);
    }
}
