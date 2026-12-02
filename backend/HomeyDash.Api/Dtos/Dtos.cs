using System.Text.Json;
using HomeyDash.Api.Models;

namespace HomeyDash.Api.Dtos;

// ---- Read models ----
public record PageSummaryDto(int Id, string Name, string Slug, int SortOrder);
public record DashboardDto(int Id, string Name, string Slug, int SortOrder, List<PageSummaryDto> Pages);
public record WidgetDto(int Id, int PageId, string Type, int X, int Y, int W, int H, string Title, JsonElement Config);
public record PageDto(int Id, int DashboardId, string Name, string Slug, int SortOrder, int Columns, List<WidgetDto> Widgets);

// ---- Write models ----
public record CreateDashboardRequest(string Name);
public record UpdateDashboardRequest(string Name, int SortOrder);
public record CreatePageRequest(int DashboardId, string Name, int Columns = 12);
public record UpdatePageRequest(string Name, int SortOrder, int Columns);
public record LayoutItemRequest(int Id, int X, int Y, int W, int H);
public record CreateWidgetRequest(int PageId, string Type, int X, int Y, int W, int H, string? Title, JsonElement? Config);
public record UpdateWidgetRequest(string Title, JsonElement Config);
public record SetCapabilityRequest(JsonElement Value);

// ---- Export / import ----
public record ExportWidget(string Type, int X, int Y, int W, int H, string Title, JsonElement Config);
public record ExportPage(string Name, string Slug, int SortOrder, int Columns, List<ExportWidget> Widgets);
public record ExportDashboard(string Name, string Slug, int SortOrder, List<ExportPage> Pages);
public record ExportFile(int Version, DateTimeOffset ExportedAt, List<ExportDashboard> Dashboards,
    HomeyDash.Api.Settings.AppSettings? Settings = null);

public static class Mapping
{
    public static JsonElement ParseConfig(string json)
    {
        try { return JsonDocument.Parse(string.IsNullOrWhiteSpace(json) ? "{}" : json).RootElement.Clone(); }
        catch (JsonException) { return JsonDocument.Parse("{}").RootElement.Clone(); }
    }

    public static DashboardDto ToDto(this Dashboard d) => new(d.Id, d.Name, d.Slug, d.SortOrder,
        d.Pages.OrderBy(p => p.SortOrder).ThenBy(p => p.Id)
            .Select(p => new PageSummaryDto(p.Id, p.Name, p.Slug, p.SortOrder)).ToList());

    public static WidgetDto ToDto(this Widget w) =>
        new(w.Id, w.PageId, w.Type, w.X, w.Y, w.W, w.H, w.Title, ParseConfig(w.ConfigJson));

    public static PageDto ToDto(this Page p) => new(p.Id, p.DashboardId, p.Name, p.Slug, p.SortOrder, p.Columns,
        p.Widgets.OrderBy(w => w.Y).ThenBy(w => w.X).Select(ToDto).ToList());
}
