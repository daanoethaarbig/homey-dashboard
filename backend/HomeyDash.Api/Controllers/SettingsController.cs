using HomeyDash.Api.Homey;
using HomeyDash.Api.Security;
using HomeyDash.Api.Settings;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Controllers;

[ApiController, Route("api/settings")]
public class SettingsController(SettingsStore store, IOptions<EditorOptions> editor, IHubContext<HomeyHub> hub) : ControllerBase
{
    /// <summary>Display settings. Calendar links are private: hidden unless the editor PIN is given (or none is set).</summary>
    [HttpGet]
    public AppSettings Get()
    {
        var s = store.Get();
        if (CanSeeSecrets()) return s;
        return new AppSettings
        {
            Screensaver = s.Screensaver, NightMode = s.NightMode, Weather = s.Weather, Popups = s.Popups, EnergyPrice = s.EnergyPrice, Waste = new WasteSettings(),
            Calendars = s.Calendars.Select(c => new CalendarSource { Name = c.Name, Color = c.Color, Display = c.Display, Url = "" }).ToList(),
        };
    }

    [HttpPut, RequireEditorPin]
    public async Task<ActionResult<AppSettings>> Put(AppSettings settings, CancellationToken ct)
    {
        settings.Screensaver.IdleMinutes = Math.Clamp(settings.Screensaver.IdleMinutes, 1, 240);
        settings.Screensaver.PhotoSeconds = Math.Clamp(settings.Screensaver.PhotoSeconds, 5, 3600);
        settings.NightMode.Brightness = Math.Clamp(settings.NightMode.Brightness, 0.1, 1);
        if (!IsTime(settings.NightMode.Start) || !IsTime(settings.NightMode.End)) return BadRequest("Tijden als HH:mm");
        foreach (var p in settings.Popups) p.Seconds = Math.Clamp(p.Seconds, 5, 600);
        settings.EnergyPrice.Markup = Math.Clamp(settings.EnergyPrice.Markup, -1, 2);
        store.Save(settings);
        await hub.Clients.All.SendAsync("SettingsChanged", ct); // every screen reloads its settings
        return settings;
    }

    private bool CanSeeSecrets()
    {
        var pin = editor.Value.Pin;
        return string.IsNullOrEmpty(pin) || Request.Headers["X-Editor-Pin"].ToString() == pin;
    }

    private static bool IsTime(string s) => TimeOnly.TryParseExact(s, "HH:mm", out _);
}
