using HomeyDash.Api.Homey;
using HomeyDash.Api.Info;
using HomeyDash.Api.Security;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.WebUtilities;

namespace HomeyDash.Api.Controllers;

public record SpotifyAccountView(string Id, string DisplayName, string Product);
public record SpotifyStatus(bool Configured, string RedirectUri, bool FixedRedirectUri, SpotifyAccountView? Account);
public record SpotifyCompleteRequest(string Url);
public record SpotifyPlayRequest(string? DeviceId, string? ContextUri, string? TrackUri);
public record SpotifyVolumeRequest(int Percent, string? DeviceId);
public record SpotifyTransferRequest(string DeviceId, bool Play);

/// <summary>Spotify via OAuth: connect the account (PIN), then pick speakers and music and control playback (no PIN, like devices).
/// SpotifyException becomes a status code with a Dutch message in Program.cs.</summary>
[ApiController, Route("api/spotify")]
public class SpotifyController(SpotifyClient spotify, SpotifyPoller poller, IHubContext<HomeyHub> hub, ILogger<SpotifyController> log) : ControllerBase
{
    private const string Page = "/instellingen/spotify";

    // ------------------------------------------------------------------ connecting (editor PIN)

    /// <summary>Public: widgets use this to show "connect Spotify first" instead of errors.</summary>
    [HttpGet("connected")]
    public object Connected() => new { connected = spotify.Connected };

    [HttpGet("status"), RequireEditorPin]
    public SpotifyStatus Status()
    {
        var a = spotify.Account;
        return new SpotifyStatus(spotify.Options.Configured, spotify.Options.EffectiveRedirectUri,
            !string.IsNullOrWhiteSpace(spotify.Options.RedirectUri),
            a == null ? null : new SpotifyAccountView(a.Id, a.DisplayName, a.Product));
    }

    /// <summary>Returns the Spotify login URL; the browser goes there itself.</summary>
    [HttpPost("connect"), RequireEditorPin]
    public ActionResult<object> Connect()
    {
        if (!spotify.Options.Configured) return BadRequest("Spotify__ClientId en Spotify__ClientSecret zijn niet ingesteld.");
        return new { url = spotify.StartLogin() };
    }

    /// <summary>Spotify sends the browser here after login. Only reachable when the redirect URI points at this server
    /// (https domain, or 127.0.0.1 on the server itself). No PIN: the one-time state from /connect protects it.</summary>
    [HttpGet("callback")]
    public async Task<IActionResult> Callback([FromQuery] string? code, [FromQuery] string? state, [FromQuery] string? error, CancellationToken ct)
    {
        var (ok, message) = await CompleteAsync(code, state, error, ct);
        return Redirect($"{Page}?{(ok ? "connected" : "error")}={Uri.EscapeDataString(message)}");
    }

    /// <summary>For logins on another device: Spotify sent that browser to http://127.0.0.1/…, which does not load there.
    /// The user pastes that address here and the server finishes the login.</summary>
    [HttpPost("complete"), RequireEditorPin]
    public async Task<IActionResult> Complete(SpotifyCompleteRequest req, CancellationToken ct)
    {
        var text = req.Url?.Trim() ?? "";
        var q = text.IndexOf('?') is var i and >= 0 ? text[(i + 1)..] : text;
        var query = QueryHelpers.ParseQuery(q.Split('#')[0]);
        string? Get(string k) => query.TryGetValue(k, out var v) ? v.ToString() : null;
        if (Get("code") == null && Get("error") == null)
            return BadRequest("Geen inlogcode gevonden. Plak het volledige adres uit de adresbalk, dat begint met " + spotify.Options.EffectiveRedirectUri + "?code=…");
        var (ok, message) = await CompleteAsync(Get("code"), Get("state"), Get("error"), ct);
        return ok ? Ok(new { displayName = message }) : BadRequest(message);
    }

    [HttpDelete("account"), RequireEditorPin]
    public async Task<IActionResult> Disconnect(CancellationToken ct)
    {
        spotify.Disconnect();
        await hub.Clients.All.SendAsync("SettingsChanged", ct);
        return NoContent();
    }

    private async Task<(bool Ok, string Message)> CompleteAsync(string? code, string? state, string? error, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(state)) return (false, "state ontbreekt");
        if (!string.IsNullOrEmpty(error) || string.IsNullOrEmpty(code))
            return (false, error == "access_denied" ? "Inloggen geannuleerd." : $"Spotify: {error ?? "geen code ontvangen"}");
        try
        {
            var name = await spotify.CompleteLoginAsync(state, code, ct);
            await hub.Clients.All.SendAsync("SettingsChanged", ct);
            return (true, name);
        }
        catch (Exception ex) when (ex is SpotifyException or HttpRequestException or TaskCanceledException)
        {
            log.LogWarning("Spotify login failed: {Message}", ex.Message);
            return (false, ex.Message);
        }
    }

    // ------------------------------------------------------------------ music (no PIN, like switching a lamp)

    [HttpGet("devices")]
    public Task<List<SpotifyDeviceDto>> Devices(CancellationToken ct) => spotify.DevicesAsync(ct);

    /// <summary>Last known state from the poller; asks Spotify directly when there is none yet.</summary>
    [HttpGet("player")]
    public async Task<SpotifyPlayerDto> Player(CancellationToken ct) =>
        poller.Current.At > 0 && DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - poller.Current.At < 20_000
            ? poller.Current
            : spotify.Connected ? await spotify.PlayerAsync(ct) : SpotifyPlayerDto.Idle;

    [HttpGet("playlists")]
    public Task<List<SpotifyItemDto>> Playlists(CancellationToken ct) => spotify.PlaylistsAsync(ct);

    [HttpGet("search")]
    public async Task<ActionResult<SpotifySearchDto>> Search([FromQuery] string? q, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(q)) return BadRequest("Zoekterm ontbreekt");
        return await spotify.SearchAsync(q.Trim()[..Math.Min(q.Trim().Length, 200)], ct);
    }

    [HttpPut("play")]
    public async Task<IActionResult> Play(SpotifyPlayRequest req, CancellationToken ct)
    {
        if (req.ContextUri != null && !IsUri(req.ContextUri, "playlist", "album", "artist", "show")) return BadRequest("Ongeldige context-uri");
        if (req.TrackUri != null && !IsUri(req.TrackUri, "track", "episode")) return BadRequest("Ongeldige track-uri");
        await spotify.PlayAsync(Blank(req.DeviceId), req.ContextUri, req.TrackUri, ct);
        return NoContent();
    }

    [HttpPost("pause")]
    public async Task<IActionResult> Pause(CancellationToken ct) { await spotify.PauseAsync(ct); return NoContent(); }

    [HttpPost("next")]
    public async Task<IActionResult> Next(CancellationToken ct) { await spotify.NextAsync(ct); return NoContent(); }

    [HttpPost("previous")]
    public async Task<IActionResult> Previous(CancellationToken ct) { await spotify.PreviousAsync(ct); return NoContent(); }

    [HttpPut("volume")]
    public async Task<IActionResult> Volume(SpotifyVolumeRequest req, CancellationToken ct)
    {
        await spotify.VolumeAsync(req.Percent, Blank(req.DeviceId), ct);
        return NoContent();
    }

    [HttpPut("transfer")]
    public async Task<IActionResult> Transfer(SpotifyTransferRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.DeviceId)) return BadRequest("Speaker ontbreekt");
        await spotify.TransferAsync(req.DeviceId, req.Play, ct);
        return NoContent();
    }

    private static string? Blank(string? s) => string.IsNullOrWhiteSpace(s) ? null : s;

    /// <summary>spotify:&lt;kind&gt;:&lt;id&gt; with a base-62 id, so nothing else can be smuggled into the request.</summary>
    private static bool IsUri(string uri, params string[] kinds)
    {
        var parts = uri.Split(':');
        return parts.Length == 3 && parts[0] == "spotify" && kinds.Contains(parts[1]) && parts[2].Length is > 0 and <= 64 && parts[2].All(char.IsAsciiLetterOrDigit);
    }
}
