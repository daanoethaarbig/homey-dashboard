using HomeyDash.Api.Homey;
using HomeyDash.Api.Info;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Controllers;

[ApiController, Route("api")]
public class InfoController : ControllerBase
{
    /// <summary>Weather for the location in the settings. 204 when no location is set.</summary>
    [HttpGet("weather")]
    public async Task<IActionResult> Weather([FromServices] WeatherService weather, CancellationToken ct) =>
        await weather.GetAsync(ct) is { } w ? Ok(w) : NoContent();

    /// <summary>Buienradar: rain in the next 2 hours for the weather location. 204 when no location is set or no data.</summary>
    [HttpGet("rain")]
    public async Task<IActionResult> Rain([FromServices] RainService rain, CancellationToken ct) =>
        await rain.GetAsync(ct) is { } r ? Ok(r) : NoContent();

    /// <summary>EnergyZero day-ahead prices for today and tomorrow (incl. btw + the markup from the settings). 204 when unavailable.</summary>
    [HttpGet("energy-prices")]
    public async Task<IActionResult> EnergyPrices([FromServices] EnergyPriceService prices, CancellationToken ct) =>
        await prices.GetAsync(ct) is { } p ? Ok(p) : NoContent();

    /// <summary>Afvalkalender: pickups in the next `days` days. 204 when no link is set or it cannot be read.</summary>
    [HttpGet("waste")]
    public async Task<IActionResult> Waste([FromServices] WasteService waste, [FromQuery] int days = 14, CancellationToken ct = default) =>
        await waste.GetAsync(Math.Clamp(days, 1, 60), ct) is { } w ? Ok(w) : NoContent();

    [HttpGet("weather/geocode")]
    public async Task<ActionResult<List<GeoResult>>> Geocode([FromQuery] string q, [FromServices] WeatherService weather, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(q) || q.Length < 2) return new List<GeoResult>();
        try { return await weather.SearchAsync(q.Trim(), ct); }
        catch (HttpRequestException ex) { return Problem(ex.Message, statusCode: 502); }
    }

    [HttpGet("calendar")]
    public Task<CalendarDto> Calendar([FromServices] CalendarService calendar, [FromQuery] int days = 7, CancellationToken ct = default) =>
        calendar.GetAsync(Math.Clamp(days, 1, 31), ct);

    /// <summary>Opens a camera full screen on every kiosk screen. Meant for a Homey flow
    /// ("HTTP request" card): POST /api/display/popup {"stream":"voordeur","seconds":30}.</summary>
    [HttpPost("display/popup")]
    public async Task<IActionResult> Popup(PopupRequest req, [FromServices] IHubContext<HomeyHub> hub, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Stream)) return BadRequest("stream is required");
        await hub.Clients.All.SendAsync("ShowCamera", new { stream = req.Stream, seconds = Math.Clamp(req.Seconds ?? 30, 5, 600), title = req.Title }, ct);
        return NoContent();
    }
}

public record PopupRequest(string Stream, int? Seconds, string? Title);

/// <summary>Photos for the screensaver from a mounted folder (Photos:Path, in Docker /photos).</summary>
[ApiController, Route("api/photos")]
public class PhotosController(IOptions<PhotoOptions> options) : ControllerBase
{
    private static readonly HashSet<string> Extensions = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

    [HttpGet]
    public List<string> List()
    {
        var dir = options.Value.Path;
        if (!Directory.Exists(dir)) return [];
        return Directory.EnumerateFiles(dir)
            .Where(f => Extensions.Contains(System.IO.Path.GetExtension(f).ToLowerInvariant()))
            .Select(f => System.IO.Path.GetFileName(f)).Order().ToList();
    }

    [HttpGet("{name}")]
    public IActionResult Get(string name)
    {
        // Only plain file names from the folder itself: no paths, no traversal.
        if (name != System.IO.Path.GetFileName(name) || !Extensions.Contains(System.IO.Path.GetExtension(name).ToLowerInvariant()))
            return NotFound();
        var full = System.IO.Path.GetFullPath(System.IO.Path.Combine(options.Value.Path, name));
        if (!System.IO.File.Exists(full)) return NotFound();
        Response.Headers.CacheControl = "public, max-age=86400";
        var type = System.IO.Path.GetExtension(name).ToLowerInvariant() switch
        {
            ".png" => "image/png", ".webp" => "image/webp", ".gif" => "image/gif", _ => "image/jpeg"
        };
        return PhysicalFile(full, type);
    }
}

public class PhotoOptions
{
    public string Path { get; set; } = "photos";
}
