namespace HomeyDash.Api.Models;

public class Dashboard
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Slug { get; set; }
    public int SortOrder { get; set; }
    public List<Page> Pages { get; set; } = [];
}

public class Page
{
    public int Id { get; set; }
    public int DashboardId { get; set; }
    public Dashboard? Dashboard { get; set; }
    public required string Name { get; set; }
    public required string Slug { get; set; }
    public int SortOrder { get; set; }
    public int Columns { get; set; } = 12;
    public List<Widget> Widgets { get; set; } = [];
}

public class Widget
{
    public int Id { get; set; }
    public int PageId { get; set; }
    public Page? Page { get; set; }

    /// <summary>Toggle, Dimmer, Thermostat, Sensor, FlowButton, MoodButton, NavTile. Stored as text so the
    /// frontend registry can add types without a migration.</summary>
    public required string Type { get; set; }

    public int X { get; set; }
    public int Y { get; set; }
    public int W { get; set; } = 2;
    public int H { get; set; } = 2;
    public string Title { get; set; } = "";

    /// <summary>Type-specific settings, e.g. {"deviceId":"…","capability":"onoff"}.</summary>
    public string ConfigJson { get; set; } = "{}";
}

public static class WidgetTypes
{
    public static readonly HashSet<string> All =
        ["Toggle", "Dimmer", "LightGroup","Thermostat", "Sensor", "FlowButton", "MoodButton", "NavTile", "Camera",
         "Clock", "Weather", "Calendar", "Energy", "Notifications", "Media", "Timer", "Alarm", "Cover", "Slider", "Variable",
         "HouseStatus", "Rain", "EnergyPrice", "Waste"];
}
