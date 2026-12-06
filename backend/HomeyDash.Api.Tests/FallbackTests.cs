using System.Net;
using HomeyDash.Api.Info;
using HomeyDash.Api.Settings;
using Microsoft.Extensions.Logging.Abstractions;

namespace HomeyDash.Api.Tests;

/// <summary>External sources that fail must fall back to the last good data (or nothing), never throw.</summary>
public class FallbackTests
{
    private sealed class Clock(DateTimeOffset start) : TimeProvider
    {
        public DateTimeOffset Now = start;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    /// <summary>Answers with the queued responses in order; null = network error.</summary>
    private sealed class Queue(params string?[] bodies) : HttpMessageHandler
    {
        private int _i;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = bodies[Math.Min(_i++, bodies.Length - 1)];
            if (body is null) throw new HttpRequestException("down");
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(body) });
        }
    }

    private static SettingsStore Settings(Action<AppSettings> set)
    {
        var store = new SettingsStore(Path.Combine(Path.GetTempPath(), "homeydash-tests", Guid.NewGuid().ToString("n")));
        var s = new AppSettings();
        set(s);
        store.Save(s);
        return store;
    }

    private const string Ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:t\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20991231\r\nSUMMARY:GFT\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

    [Fact]
    public async Task IcalLoader_returns_the_last_good_calendar_when_a_refetch_fails()
    {
        var clock = new Clock(DateTimeOffset.Parse("2026-12-05T10:00:00Z"));
        var loader = new IcalLoader(new HttpClient(new Queue(Ics, null)), clock);
        await loader.LoadAsync("https://x/afval.ics", default);
        clock.Now = clock.Now.AddMinutes(10); // cache expired, refetch fails
        var cal = await loader.LoadAsync("https://x/afval.ics", default);
        Assert.Single(cal.Events);
    }

    [Fact]
    public async Task WasteService_returns_null_for_a_broken_calendar_instead_of_throwing()
    {
        var loader = new IcalLoader(new HttpClient(new Queue("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:garbage\r\n")), TimeProvider.System);
        var waste = new WasteService(loader, Settings(s => s.Waste.CalendarUrl = "https://x/kapot.ics"), NullLogger<WasteService>.Instance);
        Assert.Null(await waste.GetAsync(14, default));
    }

    [Fact]
    public void EnergyPrice_Parse_skips_entries_with_a_bad_date()
    {
        var hours = EnergyPriceService.Parse("""{"Prices":[{"readingDate":"kapot","price":0.1},{"readingDate":"2026-12-05T10:00:00Z","price":0.2}]}""");
        Assert.Equal(0.2, Assert.Single(hours).Price);
    }

    [Fact]
    public async Task RainService_drops_cached_data_older_than_two_hours()
    {
        var clock = new Clock(DateTimeOffset.Parse("2026-12-05T10:00:00Z"));
        var settings = Settings(s => { s.Weather.Latitude = 52.1; s.Weather.Longitude = 5.1; });
        var rain = new RainService(new HttpClient(new Queue("077|11:00\n", null)), settings, NullLogger<RainService>.Instance, clock);
        Assert.NotNull(await rain.GetAsync(default));
        clock.Now = clock.Now.AddMinutes(30);
        Assert.NotNull(await rain.GetAsync(default)); // source down, 30 min old: still useful
        clock.Now = clock.Now.AddHours(3);
        Assert.Null(await rain.GetAsync(default));    // source down, 3.5 h old: would show yesterday's times as upcoming
    }
}
