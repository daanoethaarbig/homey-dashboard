using System.Net;
using System.Text.Json;
using HomeyDash.Api.Info;
using HomeyDash.Api.Settings;

namespace HomeyDash.Api.Tests;

public class MicrosoftCalendarTests
{
    [Theory, InlineData("9188040d-6c67-4c5b-b112-36a304b66dad", false), InlineData("72f988bf-0000-0000-0000-000000000000", true), InlineData(null, false)]
    public void Work_tenant(string? tid, bool work) => Assert.Equal(work, MicrosoftCalendarClient.IsWorkTenant(tid));

    [Fact]
    public void Email_falls_back_to_preferred_username()
    {
        using var d = JsonDocument.Parse("""{"preferred_username":"daan@bedrijf.nl"}""");
        Assert.Equal("daan@bedrijf.nl", MicrosoftCalendarClient.EmailFromClaims(d.RootElement));
    }

    [Fact]
    public void Empty_hexColor_gets_default_and_default_calendar_is_primary()
    {
        using var d = JsonDocument.Parse("""{"id":"c1","name":"Agenda","hexColor":"","isDefaultCalendar":true}""");
        var (e, primary) = MicrosoftCalendarClient.ParseCalendar(d.RootElement);
        Assert.Equal("#0078d4", e.Color);
        Assert.True(primary);
    }

    private static CalendarEventDto? Parse(string json, CalendarDisplay display = CalendarDisplay.Full)
    {
        using var d = JsonDocument.Parse(json);
        return MicrosoftCalendarClient.ParseEvent(d.RootElement, new MicrosoftCalendarEntry { Name = "Werk", Display = display });
    }

    [Fact]
    public void Timed_event_in_utc()
    {
        var e = Parse("""{"subject":"Overleg","isAllDay":false,"sensitivity":"normal","start":{"dateTime":"2026-12-07T08:00:00.0000000","timeZone":"UTC"},"end":{"dateTime":"2026-12-07T09:00:00.0000000","timeZone":"UTC"},"location":{"displayName":"Kamer 3"}}""")!;
        Assert.Equal("2026-12-07T08:00:00.0000000Z", e.Start);
        Assert.Equal("2026-12-07T09:00:00.0000000Z", e.End);
        Assert.Equal("Kamer 3", e.Location);
        Assert.False(e.Busy);
        Assert.False(e.AllDay);
    }

    [Fact]
    public void All_day_event_uses_dates()
    {
        var e = Parse("""{"subject":"Vrij","isAllDay":true,"start":{"dateTime":"2026-12-07T00:00:00.0000000","timeZone":"UTC"},"end":{"dateTime":"2026-12-08T00:00:00.0000000","timeZone":"UTC"}}""")!;
        Assert.True(e.AllDay);
        Assert.Equal("2026-12-07", e.Start);
        Assert.Equal("2026-12-08", e.End);
    }

    [Fact]
    public void All_day_event_ignores_shifted_offset()
    {
        var e = Parse("""{"subject":"Vrij","isAllDay":true,"start":{"dateTime":"2026-12-07T00:00:00.0000000","timeZone":"UTC"},"end":{"dateTime":"2026-12-08T00:00:00.0000000","timeZone":"UTC"}}""")!;
        Assert.Equal("2026-12-07", e.Start);
        Assert.Equal("2026-12-08", e.End);
    }

    [Fact]
    public void New_calendars_of_a_work_account_start_busy()
    {
        var r = MicrosoftCalendarClient.Merge([], [(new MicrosoftCalendarEntry { Id = "a" }, true), (new MicrosoftCalendarEntry { Id = "b" }, false)], firstTime: true, work: true);
        Assert.All(r, c => Assert.Equal(CalendarDisplay.Busy, c.Display));
        Assert.True(r[0].Enabled);
        Assert.False(r[1].Enabled);
    }

    [Fact]
    public void Existing_choice_is_kept_on_refresh()
    {
        var current = new List<MicrosoftCalendarEntry> { new() { Id = "a", Display = CalendarDisplay.Full, Enabled = false } };
        var r = MicrosoftCalendarClient.Merge(current, [(new MicrosoftCalendarEntry { Id = "a" }, true)], firstTime: false, work: true);
        Assert.Equal(CalendarDisplay.Full, r[0].Display);
        Assert.False(r[0].Enabled);
    }

    private const string Times = "\"start\":{\"dateTime\":\"2026-12-07T08:00:00\",\"timeZone\":\"UTC\"},\"end\":{\"dateTime\":\"2026-12-07T09:00:00\",\"timeZone\":\"UTC\"}";

    [Theory, InlineData("private"), InlineData("confidential")]
    public void Private_sensitivity_is_busy(string s) =>
        Assert.True(Parse("{\"subject\":\"X\",\"sensitivity\":\"" + s + "\"," + Times + "}")!.Busy);

    [Fact]
    public void Cancelled_and_declined_are_skipped()
    {
        Assert.Null(Parse("{\"subject\":\"X\",\"isCancelled\":true," + Times + "}"));
        Assert.Null(Parse("{\"subject\":\"X\",\"responseStatus\":{\"response\":\"declined\"}," + Times + "}"));
    }

    [Fact]
    public void Missing_subject_is_geen_titel() =>
        Assert.Equal("(geen titel)", Parse("{\"subject\":\"\"," + Times + "}")!.Title);

    [Fact]
    public void Aadsts_summary_drops_trace_details()
    {
        Assert.Equal("AADSTS7000215: Invalid client secret provided.",
            MicrosoftCalendarClient.AadstsSummary("AADSTS7000215: Invalid client secret provided. Trace ID: abc Correlation ID: def\r\nTimestamp: x"));
        Assert.Null(MicrosoftCalendarClient.AadstsSummary(null));
    }

    [Fact]
    public void Consent_blocked_message()
    {
        Assert.Equal("Je werk- of schoolaccount staat koppelen niet toe. Vraag je IT-beheerder om toestemming, of gebruik een iCal-link.",
            MicrosoftCalendarClient.ConsentErrorMessage("access_denied", "AADSTS65001: The user or administrator has not consented"));
        Assert.Equal("Inloggen geannuleerd.", MicrosoftCalendarClient.ConsentErrorMessage("access_denied", "AADSTS65004: User declined to consent"));
        Assert.Equal("Microsoft: boem", MicrosoftCalendarClient.ConsentErrorMessage("server_error", "boem"));
    }

    [Fact]
    public void Old_microsoft_json_without_new_fields_loads_as_full()
    {
        var dir = TempDir();
        try
        {
            File.WriteAllText(Path.Combine(dir, "microsoft.json"), """{"accounts":[{"email":"x@outlook.com","refreshToken":"r","calendars":[{"id":"a","name":"A","color":"#111111","enabled":true}]}]}""");
            var a = new MicrosoftStore(dir).Get().Accounts[0];
            Assert.Equal(CalendarDisplay.Full, a.Calendars[0].Display);
            Assert.False(a.Work);
            Assert.False(a.LoginLost);
        }
        finally { Directory.Delete(dir, true); }
    }

    private static string TempDir()
    {
        var dir = Path.Combine(Path.GetTempPath(), "mcal-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        return dir;
    }

    private class FakeHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public int Calls;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(respond(request));
        }
    }

    private static MicrosoftCalendarClient Client(HttpMessageHandler h, MicrosoftStore store) =>
        new(new HttpClient(h), store,
            Microsoft.Extensions.Options.Options.Create(new MicrosoftOptions { ClientId = "id", ClientSecret = "s" }),
            Microsoft.Extensions.Logging.Abstractions.NullLogger<MicrosoftCalendarClient>.Instance);

    private static HttpResponseMessage Json(string body, HttpStatusCode code = HttpStatusCode.OK) =>
        new(code) { Content = new StringContent(body) };

    [Fact]
    public async Task Rotated_refresh_token_is_stored()
    {
        var dir = TempDir();
        try
        {
            var store = new MicrosoftStore(dir);
            store.Update(d => d.Accounts.Add(new MicrosoftAccount
            {
                Email = "x@outlook.com", RefreshToken = "OLD",
                Calendars = [new MicrosoftCalendarEntry { Id = "a", Name = "A", Enabled = true }]
            }));
            var handler = new FakeHandler(r => r.Method == HttpMethod.Post
                ? Json("""{"access_token":"a","expires_in":3600,"refresh_token":"NEW"}""")
                : Json("""{"value":[]}"""));
            var (_, errors) = await Client(handler, store).GetEventsAsync(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), default);
            Assert.Empty(errors);
            Assert.Equal("NEW", store.Get().Accounts[0].RefreshToken);
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public async Task Invalid_grant_marks_login_lost_with_reconnect_error()
    {
        var dir = TempDir();
        try
        {
            var store = new MicrosoftStore(dir);
            store.Update(d => d.Accounts.Add(new MicrosoftAccount
            {
                Email = "x@outlook.com", RefreshToken = "r",
                Calendars = [new MicrosoftCalendarEntry { Id = "a", Name = "A", Enabled = true }]
            }));
            var handler = new FakeHandler(_ => Json("""{"error":"invalid_grant"}""", HttpStatusCode.BadRequest));
            var client = Client(handler, store);
            const string expected = "Outlook (x@outlook.com): opnieuw inloggen bij Instellingen → Agenda's";

            var (_, errors) = await client.GetEventsAsync(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), default);
            Assert.True(store.Get().Accounts[0].LoginLost);
            Assert.Equal([expected], errors);
            var (_, errors2) = await client.GetEventsAsync(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), default);
            Assert.Equal([expected], errors2);
            Assert.Equal(1, handler.Calls);
        }
        finally { Directory.Delete(dir, true); }
    }
}
