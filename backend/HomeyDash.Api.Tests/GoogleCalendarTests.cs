using System.Text.Json;
using HomeyDash.Api.Info;
using HomeyDash.Api.Settings;

namespace HomeyDash.Api.Tests;

public class GoogleCalendarTests
{
    [Fact]
    public void New_calendars_of_a_work_account_start_busy()
    {
        var r = GoogleCalendarClient.Merge([], [(new GoogleCalendarEntry { Id = "a" }, true), (new GoogleCalendarEntry { Id = "b" }, false)], firstTime: true, work: true);
        Assert.All(r, c => Assert.Equal(CalendarDisplay.Busy, c.Display));
        Assert.True(r[0].Enabled);
        Assert.False(r[1].Enabled);
    }

    [Fact]
    public void Existing_choice_is_kept_on_refresh()
    {
        var current = new List<GoogleCalendarEntry> { new() { Id = "a", Display = CalendarDisplay.Full, Enabled = false } };
        var r = GoogleCalendarClient.Merge(current, [(new GoogleCalendarEntry { Id = "a" }, true)], firstTime: false, work: true);
        Assert.Equal(CalendarDisplay.Full, r[0].Display);
        Assert.False(r[0].Enabled);
    }

    [Fact]
    public void Private_google_event_is_busy()
    {
        using var d = JsonDocument.Parse("""{"summary":"Arts","visibility":"private","start":{"dateTime":"2026-12-07T09:00:00+01:00"},"end":{"dateTime":"2026-12-07T10:00:00+01:00"}}""");
        var e = GoogleCalendarClient.ParseEvent(d.RootElement, new GoogleCalendarEntry { Name = "Privé", Display = CalendarDisplay.Full })!;
        Assert.True(e.Busy);
        Assert.Equal("2026-12-07T08:00:00.0000000Z", e.Start);
    }

    [Fact]
    public void Public_event_in_full_calendar_is_not_busy_and_cancelled_is_skipped()
    {
        using var d = JsonDocument.Parse("""{"summary":"X","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}""");
        Assert.False(GoogleCalendarClient.ParseEvent(d.RootElement, new GoogleCalendarEntry { Display = CalendarDisplay.Full })!.Busy);
        using var c = JsonDocument.Parse("""{"status":"cancelled","start":{"date":"2026-12-07"},"end":{"date":"2026-12-08"}}""");
        Assert.Null(GoogleCalendarClient.ParseEvent(c.RootElement, new GoogleCalendarEntry()));
    }

    [Fact]
    public void Old_google_json_without_new_fields_loads_as_full()
    {
        var dir = Path.Combine(Path.GetTempPath(), "gcal-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            File.WriteAllText(Path.Combine(dir, "google.json"), """{"accounts":[{"email":"x@gmail.com","refreshToken":"r","calendars":[{"id":"a","name":"A","color":"#111111","enabled":true}]}]}""");
            var a = new GoogleStore(dir).Get().Accounts[0];
            Assert.Equal(CalendarDisplay.Full, a.Calendars[0].Display);
            Assert.False(a.Work);
            Assert.False(a.LoginLost);
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void IdTokenPayload_reads_claims()
    {
        var p = Convert.ToBase64String("""{"email":"a@b.nl","hd":"b.nl"}"""u8.ToArray()).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        using var doc = OAuthTokens.IdTokenPayload($"h.{p}.s")!;
        Assert.Equal("b.nl", doc.RootElement.GetProperty("hd").GetString());
        Assert.Null(OAuthTokens.IdTokenPayload("garbage"));
    }
    private class StubHandler : HttpMessageHandler
    {
        public int Calls;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.BadRequest)
            {
                Content = new StringContent("""{"error":"invalid_grant"}""")
            });
        }
    }

    [Fact]
    public async Task Invalid_grant_marks_login_lost_and_stops_refreshing()
    {
        var dir = Path.Combine(Path.GetTempPath(), "gcal-" + Guid.NewGuid().ToString("N"));
        try
        {
            var store = new GoogleStore(dir);
            store.Update(d => d.Accounts.Add(new GoogleAccount
            {
                Email = "x@gmail.com", RefreshToken = "r",
                Calendars = [new GoogleCalendarEntry { Id = "a", Name = "A", Enabled = true }]
            }));
            var handler = new StubHandler();
            var client = new GoogleCalendarClient(new HttpClient(handler), store,
                Microsoft.Extensions.Options.Options.Create(new GoogleOptions { ClientId = "id", ClientSecret = "s" }),
                Microsoft.Extensions.Logging.Abstractions.NullLogger<GoogleCalendarClient>.Instance);
            const string expected = "Google (x@gmail.com): opnieuw inloggen bij Instellingen → Agenda's";

            var (_, errors) = await client.GetEventsAsync(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), default);
            Assert.True(store.Get().Accounts[0].LoginLost);
            Assert.Equal([expected], errors);
            Assert.Equal(1, handler.Calls);

            var (_, errors2) = await client.GetEventsAsync(DateTime.UtcNow, DateTime.UtcNow.AddDays(1), default);
            Assert.Equal([expected], errors2);
            Assert.Equal(1, handler.Calls);
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
    }
}
