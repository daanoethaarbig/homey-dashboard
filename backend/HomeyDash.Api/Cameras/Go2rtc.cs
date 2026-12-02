using System.Text.Json;

namespace HomeyDash.Api.Cameras;

public class Go2rtcOptions
{
    /// <summary>go2rtc web/API address as the BROWSER sees it, e.g. http://192.168.1.70:1984.
    /// Video goes directly from go2rtc to the browser (WebRTC/MSE); the backend only lists streams.</summary>
    public string BaseUrl { get; set; } = "";
}

/// <summary>Reads the stream list from go2rtc (GET /api/streams returns an object keyed by stream name).</summary>
public class Go2rtcClient(HttpClient http)
{
    public async Task<List<string>> GetStreamsAsync(CancellationToken ct)
    {
        await using var stream = await http.GetStreamAsync("api/streams", ct);
        using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        return doc.RootElement.ValueKind == JsonValueKind.Object
            ? doc.RootElement.EnumerateObject().Select(p => p.Name).Order(StringComparer.OrdinalIgnoreCase).ToList()
            : [];
    }
}
