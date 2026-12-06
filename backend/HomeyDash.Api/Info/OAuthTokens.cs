using System.Text.Json;
using System.Text.Json.Serialization;

namespace HomeyDash.Api.Info;

public static class OAuthTokens
{
    /// <summary>Parsed payload of an id_token. It comes straight from the provider's token endpoint over TLS,
    /// so the signature is not checked. The caller reads the claims and disposes the document. Null when unreadable.</summary>
    public static JsonDocument? IdTokenPayload(string? idToken)
    {
        var parts = idToken?.Split('.');
        if (parts is not { Length: 3 }) return null;
        try
        {
            var payload = parts[1].Replace('-', '+').Replace('_', '/');
            payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
            return JsonDocument.Parse(Convert.FromBase64String(payload));
        }
        catch (Exception ex) when (ex is FormatException or JsonException) { return null; }
    }

    public static string? Str(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    public static string? TryRead(string json, string name)
    {
        try { using var d = JsonDocument.Parse(json); return Str(d.RootElement, name); }
        catch (JsonException) { return null; }
    }

    public class TokenResponse
    {
        [JsonPropertyName("access_token")] public string AccessToken { get; set; } = "";
        [JsonPropertyName("expires_in")] public int ExpiresIn { get; set; } = 3600;
        [JsonPropertyName("refresh_token")] public string? RefreshToken { get; set; }
        [JsonPropertyName("id_token")] public string? IdToken { get; set; }
        [JsonPropertyName("scope")] public string? Scope { get; set; }
    }
}
