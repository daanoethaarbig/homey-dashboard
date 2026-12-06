using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using HomeyDash.Api.Homey;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Info;

/// <summary>App from developer.spotify.com. Env: Spotify__ClientId, Spotify__ClientSecret, Spotify__RedirectUri.</summary>
public class SpotifyOptions
{
    /// <summary>Spotify only allows https or a loopback address (http://127.0.0.1) as redirect URI, never a LAN IP.</summary>
    public const string DefaultRedirectUri = "http://127.0.0.1:80/api/spotify/callback";

    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
    /// <summary>Exactly as registered in the Spotify app. Empty = <see cref="DefaultRedirectUri"/>.</summary>
    public string RedirectUri { get; set; } = "";

    public bool Configured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
    public string EffectiveRedirectUri => string.IsNullOrWhiteSpace(RedirectUri) ? DefaultRedirectUri : RedirectUri.Trim();
}

public class SpotifyData
{
    public SpotifyAccount? Account { get; set; }
}

public class SpotifyAccount
{
    public string Id { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string Product { get; set; } = "";
    /// <summary>Secret. Never sent to the browser.</summary>
    public string RefreshToken { get; set; } = "";
}

/// <summary>The connected Spotify account and its refresh token, in data/spotify.json (next to settings.json).</summary>
public class SpotifyStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _path;
    private readonly Lock _lock = new();
    private SpotifyData? _cached;

    public SpotifyStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "spotify.json");
    }

    public SpotifyData Get()
    {
        lock (_lock)
        {
            if (_cached != null) return _cached;
            try { _cached = File.Exists(_path) ? JsonSerializer.Deserialize<SpotifyData>(File.ReadAllText(_path), Json) : null; }
            catch (JsonException) { _cached = null; }
            return _cached ??= new SpotifyData();
        }
    }

    public void Save(SpotifyData data)
    {
        lock (_lock)
        {
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(data, Json));
            File.Move(tmp, _path, overwrite: true);
            _cached = data;
        }
    }
}

public class SpotifyException(string message, int status = 502) : Exception(message)
{
    public int Status { get; } = status;
}

// ------------------------------------------------------------------ DTOs (sent to the browser)

public record SpotifyDeviceDto(string Id, string Name, string Type, bool Active, bool Restricted, int? Volume, bool SupportsVolume);

/// <summary>Something playable: a playlist, album, artist or track.</summary>
public record SpotifyItemDto(string Uri, string Kind, string Name, string? Subtitle, string? ImageUrl);

public record SpotifySearchDto(List<SpotifyItemDto> Tracks, List<SpotifyItemDto> Albums, List<SpotifyItemDto> Artists, List<SpotifyItemDto> Playlists);

/// <summary>What plays now. ProgressMs was measured at <see cref="At"/> (server time, ms since epoch), so the browser can count on.</summary>
public record SpotifyPlayerDto(
    bool Active, bool IsPlaying, string? DeviceId, string? DeviceName, string? DeviceType, int? Volume, bool SupportsVolume,
    string? Title, string? Artist, string? Album, string? ImageUrl, string? Uri, string? ContextUri,
    int DurationMs, int ProgressMs, long At)
{
    public static readonly SpotifyPlayerDto Idle = new(false, false, null, null, null, null, false, null, null, null, null, null, null, 0, 0, 0);

    /// <summary>Equal apart from the clock: progress moves on by itself while playing.</summary>
    public bool SameAs(SpotifyPlayerDto o)
    {
        if (this with { ProgressMs = 0, At = 0 } != o with { ProgressMs = 0, At = 0 }) return false;
        var expected = ProgressMs + (IsPlaying ? o.At - At : 0);
        return Math.Abs(o.ProgressMs - expected) < 3000; // a seek or restart counts as a change
    }
}

/// <summary>Spotify OAuth (authorization code flow) and the Web API: speakers, playlists, search and playback.
/// Playback needs Spotify Premium and a Spotify Connect speaker.</summary>
public class SpotifyClient(HttpClient http, SpotifyStore store, IOptions<SpotifyOptions> options, ILogger<SpotifyClient> log)
{
    public const string Scopes = "user-read-playback-state user-modify-playback-state user-read-currently-playing " +
                                 "playlist-read-private playlist-read-collaborative user-read-private";
    private const string AuthEndpoint = "https://accounts.spotify.com/authorize";
    private const string TokenEndpoint = "https://accounts.spotify.com/api/token";
    private const string ApiBase = "https://api.spotify.com/v1/";

    private readonly ConcurrentDictionary<string, DateTimeOffset> _pending = new();
    private readonly SemaphoreSlim _tokenLock = new(1, 1);
    private (string Token, DateTimeOffset Expires)? _accessToken;
    private DateTimeOffset _rateLimitedUntil;

    public SpotifyOptions Options => options.Value;
    public bool Connected => Options.Configured && store.Get().Account != null;
    public SpotifyAccount? Account => store.Get().Account;

    /// <summary>Raised after every playback command, so the poller refreshes "now playing" right away.</summary>
    public event Action? Changed;

    // ------------------------------------------------------------------ OAuth

    public string StartLogin()
    {
        foreach (var (k, v) in _pending) if (v < DateTimeOffset.UtcNow) _pending.TryRemove(k, out _);
        var state = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        _pending[state] = DateTimeOffset.UtcNow.AddMinutes(15);
        var q = new Dictionary<string, string>
        {
            ["client_id"] = Options.ClientId,
            ["response_type"] = "code",
            ["redirect_uri"] = Options.EffectiveRedirectUri,
            ["scope"] = Scopes,
            ["state"] = state,
            ["show_dialog"] = "true", // lets you pick another account when reconnecting
        };
        return AuthEndpoint + "?" + string.Join("&", q.Select(kv => $"{kv.Key}={Uri.EscapeDataString(kv.Value)}"));
    }

    /// <summary>Swaps the code from Spotify's redirect for tokens and stores the account. Returns the account name.</summary>
    public async Task<string> CompleteLoginAsync(string state, string code, CancellationToken ct)
    {
        if (!_pending.TryRemove(state, out var expires) || expires < DateTimeOffset.UtcNow)
            throw new SpotifyException("Inlogpoging verlopen of onbekend. Klik opnieuw op Verbinden.", 400);

        var token = await PostTokenAsync(new()
        {
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["redirect_uri"] = Options.EffectiveRedirectUri,
        }, ct);
        if (string.IsNullOrEmpty(token.RefreshToken)) throw new SpotifyException("Spotify gaf geen vernieuwingstoken. Probeer het opnieuw.");

        using var me = await SendAsync(HttpMethod.Get, "me", null, token.AccessToken, ct)
                       ?? throw new SpotifyException("Kon je Spotify-profiel niet lezen.");
        var account = new SpotifyAccount
        {
            Id = Str(me.RootElement, "id") ?? "",
            DisplayName = Str(me.RootElement, "display_name") ?? Str(me.RootElement, "id") ?? "Spotify",
            Product = Str(me.RootElement, "product") ?? "",
            RefreshToken = token.RefreshToken,
        };
        store.Save(new SpotifyData { Account = account });
        _accessToken = (token.AccessToken, DateTimeOffset.UtcNow.AddSeconds(token.ExpiresIn - 60));
        Changed?.Invoke();
        return account.DisplayName;
    }

    /// <summary>Spotify has no endpoint to revoke a token; the user removes access at spotify.com/account/apps.</summary>
    public void Disconnect()
    {
        store.Save(new SpotifyData());
        _accessToken = null;
        Changed?.Invoke();
    }

    // ------------------------------------------------------------------ speakers & playback

    public async Task<List<SpotifyDeviceDto>> DevicesAsync(CancellationToken ct)
    {
        using var doc = await ApiAsync(HttpMethod.Get, "me/player/devices", null, ct);
        return Arr(doc?.RootElement, "devices").Select(ToDevice).OfType<SpotifyDeviceDto>().ToList();
    }

    public async Task<SpotifyPlayerDto> PlayerAsync(CancellationToken ct)
    {
        using var doc = await ApiAsync(HttpMethod.Get, "me/player?additional_types=episode", null, ct);
        if (doc == null) return SpotifyPlayerDto.Idle with { At = Now() }; // 204: nothing playing anywhere
        var r = doc.RootElement;
        var device = r.TryGetProperty("device", out var d) ? ToDevice(d) : null;
        var item = r.TryGetProperty("item", out var it) && it.ValueKind == JsonValueKind.Object ? it : (JsonElement?)null;
        string? artist = null, album = null, image = null;
        if (item is { } i)
        {
            if (i.TryGetProperty("artists", out _)) artist = string.Join(", ", Arr(i, "artists").Select(a => Str(a, "name")).OfType<string>());
            else if (i.TryGetProperty("show", out var show)) artist = Str(show, "name"); // podcast episode
            if (i.TryGetProperty("album", out var al)) { album = Str(al, "name"); image = Image(al); }
            image ??= Image(i) ?? (i.TryGetProperty("show", out var sh) ? Image(sh) : null);
        }
        return new SpotifyPlayerDto(
            device != null, Bool(r, "is_playing"), device?.Id, device?.Name, device?.Type, device?.Volume, device?.SupportsVolume ?? false,
            item is { } t ? Str(t, "name") : null, artist, album, image, item is { } u ? Str(u, "uri") : null,
            r.TryGetProperty("context", out var c) && c.ValueKind == JsonValueKind.Object ? Str(c, "uri") : null,
            item is { } x ? Int(x, "duration_ms") ?? 0 : 0,
            Int(r, "progress_ms") ?? 0,
            Now());
    }

    /// <summary>Starts a playlist/album/artist (contextUri) or one track (trackUri) on a speaker; neither = resume.</summary>
    public async Task PlayAsync(string? deviceId, string? contextUri, string? trackUri, CancellationToken ct)
    {
        object? body = contextUri != null ? new { context_uri = contextUri } : trackUri != null ? new { uris = new[] { trackUri } } : null;
        var url = "me/player/play" + DeviceQuery(deviceId);
        try { await CommandAsync(HttpMethod.Put, url, body, ct); }
        catch (SpotifyException ex) when (ex.Status == 404 && deviceId != null)
        {
            // A speaker that was idle for a while is not "awake" for play commands; transferring wakes it up.
            await CommandAsync(HttpMethod.Put, "me/player", new { device_ids = new[] { deviceId }, play = false }, ct);
            await Task.Delay(700, ct);
            await CommandAsync(HttpMethod.Put, url, body, ct);
        }
    }

    public Task PauseAsync(CancellationToken ct) => CommandAsync(HttpMethod.Put, "me/player/pause", null, ct);
    public Task NextAsync(CancellationToken ct) => CommandAsync(HttpMethod.Post, "me/player/next", null, ct);
    public Task PreviousAsync(CancellationToken ct) => CommandAsync(HttpMethod.Post, "me/player/previous", null, ct);

    public Task VolumeAsync(int percent, string? deviceId, CancellationToken ct) =>
        CommandAsync(HttpMethod.Put, $"me/player/volume?volume_percent={Math.Clamp(percent, 0, 100)}" + DeviceQuery(deviceId, "&"), null, ct);

    /// <summary>Moves playback to another speaker.</summary>
    public Task TransferAsync(string deviceId, bool play, CancellationToken ct) =>
        CommandAsync(HttpMethod.Put, "me/player", new { device_ids = new[] { deviceId }, play }, ct);

    // ------------------------------------------------------------------ browsing

    /// <summary>Your own and followed playlists (at most 200).</summary>
    public async Task<List<SpotifyItemDto>> PlaylistsAsync(CancellationToken ct)
    {
        var list = new List<SpotifyItemDto>();
        for (var offset = 0; offset < 200; offset += 50)
        {
            using var doc = await ApiAsync(HttpMethod.Get, $"me/playlists?limit=50&offset={offset}", null, ct);
            var items = Arr(doc?.RootElement, "items").ToList();
            list.AddRange(items.Select(ToItem).OfType<SpotifyItemDto>());
            if (items.Count < 50 || doc?.RootElement.TryGetProperty("next", out var n) != true || n.ValueKind != JsonValueKind.String) break;
        }
        return list;
    }

    public async Task<SpotifySearchDto> SearchAsync(string query, CancellationToken ct)
    {
        // Spotify caps the search limit at 10 per type for most apps.
        using var doc = await ApiAsync(HttpMethod.Get, $"search?type=track,album,artist,playlist&limit=10&q={Uri.EscapeDataString(query)}", null, ct);
        List<SpotifyItemDto> Section(string name) =>
            doc?.RootElement.TryGetProperty(name, out var s) == true ? Arr(s, "items").Select(ToItem).OfType<SpotifyItemDto>().ToList() : [];
        return new SpotifySearchDto(Section("tracks"), Section("albums"), Section("artists"), Section("playlists"));
    }

    // ------------------------------------------------------------------ plumbing

    private async Task CommandAsync(HttpMethod method, string url, object? body, CancellationToken ct)
    {
        using var _ = await ApiAsync(method, url, body, ct);
        Changed?.Invoke();
    }

    private async Task<JsonDocument?> ApiAsync(HttpMethod method, string url, object? body, CancellationToken ct)
    {
        if (!Options.Configured) throw new SpotifyException("Spotify is niet ingesteld (Spotify__ClientId en Spotify__ClientSecret).", 503);
        var account = Account ?? throw new SpotifyException("Spotify is niet verbonden. Koppel je account bij Instellingen → Spotify.", 409);
        if (_rateLimitedUntil > DateTimeOffset.UtcNow) throw new SpotifyException("Spotify vraagt even te wachten (te veel verzoeken).", 429);
        var token = await AccessTokenAsync(account, ct);
        try { return await SendAsync(method, url, body, token, ct); }
        catch (SpotifyException ex) when (ex.Status == 401)
        {
            _accessToken = null; // revoked or expired early: one retry with a fresh token
            return await SendAsync(method, url, body, await AccessTokenAsync(account, ct), ct);
        }
    }

    private async Task<JsonDocument?> SendAsync(HttpMethod method, string url, object? body, string token, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(method, ApiBase + url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body != null) req.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        else if (method != HttpMethod.Get) req.Content = new StringContent("", Encoding.UTF8, "application/json"); // Spotify wants a Content-Length

        using var res = await http.SendAsync(req, ct);
        var text = await res.Content.ReadAsStringAsync(ct);
        if (res.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var wait = res.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(30);
            _rateLimitedUntil = DateTimeOffset.UtcNow + wait;
            log.LogWarning("Spotify rate limit, waiting {Seconds}s", wait.TotalSeconds);
            throw new SpotifyException("Spotify vraagt even te wachten (te veel verzoeken).", 429);
        }
        if (!res.IsSuccessStatusCode)
        {
            string? message = null, reason = null;
            try
            {
                using var d = JsonDocument.Parse(text);
                if (d.RootElement.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.Object) { message = Str(e, "message"); reason = Str(e, "reason"); }
            }
            catch (JsonException) { }
            var status = (int)res.StatusCode;
            throw new SpotifyException((status, reason) switch
            {
                (401, _) => "Spotify-toegang verlopen. Verbind opnieuw bij Instellingen → Spotify.",
                (403, "PREMIUM_REQUIRED") => "Afspelen bedienen kan alleen met Spotify Premium.",
                (403, _) when message?.Contains("Premium", StringComparison.OrdinalIgnoreCase) == true => "Afspelen bedienen kan alleen met Spotify Premium.",
                (403, "UNKNOWN") or (403, null) when message?.Contains("Restriction", StringComparison.OrdinalIgnoreCase) == true
                    => "Deze speaker staat dat nu niet toe (bijv. al gepauzeerd, of geen volumeregeling).",
                (404, _) or (_, "NO_ACTIVE_DEVICE") => "Geen actieve speaker gevonden. Kies een speaker, of open Spotify er één keer op.",
                (403, _) => $"Spotify weigerde: {message ?? "geen toestemming"}",
                _ => $"Spotify ({status}): {message ?? res.ReasonPhrase}",
            }, status);
        }
        if (res.StatusCode == HttpStatusCode.NoContent || string.IsNullOrWhiteSpace(text)) return null;
        try { return JsonDocument.Parse(text); }
        catch (JsonException) { return null; } // some player commands answer with a bare snapshot id
    }

    private async Task<string> AccessTokenAsync(SpotifyAccount account, CancellationToken ct)
    {
        if (_accessToken is { } t && t.Expires > DateTimeOffset.UtcNow) return t.Token;
        await _tokenLock.WaitAsync(ct);
        try
        {
            if (_accessToken is { } again && again.Expires > DateTimeOffset.UtcNow) return again.Token;
            var token = await PostTokenAsync(new() { ["grant_type"] = "refresh_token", ["refresh_token"] = account.RefreshToken }, ct);
            if (!string.IsNullOrEmpty(token.RefreshToken) && token.RefreshToken != account.RefreshToken)
            {
                // Spotify may rotate the refresh token: keep the new one, or the next restart cannot log in.
                var data = store.Get();
                if (data.Account != null) store.Save(new SpotifyData { Account = new SpotifyAccount
                {
                    Id = data.Account.Id, DisplayName = data.Account.DisplayName, Product = data.Account.Product, RefreshToken = token.RefreshToken,
                } });
            }
            _accessToken = (token.AccessToken, DateTimeOffset.UtcNow.AddSeconds(token.ExpiresIn - 60));
            return token.AccessToken;
        }
        finally { _tokenLock.Release(); }
    }

    private async Task<TokenResponse> PostTokenAsync(Dictionary<string, string> form, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Post, TokenEndpoint) { Content = new FormUrlEncodedContent(form) };
        req.Headers.Authorization = new AuthenticationHeaderValue("Basic",
            Convert.ToBase64String(Encoding.UTF8.GetBytes($"{Options.ClientId}:{Options.ClientSecret}")));
        using var res = await http.SendAsync(req, ct);
        var body = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            var err = TryRead(body, "error");
            var desc = TryRead(body, "error_description");
            throw new SpotifyException(err switch
            {
                "invalid_grant" when desc?.Contains("redirect", StringComparison.OrdinalIgnoreCase) == true
                    => $"De redirect-URI klopt niet. Zet precies {Options.EffectiveRedirectUri} in je Spotify-app.",
                "invalid_grant" => "Toegang verlopen of ingetrokken. Verbind Spotify opnieuw.",
                "invalid_client" => "Client-ID of client-secret van Spotify klopt niet.",
                _ => $"Spotify weigerde ({(int)res.StatusCode}): {desc ?? err ?? body}",
            });
        }
        return JsonSerializer.Deserialize<TokenResponse>(body) ?? throw new SpotifyException("Leeg antwoord van Spotify");
    }

    private static string DeviceQuery(string? deviceId, string sep = "?") =>
        string.IsNullOrWhiteSpace(deviceId) ? "" : $"{sep}device_id={Uri.EscapeDataString(deviceId)}";

    private static long Now() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    private static SpotifyDeviceDto? ToDevice(JsonElement d) =>
        d.ValueKind == JsonValueKind.Object && Str(d, "id") is { } id
            ? new SpotifyDeviceDto(id, Str(d, "name") ?? id, Str(d, "type") ?? "", Bool(d, "is_active"), Bool(d, "is_restricted"),
                Int(d, "volume_percent"),
                !d.TryGetProperty("supports_volume", out var sv) || sv.ValueKind != JsonValueKind.False)
            : null;

    private static SpotifyItemDto? ToItem(JsonElement e)
    {
        if (e.ValueKind != JsonValueKind.Object || Str(e, "uri") is not { } uri || Str(e, "type") is not { } kind) return null;
        string? subtitle = kind switch
        {
            "playlist" => e.TryGetProperty("owner", out var o) ? Str(o, "display_name") : null,
            "album" or "track" => string.Join(", ", Arr(e, "artists").Select(a => Str(a, "name")).OfType<string>()),
            _ => null,
        };
        var image = Image(e) ?? (e.TryGetProperty("album", out var al) ? Image(al) : null);
        return new SpotifyItemDto(uri, kind, Str(e, "name") ?? "", string.IsNullOrEmpty(subtitle) ? null : subtitle, image);
    }

    /// <summary>The smallest image of at least 200 px (or the largest there is): sharp on a tile, light on Wi-Fi.</summary>
    private static string? Image(JsonElement e)
    {
        var images = Arr(e, "images").Select(i => (Url: Str(i, "url"), W: Int(i, "width") ?? 0))
            .Where(i => i.Url != null).ToList();
        if (images.Count == 0) return null;
        return (images.Where(i => i.W >= 200).OrderBy(i => i.W).FirstOrDefault().Url) ?? images.OrderByDescending(i => i.W).First().Url;
    }

    private static IEnumerable<JsonElement> Arr(JsonElement? e, string name) =>
        e is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty(name, out var a) && a.ValueKind == JsonValueKind.Array ? a.EnumerateArray() : [];

    private static string? Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static bool Bool(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

    /// <summary>Null-safe: Spotify sends null for e.g. image width or volume, and TryGetInt32 throws on a non-number.</summary>
    private static int? Int(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : null;

    private static string? TryRead(string json, string name)
    {
        try { using var d = JsonDocument.Parse(json); return Str(d.RootElement, name); }
        catch (JsonException) { return null; }
    }

    private class TokenResponse
    {
        [JsonPropertyName("access_token")] public string AccessToken { get; set; } = "";
        [JsonPropertyName("expires_in")] public int ExpiresIn { get; set; } = 3600;
        [JsonPropertyName("refresh_token")] public string? RefreshToken { get; set; }
    }
}

/// <summary>Keeps "now playing" fresh while a dashboard is open, and pushes changes over SignalR (event SpotifyState).
/// One poll for all screens, instead of every tablet asking Spotify itself.</summary>
public class SpotifyPoller(SpotifyClient spotify, HubConnectionCounter viewers, IHubContext<HomeyHub> hub, ILogger<SpotifyPoller> log) : BackgroundService
{
    private readonly SemaphoreSlim _wake = new(0, 1);
    public SpotifyPlayerDto Current { get; private set; } = SpotifyPlayerDto.Idle;

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        spotify.Changed += Wake;
        try
        {
            while (!ct.IsCancellationRequested)
            {
                var delay = TimeSpan.FromSeconds(30);
                if (spotify.Connected && viewers.Count > 0)
                {
                    try
                    {
                        await Publish(await spotify.PlayerAsync(ct), ct);
                        delay = TimeSpan.FromSeconds(Current.IsPlaying ? 5 : 15);
                    }
                    catch (Exception ex) when (ex is SpotifyException or HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
                    {
                        log.LogDebug("Spotify poll failed: {Message}", ex.Message);
                        delay = TimeSpan.FromSeconds(60);
                    }
                }
                else if (!spotify.Connected && Current.Active) await Publish(SpotifyPlayerDto.Idle, ct);

                if (await WaitAsync(delay, ct)) await Task.Delay(800, ct); // after a command Spotify needs a moment
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        finally { spotify.Changed -= Wake; }
    }

    private async Task Publish(SpotifyPlayerDto now, CancellationToken ct)
    {
        var changed = !Current.SameAs(now);
        Current = now;
        if (changed) await hub.Clients.All.SendAsync("SpotifyState", now, ct);
    }

    private void Wake()
    {
        try { _wake.Release(); } catch (SemaphoreFullException) { }
    }

    /// <summary>True when woken by a command, false on timeout.</summary>
    private Task<bool> WaitAsync(TimeSpan timeout, CancellationToken ct) => _wake.WaitAsync(timeout, ct);
}
