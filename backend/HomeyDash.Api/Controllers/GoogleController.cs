using HomeyDash.Api.Homey;
using HomeyDash.Api.Info;
using HomeyDash.Api.Security;
using HomeyDash.Api.Settings;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace HomeyDash.Api.Controllers;

public record GoogleCalendarView(string Id, string Name, string Color, bool Enabled, CalendarDisplay Display);
public record GoogleAccountView(string Email, bool Work, bool LoginLost, List<GoogleCalendarView> Calendars);
public record GoogleStatus(bool Configured, string RedirectUri, bool FixedRedirectUri, List<GoogleAccountView> Accounts);
public record GoogleConnectRequest(string Origin, string? LoginHint);

/// <summary>Google Agenda via OAuth: connect accounts, choose calendars. Events come through GET /api/calendar.</summary>
[ApiController, Route("api/google")]
public class GoogleController(GoogleCalendarClient google, GoogleStore store, IHubContext<HomeyHub> hub, ILogger<GoogleController> log) : ControllerBase
{
    /// <summary>Public: does any connected Google calendar take part? (Widgets use this to decide whether to load the agenda.)</summary>
    [HttpGet("connected")]
    public object Connected() => new { connected = google.Options.Configured && store.Get().Accounts.Any(a => a.Calendars.Any(c => c.Enabled)) };

    [HttpGet("status"), RequireEditorPin]
    public GoogleStatus Status([FromQuery] string? origin)
    {
        var o = google.Options;
        return new GoogleStatus(o.Configured,
            google.RedirectUriFor(OAuthOrigin.Valid(origin) ?? $"{Request.Scheme}://{Request.Host}"),
            !string.IsNullOrWhiteSpace(o.RedirectUri),
            store.Get().Accounts.Select(a => new GoogleAccountView(a.Email, a.Work, a.LoginLost,
                a.Calendars.Select(c => new GoogleCalendarView(c.Id, c.Name, c.Color, c.Enabled, c.Display)).ToList())).ToList());
    }

    /// <summary>Returns the Google login URL; the browser goes there itself.</summary>
    [HttpPost("connect"), RequireEditorPin]
    public ActionResult<object> Connect(GoogleConnectRequest req)
    {
        if (!google.Options.Configured) return BadRequest("Google:ClientId en Google:ClientSecret zijn niet ingesteld.");
        var origin = OAuthOrigin.Valid(req.Origin);
        if (origin == null) return BadRequest("Ongeldige origin");
        return new { url = google.StartLogin(origin, req.LoginHint) };
    }

    /// <summary>Google sends the browser here after login. No PIN: the one-time state from /connect protects it.</summary>
    [HttpGet("callback")]
    public async Task<IActionResult> Callback([FromQuery] string? code, [FromQuery] string? state, [FromQuery] string? error, CancellationToken ct)
    {
        const string page = "/instellingen/agendas";
        if (string.IsNullOrEmpty(state)) return BadRequest("state ontbreekt");
        var back = (google.OriginFor(state) ?? "") + page; // same address the login started from
        if (!string.IsNullOrEmpty(error) || string.IsNullOrEmpty(code))
        {
            var msg = error == "access_denied" ? "Inloggen geannuleerd." : $"Google: {error ?? "geen code ontvangen"}";
            return Redirect($"{back}?provider=google&error={Uri.EscapeDataString(msg)}");
        }
        try
        {
            var (_, email) = await google.CompleteLoginAsync(state, code, ct);
            await hub.Clients.All.SendAsync("SettingsChanged", ct);
            return Redirect($"{back}?provider=google&connected={Uri.EscapeDataString(email)}");
        }
        catch (Exception ex) when (ex is GoogleException or HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Google login failed: {Message}", ex.Message);
            return Redirect($"{back}?provider=google&error={Uri.EscapeDataString(ex.Message)}");
        }
    }

    [HttpPut("accounts/{email}/calendars"), RequireEditorPin]
    public async Task<IActionResult> SaveCalendars(string email, List<GoogleCalendarView> calendars, CancellationToken ct)
    {
        try { google.SaveCalendarChoices(email, calendars.Select(c => new GoogleCalendarEntry { Id = c.Id, Name = c.Name, Color = c.Color, Enabled = c.Enabled, Display = c.Display }).ToList()); }
        catch (GoogleException ex) { return NotFound(ex.Message); }
        await hub.Clients.All.SendAsync("SettingsChanged", ct);
        return NoContent();
    }

    [HttpPost("accounts/{email}/refresh"), RequireEditorPin]
    public async Task<IActionResult> Refresh(string email, CancellationToken ct)
    {
        try { await google.RefreshCalendarListAsync(email, ct); }
        catch (Exception ex) when (ex is GoogleException or HttpRequestException or TaskCanceledException) { return Problem(ex.Message, statusCode: 502); }
        return NoContent();
    }

    [HttpDelete("accounts/{email}"), RequireEditorPin]
    public async Task<IActionResult> Disconnect(string email, CancellationToken ct)
    {
        await google.DisconnectAsync(email, ct);
        await hub.Clients.All.SendAsync("SettingsChanged", ct);
        return NoContent();
    }
}

/// <summary>Shared by the OAuth controllers.</summary>
internal static class OAuthOrigin
{
    /// <summary>Only "scheme://host[:port]", nothing else, so it cannot smuggle a path or a different redirect.</summary>
    internal static string? Valid(string? origin) =>
        Uri.TryCreate(origin, UriKind.Absolute, out var u) && (u.Scheme == "http" || u.Scheme == "https") &&
        u.AbsolutePath == "/" && string.IsNullOrEmpty(u.Query) && string.IsNullOrEmpty(u.UserInfo)
            ? u.GetLeftPart(UriPartial.Authority)
            : null;
}
