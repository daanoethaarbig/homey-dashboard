using HomeyDash.Api.Cameras;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Controllers;

public record CamerasInfo(bool Configured, string? BaseUrl, List<string> Streams, string? Error);

[ApiController, Route("api/cameras")]
public class CamerasController(IOptions<Go2rtcOptions> options, Go2rtcClient go2rtc, ILogger<CamerasController> log) : ControllerBase
{
    /// <summary>go2rtc address for the browser + available stream names for the editor.</summary>
    [HttpGet]
    public async Task<CamerasInfo> Get(CancellationToken ct)
    {
        var baseUrl = options.Value.BaseUrl.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl)) return new(false, null, [], null);
        try
        {
            return new(true, baseUrl, await go2rtc.GetStreamsAsync(ct), null);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
        {
            log.LogWarning("go2rtc not reachable at {Url}: {Message}", baseUrl, ex.Message);
            // Still return the base URL: tiles can try to play even when listing failed.
            return new(true, baseUrl, [], $"go2rtc niet bereikbaar op {baseUrl}: {ex.Message}");
        }
    }
}
