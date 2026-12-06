using System.Collections.Concurrent;
using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using HomeyDash.Api.Settings;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Info;

/// <summary>OAuth client from Microsoft Entra ("Web", any org + personal accounts). Env: Microsoft__ClientId, Microsoft__ClientSecret.</summary>
public class MicrosoftOptions
{
    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
    /// <summary>Optional fixed redirect URI. Empty = origin + /api/microsoft/callback.</summary>
    public string RedirectUri { get; set; } = "";

    public bool Configured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
}

public class MicrosoftData
{
    public List<MicrosoftAccount> Accounts { get; set; } = [];
}

public class MicrosoftAccount
{
    public string Email { get; set; } = "";
    /// <summary>Secret. Never sent to the browser.</summary>
    public string RefreshToken { get; set; } = "";
    /// <summary>Work or school account (tenant is not the personal-account tenant): new calendars start as "busy".</summary>
    public bool Work { get; set; }
    /// <summary>The refresh token was rejected (invalid_grant); the account must log in again.</summary>
    public bool LoginLost { get; set; }
    public List<MicrosoftCalendarEntry> Calendars { get; set; } = [];
}

public class MicrosoftCalendarEntry
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Color { get; set; } = "#0078d4";
    public bool Enabled { get; set; }
    public CalendarDisplay Display { get; set; } = CalendarDisplay.Full;
}

/// <summary>Connected Microsoft accounts and their refresh tokens, in data/microsoft.json.</summary>
public class MicrosoftStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _path;
    private readonly Lock _lock = new();
    private MicrosoftData? _cached;

    public MicrosoftStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "microsoft.json");
    }

    public MicrosoftData Get()
    {
        lock (_lock)
        {
            if (_cached != null) return _cached;
            try { _cached = File.Exists(_path) ? JsonSerializer.Deserialize<MicrosoftData>(File.ReadAllText(_path), Json) : null; }
            catch (JsonException) { _cached = null; }
            return _cached ??= new MicrosoftData();
        }
    }

    /// <summary>Changes a copy and saves it, so readers never see a half-changed list.</summary>
    public MicrosoftData Update(Action<MicrosoftData> change)
    {
        lock (_lock)
        {
            var copy = JsonSerializer.Deserialize<MicrosoftData>(JsonSerializer.Serialize(Get(), Json), Json)!;
            change(copy);
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(copy, Json));
            File.Move(tmp, _path, overwrite: true);
            return _cached = copy;
        }
    }
}

public class MicrosoftException(string message, bool invalidGrant = false) : Exception(message)
{
    public bool InvalidGrant { get; } = invalidGrant;
}

/// <summary>Microsoft identity platform (authorization code flow, offline access) and Graph calendars, read-only.</summary>
public class MicrosoftCalendarClient(HttpClient http, MicrosoftStore store, IOptions<MicrosoftOptions> options, ILogger<MicrosoftCalendarClient> log)
{
    public const string Scopes = "openid profile email offline_access https://graph.microsoft.com/Calendars.Read";
    private const string AuthEndpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
    private const string TokenEndpoint = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
    private const string ApiBase = "https://graph.microsoft.com/v1.0/";
    private const string PersonalTenant = "9188040d-6c67-4c5b-b112-36a304b66dad";
    private const string DefaultColor = "#0078d4";

    private readonly ConcurrentDictionary<string, PendingLogin> _pending = new();
    private readonly ConcurrentDictionary<string, (string Token, DateTimeOffset Expires)> _accessTokens = new();
    private readonly ConcurrentDictionary<string, (DateTimeOffset At, string Key, List<CalendarEventDto> Events)> _eventCache = new();

    private record PendingLogin(string Origin, string RedirectUri, DateTimeOffset Expires);

    public MicrosoftOptions Options => options.Value;

    public string RedirectUriFor(string origin) =>
        string.IsNullOrWhiteSpace(Options.RedirectUri) ? origin.TrimEnd('/') + "/api/microsoft/callback" : Options.RedirectUri;

    // ------------------------------------------------------------------ OAuth

    public string StartLogin(string origin, string? loginHint)
    {
        foreach (var (k, v) in _pending) if (v.Expires < DateTimeOffset.UtcNow) _pending.TryRemove(k, out _);
        var state = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        var redirect = RedirectUriFor(origin);
        _pending[state] = new PendingLogin(origin.TrimEnd('/'), redirect, DateTimeOffset.UtcNow.AddMinutes(15));
        var q = new Dictionary<string, string>
        {
            ["client_id"] = Options.ClientId,
            ["response_type"] = "code",
            ["redirect_uri"] = redirect,
            ["response_mode"] = "query",
            ["scope"] = Scopes,
            ["state"] = state,
            ["prompt"] = "select_account",
        };
        if (!string.IsNullOrWhiteSpace(loginHint)) q["login_hint"] = loginHint;
        return AuthEndpoint + "?" + string.Join("&", q.Select(kv => $"{kv.Key}={Uri.EscapeDataString(kv.Value)}"));
    }

    public string? OriginFor(string state) => _pending.TryGetValue(state, out var p) ? p.Origin : null;

    /// <summary>Handles Microsoft's redirect: swaps the code for tokens and stores the account.</summary>
    public async Task<(string Origin, string Email)> CompleteLoginAsync(string state, string code, CancellationToken ct)
    {
        if (!_pending.TryRemove(state, out var p) || p.Expires < DateTimeOffset.UtcNow)
            throw new MicrosoftException("Inlogpoging verlopen of onbekend. Probeer het opnieuw.");

        var token = await PostTokenAsync(new()
        {
            ["code"] = code,
            ["client_id"] = Options.ClientId,
            ["client_secret"] = Options.ClientSecret,
            ["redirect_uri"] = p.RedirectUri,
            ["grant_type"] = "authorization_code",
            ["scope"] = Scopes,
        }, ct);
        if (string.IsNullOrEmpty(token.RefreshToken))
            throw new MicrosoftException("Microsoft gaf geen vernieuwingstoken. Probeer opnieuw.");

        string? email, tid;
        using (var idToken = OAuthTokens.IdTokenPayload(token.IdToken))
        {
            email = idToken == null ? null : EmailFromClaims(idToken.RootElement);
            tid = idToken == null ? null : Str(idToken.RootElement, "tid");
        }
        if (email == null) throw new MicrosoftException("Kon het e-mailadres van het account niet lezen.");
        var work = IsWorkTenant(tid);
        _accessTokens[email] = (token.AccessToken, DateTimeOffset.UtcNow.AddSeconds(token.ExpiresIn - 60));
        var calendars = await FetchCalendarListAsync(token.AccessToken, ct);

        store.Update(d =>
        {
            var existing = d.Accounts.FirstOrDefault(a => a.Email.Equals(email, StringComparison.OrdinalIgnoreCase));
            var account = existing ?? new MicrosoftAccount { Email = email };
            account.RefreshToken = token.RefreshToken;
            account.Work = work;
            account.LoginLost = false;
            account.Calendars = Merge(account.Calendars, calendars, firstTime: existing == null, work);
            if (existing == null) d.Accounts.Add(account);
        });
        _eventCache.Clear();
        return (p.Origin, email);
    }

    /// <summary>Microsoft has no revoke endpoint for a single token, so the account is only removed locally.</summary>
    public Task DisconnectAsync(string email, CancellationToken ct)
    {
        store.Update(d => d.Accounts.RemoveAll(a => a.Email.Equals(email, StringComparison.OrdinalIgnoreCase)));
        _accessTokens.TryRemove(email, out _);
        _eventCache.Clear();
        return Task.CompletedTask;
    }

    public async Task RefreshCalendarListAsync(string email, CancellationToken ct)
    {
        var account = Find(email) ?? throw new MicrosoftException("Account niet gevonden");
        var calendars = await FetchCalendarListAsync(await AccessTokenAsync(account, ct), ct);
        store.Update(d =>
        {
            var a = d.Accounts.First(x => x.Email == account.Email);
            a.Calendars = Merge(a.Calendars, calendars, firstTime: false, a.Work);
        });
    }

    public void SaveCalendarChoices(string email, List<MicrosoftCalendarEntry> choices)
    {
        store.Update(d =>
        {
            var a = d.Accounts.FirstOrDefault(x => x.Email.Equals(email, StringComparison.OrdinalIgnoreCase))
                    ?? throw new MicrosoftException("Account niet gevonden");
            foreach (var c in a.Calendars)
            {
                var choice = choices.FirstOrDefault(x => x.Id == c.Id);
                if (choice == null) continue;
                c.Enabled = choice.Enabled;
                c.Display = choice.Display;
                if (!string.IsNullOrWhiteSpace(choice.Name)) c.Name = choice.Name.Trim();
                if (GoogleCalendarClient.IsColor(choice.Color)) c.Color = choice.Color;
            }
        });
        _eventCache.Clear();
    }

    public static List<MicrosoftCalendarEntry> Merge(List<MicrosoftCalendarEntry> current, List<(MicrosoftCalendarEntry Entry, bool Primary)> fromMicrosoft, bool firstTime, bool work) =>
        fromMicrosoft.Select(g => current.FirstOrDefault(c => c.Id == g.Entry.Id) is { } kept
                ? kept
                : new MicrosoftCalendarEntry { Id = g.Entry.Id, Name = g.Entry.Name, Color = g.Entry.Color, Enabled = firstTime && g.Primary, Display = work ? CalendarDisplay.Busy : CalendarDisplay.Full })
            .ToList();

    public static bool IsWorkTenant(string? tid) =>
        !string.IsNullOrWhiteSpace(tid) && !tid.Equals(PersonalTenant, StringComparison.OrdinalIgnoreCase);

    public static string? EmailFromClaims(JsonElement payload) => Str(payload, "email") ?? Str(payload, "preferred_username");

    public static string ConsentErrorMessage(string? error, string? description)
    {
        if (error == "consent_required" || description?.Contains("AADSTS65001") == true || description?.Contains("AADSTS90094") == true)
            return "Je werk- of schoolaccount staat koppelen niet toe. Vraag je IT-beheerder om toestemming, of gebruik een iCal-link.";
        if (error == "access_denied") return "Inloggen geannuleerd.";
        return "Microsoft: " + (description ?? error);
    }

    // ------------------------------------------------------------------ Graph

    private async Task<List<(MicrosoftCalendarEntry Entry, bool Primary)>> FetchCalendarListAsync(string accessToken, CancellationToken ct)
    {
        var list = new List<(MicrosoftCalendarEntry, bool)>();
        string? url = "me/calendars?$select=id,name,hexColor,isDefaultCalendar&$top=100";
        while (url != null)
        {
            using var doc = await GetJsonAsync(url, accessToken, ct);
            foreach (var item in Items(doc.RootElement))
                if (Str(item, "id") != null) list.Add(ParseCalendar(item));
            url = Str(doc.RootElement, "@odata.nextLink");
        }
        // Default calendar first, then the rest alphabetically.
        return list.OrderByDescending(x => x.Item2).ThenBy(x => x.Item1.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    public static (MicrosoftCalendarEntry Entry, bool Primary) ParseCalendar(JsonElement item)
    {
        var id = Str(item, "id") ?? "";
        var color = Str(item, "hexColor");
        return (new MicrosoftCalendarEntry
        {
            Id = id,
            Name = Str(item, "name") ?? id,
            Color = GoogleCalendarClient.IsColor(color) ? color! : DefaultColor,
        }, item.TryGetProperty("isDefaultCalendar", out var d) && d.ValueKind == JsonValueKind.True);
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
            catch (Exception ex) when (ex is MicrosoftException or HttpRequestException or TaskCanceledException)
            {
                errors.Add(ex is MicrosoftException { InvalidGrant: true } ? LoginLostMessage(account.Email) : $"Outlook ({account.Email}): {ex.Message}");
                continue;
            }
            foreach (var cal in enabled)
            {
                try { events.AddRange(await CalendarEventsAsync(cal, token, fromUtc, untilUtc, ct)); }
                catch (Exception ex) when (ex is MicrosoftException or HttpRequestException or TaskCanceledException or JsonException)
                {
                    log.LogWarning("Outlook calendar {Name} failed: {Message}", cal.Name, ex.Message);
                    errors.Add($"{cal.Name}: {ex.Message}");
                }
            }
        }
        return (events, errors);
    }

    private async Task<List<CalendarEventDto>> CalendarEventsAsync(MicrosoftCalendarEntry cal, string token, DateTime fromUtc, DateTime untilUtc, CancellationToken ct)
    {
        var key = $"{fromUtc:o}|{untilUtc:o}|{cal.Name}|{cal.Color}|{cal.Display}";
        if (_eventCache.TryGetValue(cal.Id, out var c) && c.Key == key && DateTimeOffset.UtcNow - c.At < TimeSpan.FromMinutes(5)) return c.Events;

        var result = new List<CalendarEventDto>();
        string? url = $"me/calendars/{Uri.EscapeDataString(cal.Id)}/calendarView" +
                      $"?startDateTime={Uri.EscapeDataString(fromUtc.ToString("yyyy-MM-ddTHH:mm:ssZ"))}&endDateTime={Uri.EscapeDataString(untilUtc.ToString("yyyy-MM-ddTHH:mm:ssZ"))}" +
                      "&$select=subject,start,end,isAllDay,location,sensitivity,isCancelled,responseStatus&$top=250";
        while (url != null && result.Count < 1000)
        {
            using var doc = await GetJsonAsync(url, token, ct);
            foreach (var e in Items(doc.RootElement))
                if (ParseEvent(e, cal) is { } dto) result.Add(dto);
            url = Str(doc.RootElement, "@odata.nextLink");
        }

        _eventCache[cal.Id] = (DateTimeOffset.UtcNow, key, result);
        return result;
    }

    public static string LoginLostMessage(string email) => $"Outlook ({email}): opnieuw inloggen bij Instellingen → Agenda's";

    /// <summary>One Graph event (requested in UTC) as a dashboard event; null for cancelled, declined or unreadable ones.
    /// Only flags Busy; the masking to "Bezet" happens in CalendarEvents.Finish.</summary>
    public static CalendarEventDto? ParseEvent(JsonElement e, MicrosoftCalendarEntry cal)
    {
        if (e.TryGetProperty("isCancelled", out var cancelled) && cancelled.ValueKind == JsonValueKind.True) return null;
        if (e.TryGetProperty("responseStatus", out var rs) && Str(rs, "response") == "declined") return null;
        if (!e.TryGetProperty("start", out var s) || !e.TryGetProperty("end", out var en)) return null;
        if (!TryUtc(s, out var sd) || !TryUtc(en, out var ed)) return null;
        var allDay = e.TryGetProperty("isAllDay", out var ad) && ad.ValueKind == JsonValueKind.True;
        var start = allDay ? sd.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : sd.ToString("o");
        var end = allDay ? ed.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : ed.ToString("o");
        var title = Str(e, "subject");
        var location = e.TryGetProperty("location", out var l) ? Str(l, "displayName") : null;
        var priv = Str(e, "sensitivity") is "private" or "confidential";
        return new CalendarEventDto(string.IsNullOrWhiteSpace(title) ? "(geen titel)" : title, start, end, allDay,
            string.IsNullOrWhiteSpace(location) ? null : location, cal.Name, cal.Color, CalendarEvents.IsBusy(cal.Display, priv));
    }

    private static bool TryUtc(JsonElement dt, out DateTime utc) =>
        DateTime.TryParse(Str(dt, "dateTime"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out utc);

    // ------------------------------------------------------------------ plumbing

    private MicrosoftAccount? Find(string email) =>
        store.Get().Accounts.FirstOrDefault(a => a.Email.Equals(email, StringComparison.OrdinalIgnoreCase));

    private async Task<string> AccessTokenAsync(MicrosoftAccount account, CancellationToken ct)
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
                ["scope"] = Scopes,
            }, ct);
        }
        catch (MicrosoftException ex) when (ex.InvalidGrant)
        {
            store.Update(d =>
            {
                if (d.Accounts.FirstOrDefault(a => a.Email.Equals(account.Email, StringComparison.OrdinalIgnoreCase)) is { } a) a.LoginLost = true;
            });
            _accessTokens.TryRemove(account.Email, out _);
            _eventCache.Clear();
            throw new MicrosoftException(LoginLostMessage(account.Email), invalidGrant: true);
        }
        if (!string.IsNullOrEmpty(token.RefreshToken) && token.RefreshToken != account.RefreshToken)
        {
            store.Update(d =>
            {
                if (d.Accounts.FirstOrDefault(a => a.Email.Equals(account.Email, StringComparison.OrdinalIgnoreCase)) is { } a) a.RefreshToken = token.RefreshToken;
            });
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
            var desc = TryRead(body, "error_description");
            throw new MicrosoftException(err switch
            {
                "invalid_grant" => "Toegang verlopen of ingetrokken. Verbind het account opnieuw.",
                "invalid_client" or "unauthorized_client" => "Client-ID of client-secret klopt niet.",
                "consent_required" or "access_denied" => ConsentErrorMessage(err, desc),
                _ when desc?.Contains("AADSTS65001") == true || desc?.Contains("AADSTS90094") == true => ConsentErrorMessage(err, desc),
                _ => $"Microsoft weigerde ({(int)res.StatusCode}): {desc ?? err ?? body}",
            }, invalidGrant: err == "invalid_grant");
        }
        return JsonSerializer.Deserialize<TokenResponse>(body) ?? throw new MicrosoftException("Leeg antwoord van Microsoft");
    }

    private async Task<JsonDocument> GetJsonAsync(string url, string accessToken, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url.StartsWith("http", StringComparison.OrdinalIgnoreCase) ? url : ApiBase + url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        req.Headers.TryAddWithoutValidation("Prefer", "outlook.timezone=\"UTC\"");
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
            throw new MicrosoftException($"Outlook-agenda ({(int)res.StatusCode}): {message ?? res.ReasonPhrase}");
        }
        return JsonDocument.Parse(body);
    }

    private static IEnumerable<JsonElement> Items(JsonElement root) =>
        root.TryGetProperty("value", out var items) && items.ValueKind == JsonValueKind.Array ? items.EnumerateArray() : [];

    private static string? Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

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
        [JsonPropertyName("id_token")] public string? IdToken { get; set; }
    }
}
