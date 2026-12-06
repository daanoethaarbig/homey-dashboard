using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using HomeyDash.Api.Settings;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Info;

/// <summary>OAuth client from Google Cloud ("Web application"). Env: Google__ClientId, Google__ClientSecret.</summary>
public class GoogleOptions
{
    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
    /// <summary>Optional fixed redirect URI, e.g. https://dash.example.nl/api/google/callback.
    /// Empty = derived from the address the browser uses (origin + /api/google/callback).</summary>
    public string RedirectUri { get; set; } = "";

    public bool Configured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
}

public class GoogleData
{
    public List<GoogleAccount> Accounts { get; set; } = [];
}

public class GoogleAccount
{
    public string Email { get; set; } = "";
    /// <summary>Secret. Never sent to the browser.</summary>
    public string RefreshToken { get; set; } = "";
    /// <summary>Google Workspace account (id_token has an "hd" claim): new calendars start as "busy".</summary>
    public bool Work { get; set; }
    /// <summary>The refresh token was rejected (invalid_grant); the account must log in again.</summary>
    public bool LoginLost { get; set; }
    public List<GoogleCalendarEntry> Calendars { get; set; } = [];
}

public class GoogleCalendarEntry
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Color { get; set; } = "#4f8cff";
    public bool Enabled { get; set; }
    public CalendarDisplay Display { get; set; } = CalendarDisplay.Full;
}

/// <summary>Connected Google accounts and their refresh tokens, in data/google.json (next to settings.json).</summary>
public class GoogleStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _path;
    private readonly Lock _lock = new();
    private GoogleData? _cached;

    public GoogleStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "google.json");
    }

    public GoogleData Get()
    {
        lock (_lock)
        {
            if (_cached != null) return _cached;
            try { _cached = File.Exists(_path) ? JsonSerializer.Deserialize<GoogleData>(File.ReadAllText(_path), Json) : null; }
            catch (JsonException) { _cached = null; }
            return _cached ??= new GoogleData();
        }
    }

    /// <summary>Changes a copy and saves it, so readers never see a half-changed list.</summary>
    public GoogleData Update(Action<GoogleData> change)
    {
        lock (_lock)
        {
            var copy = JsonSerializer.Deserialize<GoogleData>(JsonSerializer.Serialize(Get(), Json), Json)!;
            change(copy);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(copy, Json));
            File.Move(tmp, _path, overwrite: true);
            return _cached = copy;
        }
    }
}

public class GoogleException(string message, bool invalidGrant = false) : Exception(message)
{
    public bool InvalidGrant { get; } = invalidGrant;
}

/// <summary>Google OAuth (authorization code flow, offline access) and the Calendar API, read-only.</summary>
public class GoogleCalendarClient(HttpClient http, GoogleStore store, IOptions<GoogleOptions> options, ILogger<GoogleCalendarClient> log)
{
    public const string Scopes = "openid email https://www.googleapis.com/auth/calendar.readonly";
    private const string AuthEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
    private const string TokenEndpoint = "https://oauth2.googleapis.com/token";
    private const string ApiBase = "https://www.googleapis.com/calendar/v3/";

    private readonly ConcurrentDictionary<string, PendingLogin> _pending = new();
    private readonly ConcurrentDictionary<string, (string Token, DateTimeOffset Expires)> _accessTokens = new();
    private readonly ConcurrentDictionary<string, (DateTimeOffset At, string Key, List<CalendarEventDto> Events)> _eventCache = new();

    private record PendingLogin(string Origin, string RedirectUri, DateTimeOffset Expires);

    public GoogleOptions Options => options.Value;

    public string RedirectUriFor(string origin) =>
        string.IsNullOrWhiteSpace(Options.RedirectUri) ? origin.TrimEnd('/') + "/api/google/callback" : Options.RedirectUri;

    // ------------------------------------------------------------------ OAuth

    /// <summary>Google login URL. The state ties the callback to this request and remembers where to send the browser back.</summary>
    public string StartLogin(string origin, string? loginHint)
    {
        foreach (var (k, v) in _pending) if (v.Expires < DateTimeOffset.UtcNow) _pending.TryRemove(k, out _);
        var state = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        var redirect = RedirectUriFor(origin);
        _pending[state] = new PendingLogin(origin.TrimEnd('/'), redirect, DateTimeOffset.UtcNow.AddMinutes(15));
        var q = new Dictionary<string, string>
        {
            ["client_id"] = Options.ClientId,
            ["redirect_uri"] = redirect,
            ["response_type"] = "code",
            ["scope"] = Scopes,
            ["access_type"] = "offline",
            ["prompt"] = "consent select_account", // consent: always hand out a refresh token
            ["include_granted_scopes"] = "true",
            ["state"] = state,
        };
        if (!string.IsNullOrWhiteSpace(loginHint)) q["login_hint"] = loginHint;
        return AuthEndpoint + "?" + string.Join("&", q.Select(kv => $"{kv.Key}={Uri.EscapeDataString(kv.Value)}"));
    }

    /// <summary>Where the login with this state started, so errors can go back to the same address.</summary>
    public string? OriginFor(string state) => _pending.TryGetValue(state, out var p) ? p.Origin : null;

    /// <summary>Handles Google's redirect: swaps the code for tokens and stores the account.
    /// Returns where to send the browser and the connected e-mail address.</summary>
    public async Task<(string Origin, string Email)> CompleteLoginAsync(string state, string code, CancellationToken ct)
    {
        if (!_pending.TryRemove(state, out var p) || p.Expires < DateTimeOffset.UtcNow)
            throw new GoogleException("Inlogpoging verlopen of onbekend. Probeer het opnieuw.");

        var token = await PostTokenAsync(new()
        {
            ["code"] = code,
            ["client_id"] = Options.ClientId,
            ["client_secret"] = Options.ClientSecret,
            ["redirect_uri"] = p.RedirectUri,
            ["grant_type"] = "authorization_code",
        }, ct);
        if (string.IsNullOrEmpty(token.RefreshToken))
            throw new GoogleException("Google gaf geen vernieuwingstoken. Verwijder de toegang bij myaccount.google.com/permissions en probeer opnieuw.");
        if (token.Scope is { } scope && !scope.Contains("calendar.readonly"))
            throw new GoogleException("Geen toestemming voor je agenda gegeven. Vink 'Agenda bekijken' aan bij het inloggen.");

        string? email, hd;
        using (var idToken = OAuthTokens.IdTokenPayload(token.IdToken))
        {
            email = idToken == null ? null : Str(idToken.RootElement, "email");
            hd = idToken == null ? null : Str(idToken.RootElement, "hd");
        }
        if (email == null) throw new GoogleException("Kon het e-mailadres van het account niet lezen.");
        var work = !string.IsNullOrWhiteSpace(hd);
        _accessTokens[email] = (token.AccessToken, DateTimeOffset.UtcNow.AddSeconds(token.ExpiresIn - 60));
        var calendars = await FetchCalendarListAsync(token.AccessToken, ct);

        store.Update(d =>
        {
            var existing = d.Accounts.FirstOrDefault(a => a.Email.Equals(email, StringComparison.OrdinalIgnoreCase));
            var account = existing ?? new GoogleAccount { Email = email };
            account.RefreshToken = token.RefreshToken;
            account.Work = work;
            account.LoginLost = false;
            account.Calendars = Merge(account.Calendars, calendars, firstTime: existing == null, work);
            if (existing == null) d.Accounts.Add(account);
        });
        _eventCache.Clear();
        return (p.Origin, email);
    }

    public async Task DisconnectAsync(string email, CancellationToken ct)
    {
        var account = Find(email);
        if (account == null) return;
        try
        {
            using var res = await http.PostAsync("https://oauth2.googleapis.com/revoke",
                new FormUrlEncodedContent(new Dictionary<string, string> { ["token"] = account.RefreshToken }), ct);
            if (!res.IsSuccessStatusCode) log.LogInformation("Google revoke for {Email}: {Status}", email, res.StatusCode);
        }
        catch (Exception ex) { log.LogWarning("Google revoke failed: {Message}", ex.Message); } // remove locally anyway
        store.Update(d => d.Accounts.RemoveAll(a => a.Email.Equals(email, StringComparison.OrdinalIgnoreCase)));
        _accessTokens.TryRemove(account.Email, out _);
        _eventCache.Clear();
    }

    /// <summary>Re-reads the account's calendar list from Google (new or removed calendars), keeping the choices made.</summary>
    public async Task RefreshCalendarListAsync(string email, CancellationToken ct)
    {
        var account = Find(email) ?? throw new GoogleException("Account niet gevonden");
        var calendars = await FetchCalendarListAsync(await AccessTokenAsync(account, ct), ct);
        store.Update(d =>
        {
            var a = d.Accounts.First(x => x.Email == account.Email);
            a.Calendars = Merge(a.Calendars, calendars, firstTime: false, a.Work);
        });
    }

    public void SaveCalendarChoices(string email, List<GoogleCalendarEntry> choices)
    {
        store.Update(d =>
        {
            var a = d.Accounts.FirstOrDefault(x => x.Email.Equals(email, StringComparison.OrdinalIgnoreCase))
                    ?? throw new GoogleException("Account niet gevonden");
            foreach (var c in a.Calendars)
            {
                var choice = choices.FirstOrDefault(x => x.Id == c.Id);
                if (choice == null) continue;
                c.Enabled = choice.Enabled;
                c.Display = choice.Display;
                if (!string.IsNullOrWhiteSpace(choice.Name)) c.Name = choice.Name.Trim();
                if (IsColor(choice.Color)) c.Color = choice.Color;
            }
        });
        _eventCache.Clear();
    }

    public static List<GoogleCalendarEntry> Merge(List<GoogleCalendarEntry> current, List<(GoogleCalendarEntry Entry, bool Primary)> fromGoogle, bool firstTime, bool work) =>
        fromGoogle.Select(g => current.FirstOrDefault(c => c.Id == g.Entry.Id) is { } kept
                ? kept
                : new GoogleCalendarEntry { Id = g.Entry.Id, Name = g.Entry.Name, Color = g.Entry.Color, Enabled = firstTime && g.Primary, Display = work ? CalendarDisplay.Busy : CalendarDisplay.Full })
            .ToList();

    // ------------------------------------------------------------------ Calendar API

    private async Task<List<(GoogleCalendarEntry Entry, bool Primary)>> FetchCalendarListAsync(string accessToken, CancellationToken ct)
    {
        var list = new List<(GoogleCalendarEntry, bool)>();
        string? pageToken = null;
        do
        {
            var url = "users/me/calendarList?minAccessRole=reader&maxResults=250" + (pageToken != null ? "&pageToken=" + Uri.EscapeDataString(pageToken) : "");
            using var doc = await GetJsonAsync(url, accessToken, ct);
            foreach (var item in Items(doc.RootElement))
            {
                var id = Str(item, "id");
                if (id == null) continue;
                list.Add((new GoogleCalendarEntry
                {
                    Id = id,
                    Name = Str(item, "summaryOverride") ?? Str(item, "summary") ?? id,
                    Color = Str(item, "backgroundColor") is { } col && IsColor(col) ? col : "#4f8cff",
                }, item.TryGetProperty("primary", out var pr) && pr.ValueKind == JsonValueKind.True));
            }
            pageToken = Str(doc.RootElement, "nextPageToken");
        } while (pageToken != null);
        // Own calendar first, then the rest alphabetically.
        return list.OrderByDescending(x => x.Item2).ThenBy(x => x.Item1.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    /// <summary>Events of every enabled calendar between from and until (UTC). Cached 5 minutes.</summary>
    public async Task<(List<CalendarEventDto> Events, List<string> Errors)> GetEventsAsync(DateTime fromUtc, DateTime untilUtc, CancellationToken ct)
    {
        var events = new List<CalendarEventDto>();
        var errors = new List<string>();
        if (!Options.Configured) return (events, errors);

        foreach (var account in store.Get().Accounts)
        {
            if (account.LoginLost) { errors.Add(LoginLostMessage(account.Email)); continue; }
            var enabled = account.Calendars.Where(c => c.Enabled).ToList();
            if (enabled.Count == 0) continue;
            string token;
            try { token = await AccessTokenAsync(account, ct); }
            catch (Exception ex) when (ex is GoogleException or HttpRequestException or TaskCanceledException)
            {
                errors.Add(ex is GoogleException { InvalidGrant: true } ? LoginLostMessage(account.Email) : $"Google ({account.Email}): {ex.Message}");
                continue;
            }
            foreach (var cal in enabled)
            {
                try { events.AddRange(await CalendarEventsAsync(cal, token, fromUtc, untilUtc, ct)); }
                catch (Exception ex) when (ex is GoogleException or HttpRequestException or TaskCanceledException or JsonException)
                {
                    log.LogWarning("Google calendar {Name} failed: {Message}", cal.Name, ex.Message);
                    errors.Add($"{cal.Name}: {ex.Message}");
                }
            }
        }
        return (events, errors);
    }

    private async Task<List<CalendarEventDto>> CalendarEventsAsync(GoogleCalendarEntry cal, string token, DateTime fromUtc, DateTime untilUtc, CancellationToken ct)
    {
        var key = $"{fromUtc:o}|{untilUtc:o}|{cal.Name}|{cal.Color}|{cal.Display}";
        if (_eventCache.TryGetValue(cal.Id, out var c) && c.Key == key && DateTimeOffset.UtcNow - c.At < TimeSpan.FromMinutes(5)) return c.Events;

        var result = new List<CalendarEventDto>();
        string? pageToken = null;
        do
        {
            var url = $"calendars/{Uri.EscapeDataString(cal.Id)}/events?singleEvents=true&orderBy=startTime&maxResults=250" +
                      $"&timeMin={Uri.EscapeDataString(fromUtc.ToString("yyyy-MM-ddTHH:mm:ssZ"))}&timeMax={Uri.EscapeDataString(untilUtc.ToString("yyyy-MM-ddTHH:mm:ssZ"))}" +
                      (pageToken != null ? "&pageToken=" + Uri.EscapeDataString(pageToken) : "");
            using var doc = await GetJsonAsync(url, token, ct);
            foreach (var e in Items(doc.RootElement))
            {
                if (ParseEvent(e, cal) is { } dto) result.Add(dto);
            }
            pageToken = Str(doc.RootElement, "nextPageToken");
        } while (pageToken != null && result.Count < 1000);

        _eventCache[cal.Id] = (DateTimeOffset.UtcNow, key, result);
        return result;
    }

    public static string LoginLostMessage(string email) => $"Google ({email}): opnieuw inloggen bij Instellingen → Agenda's";

    /// <summary>One Google event as a dashboard event; null for cancelled, declined or unreadable ones.
    /// Only flags Busy; the masking to "Bezet" happens in CalendarEvents.Finish.</summary>
    public static CalendarEventDto? ParseEvent(JsonElement e, GoogleCalendarEntry cal)
    {
        if (Str(e, "status") == "cancelled") return null;
        if (IsDeclinedBySelf(e)) return null;
        if (!e.TryGetProperty("start", out var s) || !e.TryGetProperty("end", out var en)) return null;
        var allDay = Str(s, "date") != null;
        string start, end;
        if (allDay) { start = Str(s, "date")!; end = Str(en, "date") ?? start; }
        else if (DateTimeOffset.TryParse(Str(s, "dateTime"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var sd) &&
                 DateTimeOffset.TryParse(Str(en, "dateTime"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var ed))
        { start = sd.UtcDateTime.ToString("o"); end = ed.UtcDateTime.ToString("o"); }
        else return null;
        var title = Str(e, "summary");
        var priv = Str(e, "visibility") is "private" or "confidential";
        return new CalendarEventDto(string.IsNullOrWhiteSpace(title) ? "(geen titel)" : title, start, end, allDay, Str(e, "location"),
            cal.Name, cal.Color, CalendarEvents.IsBusy(cal.Display, priv));
    }

    private static bool IsDeclinedBySelf(JsonElement e) =>
        e.TryGetProperty("attendees", out var att) && att.ValueKind == JsonValueKind.Array &&
        att.EnumerateArray().Any(a => a.TryGetProperty("self", out var self) && self.ValueKind == JsonValueKind.True && Str(a, "responseStatus") == "declined");

    // ------------------------------------------------------------------ plumbing

    private GoogleAccount? Find(string email) =>
        store.Get().Accounts.FirstOrDefault(a => a.Email.Equals(email, StringComparison.OrdinalIgnoreCase));

    private async Task<string> AccessTokenAsync(GoogleAccount account, CancellationToken ct)
    {
        if (_accessTokens.TryGetValue(account.Email, out var t) && t.Expires > DateTimeOffset.UtcNow) return t.Token;
        TokenResponse token;
        try
        {
            token = await PostTokenAsync(new()
            {
                ["client_id"] = Options.ClientId,
                ["client_secret"] = Options.ClientSecret,
                ["refresh_token"] = account.RefreshToken,
                ["grant_type"] = "refresh_token",
            }, ct);
        }
        catch (GoogleException ex) when (ex.InvalidGrant)
        {
            store.Update(d =>
            {
                if (d.Accounts.FirstOrDefault(a => a.Email.Equals(account.Email, StringComparison.OrdinalIgnoreCase)) is { } a) a.LoginLost = true;
            });
            _accessTokens.TryRemove(account.Email, out _);
            _eventCache.Clear();
            throw new GoogleException(LoginLostMessage(account.Email), invalidGrant: true);
        }
        _accessTokens[account.Email] = (token.AccessToken, DateTimeOffset.UtcNow.AddSeconds(token.ExpiresIn - 60));
        return token.AccessToken;
    }

    private async Task<TokenResponse> PostTokenAsync(Dictionary<string, string> form, CancellationToken ct)
    {
        using var res = await http.PostAsync(TokenEndpoint, new FormUrlEncodedContent(form), ct);
        var body = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            var err = TryRead(body, "error");
            throw new GoogleException(err switch
            {
                "invalid_grant" => "Toegang verlopen of ingetrokken. Verbind het account opnieuw.",
                "invalid_client" or "unauthorized_client" => "Client-ID of client-secret klopt niet.",
                "redirect_uri_mismatch" => "De redirect-URI staat niet in Google Cloud.",
                _ => $"Google weigerde ({(int)res.StatusCode}): {TryRead(body, "error_description") ?? err ?? body}",
            }, invalidGrant: err == "invalid_grant");
        }
        return JsonSerializer.Deserialize<TokenResponse>(body) ?? throw new GoogleException("Leeg antwoord van Google");
    }

    private async Task<JsonDocument> GetJsonAsync(string relativeUrl, string accessToken, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, ApiBase + relativeUrl);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var res = await http.SendAsync(req, ct);
        var body = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            string? message = null;
            try
            {
                using var d = JsonDocument.Parse(body);
                if (d.RootElement.TryGetProperty("error", out var e) && e.ValueKind == JsonValueKind.Object) message = Str(e, "message");
            }
            catch (JsonException) { }
            throw new GoogleException($"Google Agenda ({(int)res.StatusCode}): {message ?? res.ReasonPhrase}");
        }
        return JsonDocument.Parse(body);
    }

    private static IEnumerable<JsonElement> Items(JsonElement root) =>
        root.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array ? items.EnumerateArray() : [];

    private static string? Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static string? TryRead(string json, string name)
    {
        try { using var d = JsonDocument.Parse(json); return Str(d.RootElement, name); }
        catch (JsonException) { return null; }
    }

    public static bool IsColor(string? s) => s is { Length: 7 } && s[0] == '#' && s.Skip(1).All(Uri.IsHexDigit);

    private class TokenResponse
    {
        [JsonPropertyName("access_token")] public string AccessToken { get; set; } = "";
        [JsonPropertyName("expires_in")] public int ExpiresIn { get; set; } = 3600;
        [JsonPropertyName("refresh_token")] public string? RefreshToken { get; set; }
        [JsonPropertyName("id_token")] public string? IdToken { get; set; }
        [JsonPropertyName("scope")] public string? Scope { get; set; }
    }
}
