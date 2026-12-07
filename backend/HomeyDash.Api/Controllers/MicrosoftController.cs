using HomeyDash.Api.Homey;
using HomeyDash.Api.Info;
using HomeyDash.Api.Security;
using HomeyDash.Api.Settings;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace HomeyDash.Api.Controllers;

public record MicrosoftCalendarView(string Id, string Name, string Color, bool Enabled, CalendarDisplay Display);
public record MicrosoftAccountView(string Email, bool Work, bool LoginLost, List<MicrosoftCalendarView> Calendars);
public record MicrosoftStatus(bool Configured, string RedirectUri, bool FixedRedirectUri, bool RedirectUriAllowed, List<MicrosoftAccountView> Accounts);
public record MicrosoftConnectRequest(string Origin, string? LoginHint);

/// <summary>Outlook / Microsoft 365 calendars via OAuth: connect accounts, choose calendars. Events come through GET /api/calendar.</summary>
[ApiController, Route("api/microsoft")]
public class MicrosoftController(MicrosoftCalendarClient microsoft, MicrosoftStore store, IHubContext<HomeyHub> hub, ILogger<MicrosoftController> log) : ControllerBase
{
    /// <summary>Public: does any connected Outlook calendar take part? Accounts that lost their login still count, so the widget can show the "log in again" notice.</summary>
    [HttpGet("connected")]
    public object Connected() => new { connected = microsoft.Options.Configured && store.Get().Accounts.Any(a => a.Calendars.Any(c => c.Enabled)) };

    [HttpGet("status"), RequireEditorPin]
    public MicrosoftStatus Status([FromQuery] string? origin)
    {
        var o = microsoft.Options;
        var redirect = microsoft.RedirectUriFor(OAuthOrigin.Valid(origin) ?? $"{Request.Scheme}://{Request.Host}");
        return new MicrosoftStatus(o.Configured, redirect, !string.IsNullOrWhiteSpace(o.RedirectUri), RedirectAllowed(redirect),
            store.Get().Accounts.Select(a => new MicrosoftAccountView(a.Email, a.Work, a.LoginLost,
                a.Calendars.Select(c => new MicrosoftCalendarView(c.Id, c.Name, c.Color, c.Enabled, c.Display)).ToList())).ToList());
    }

    /// <summary>Microsoft only accepts https redirect URIs, plus http for localhost.</summary>
    public static bool RedirectAllowed(string redirectUri) =>
        Uri.TryCreate(redirectUri, UriKind.Absolute, out var u) &&
        (u.Scheme == "https" || (u.Scheme == "http" && (u.Host == "localhost" || u.Host == "127.0.0.1")));

    /// <summary>Returns the Microsoft login URL; the browser goes there itself.</summary>
    [HttpPost("connect"), RequireEditorPin]
    public ActionResult<object> Connect(MicrosoftConnectRequest req)
    {
        if (!microsoft.Options.Configured) return BadRequest("Microsoft:ClientId en Microsoft:ClientSecret zijn niet ingesteld.");
        var origin = OAuthOrigin.Valid(req.Origin);
        if (origin == null) return BadRequest("Ongeldige origin");
        if (!RedirectAllowed(microsoft.RedirectUriFor(origin)))
            return BadRequest("Microsoft accepteert alleen https-redirect-URI's (of http op localhost). Open het dashboard via https of stel Microsoft:RedirectUri in.");
        return new { url = microsoft.StartLogin(origin, req.LoginHint) };
    }

    /// <summary>Microsoft sends the browser here after login. No PIN: the one-time state from /connect protects it.</summary>
    [HttpGet("callback")]
    public async Task<IActionResult> Callback([FromQuery] string? code, [FromQuery] string? state, [FromQuery] string? error,
        [FromQuery(Name = "error_description")] string? errorDescription, CancellationToken ct)
    {
        const string page = "/instellingen/agendas";
        if (string.IsNullOrEmpty(state)) return BadRequest("state ontbreekt");
        var back = (microsoft.OriginFor(state) ?? "") + page; // same address the login started from
        if (!string.IsNullOrEmpty(error) || string.IsNullOrEmpty(code))
        {
            var msg = string.IsNullOrEmpty(error) ? "Microsoft: geen code ontvangen" : MicrosoftCalendarClient.ConsentErrorMessage(error, errorDescription);
            return Redirect($"{back}?provider=microsoft&error={Uri.EscapeDataString(msg)}");
        }
        try
        {
            var (_, email) = await microsoft.CompleteLoginAsync(state, code, ct);
            await hub.Clients.All.SendAsync("SettingsChanged", ct);
            return Redirect($"{back}?provider=microsoft&connected={Uri.EscapeDataString(email)}");
        }
        catch (Exception ex) when (ex is MicrosoftException or HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Microsoft login failed: {Message}", ex.Message);
            return Redirect($"{back}?provider=microsoft&error={Uri.EscapeDataString(ex.Message)}");
        }
    }

    [HttpPut("accounts/{email}/calendars"), RequireEditorPin]
    public async Task<IActionResult> SaveCalendars(string email, List<MicrosoftCalendarView> calendars, CancellationToken ct)
    {
        try { microsoft.SaveCalendarChoices(email, calendars.Select(c => new MicrosoftCalendarEntry { Id = c.Id, Name = c.Name, Color = c.Color, Enabled = c.Enabled, Display = c.Display }).ToList()); }
        catch (MicrosoftException ex) { return NotFound(ex.Message); }
        await hub.Clients.All.SendAsync("SettingsChanged", ct);
        return NoContent();
    }

    [HttpPost("accounts/{email}/refresh"), RequireEditorPin]
    public async Task<IActionResult> Refresh(string email, CancellationToken ct)
    {
        try { await microsoft.RefreshCalendarListAsync(email, ct); }
        catch (Exception ex) when (ex is MicrosoftException or HttpRequestException or TaskCanceledException) { return Problem(ex.Message, statusCode: 502); }
        return NoContent();
    }

    [HttpDelete("accounts/{email}"), RequireEditorPin]
    public async Task<IActionResult> Disconnect(string email, CancellationToken ct)
    {
        await microsoft.DisconnectAsync(email, ct);
        await hub.Clients.All.SendAsync("SettingsChanged", ct);
        return NoContent();
    }
}
