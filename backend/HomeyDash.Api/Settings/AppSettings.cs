using System.Text.Json;
using System.Text.Json.Serialization;

namespace HomeyDash.Api.Settings;

/// <summary>Global display settings (screensaver, night mode, weather, calendars, pop-ups). Stored as data/settings.json.</summary>
public class AppSettings
{
    public ScreensaverSettings Screensaver { get; set; } = new();
    public NightModeSettings NightMode { get; set; } = new();
    public WeatherSettings Weather { get; set; } = new();
    public List<CalendarSource> Calendars { get; set; } = [];
    public List<PopupRule> Popups { get; set; } = [];
    public EnergyPriceSettings EnergyPrice { get; set; } = new();
    public WasteSettings Waste { get; set; } = new();
}

public class ScreensaverSettings
{
    public bool Enabled { get; set; } = true;
    public int IdleMinutes { get; set; } = 3;
    public bool ShowPhotos { get; set; }
    public int PhotoSeconds { get; set; } = 20;
}

public class NightModeSettings
{
    public bool Enabled { get; set; }
    public string Start { get; set; } = "22:30";
    public string End { get; set; } = "07:00";
    /// <summary>0.1–1. A browser cannot change the backlight; the screen is darkened with an overlay.</summary>
    public double Brightness { get; set; } = 0.35;
}

/// <summary>Added to the market price (incl. btw): energiebelasting + inkoopvergoeding, in €/kWh. 0 = bare market price.</summary>
public class EnergyPriceSettings
{
    public double Markup { get; set; }
}

public class WasteSettings
{
    /// <summary>iCal link of the afvalkalender. Hidden from viewers without the editor PIN.</summary>
    public string CalendarUrl { get; set; } = "";
}

public class WeatherSettings
{
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public string? LocationName { get; set; }
}

public class CalendarSource
{
    public string Name { get; set; } = "";
    /// <summary>Private iCal address. Hidden from viewers without the editor PIN.</summary>
    public string Url { get; set; } = "";
    public string Color { get; set; } = "#f5b942";
    /// <summary>"full" = title and location; "busy" = only "Bezet".</summary>
    public CalendarDisplay Display { get; set; } = CalendarDisplay.Full;
}

/// <summary>Opens a camera full screen when a capability (or a Homey variable: deviceId "var:&lt;id&gt;") becomes true.</summary>
public class PopupRule
{
    public string Id { get; set; } = Guid.NewGuid().ToString("n")[..8];
    public string Name { get; set; } = "";
    public string DeviceId { get; set; } = "";
    public string Capability { get; set; } = "";
    public string Stream { get; set; } = "";
    public int Seconds { get; set; } = 30;
    public bool Sound { get; set; } = true;
}

/// <summary>Reads/writes settings.json next to the database. Small, so it is cached in memory.</summary>
public class SettingsStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _path;
    private readonly Lock _lock = new();
    private AppSettings? _cached;

    public SettingsStore(string dataDirectory)
    {
        Directory.CreateDirectory(dataDirectory);
        _path = Path.Combine(dataDirectory, "settings.json");
    }

    public AppSettings Get()
    {
        lock (_lock)
        {
            if (_cached != null) return _cached;
            try
            {
                _cached = File.Exists(_path) ? JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(_path), Json) : null;
            }
            catch (JsonException) { _cached = null; } // corrupt file: start from defaults, keep the file for inspection
            return _cached ??= new AppSettings();
        }
    }

    public void Save(AppSettings settings)
    {
        lock (_lock)
        {
            var tmp = _path + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(settings, Json));
            File.Move(tmp, _path, overwrite: true);
            _cached = settings;
        }
    }
}

public class CamelCaseEnumConverter<T>() : JsonStringEnumConverter<T>(JsonNamingPolicy.CamelCase) where T : struct, Enum;

[JsonConverter(typeof(CamelCaseEnumConverter<CalendarDisplay>))]
public enum CalendarDisplay { Full, Busy }
