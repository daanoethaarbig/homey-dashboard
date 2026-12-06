using System.Text.Json;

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
}
