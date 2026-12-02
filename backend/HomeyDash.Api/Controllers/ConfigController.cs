using HomeyDash.Api.Data;
using HomeyDash.Api.Dtos;
using HomeyDash.Api.Models;
using HomeyDash.Api.Security;
using HomeyDash.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HomeyDash.Api.Controllers;

[ApiController, Route("api/config")]
public class ConfigController(AppDbContext db, HomeyDash.Api.Settings.SettingsStore settings,
    Microsoft.Extensions.Options.IOptions<EditorOptions> editor) : ControllerBase
{
    public const int CurrentVersion = 1;

    /// <summary>Tells the frontend whether the editor asks for a PIN.</summary>
    [HttpGet("editor")]
    public object Editor([FromServices] Microsoft.Extensions.Options.IOptions<EditorOptions> o) =>
        new { pinRequired = !string.IsNullOrEmpty(o.Value.Pin) };

    /// <summary>Returns 204 when the X-Editor-Pin header is correct, 401 otherwise.</summary>
    [HttpPost("editor/verify"), RequireEditorPin]
    public IActionResult VerifyPin() => NoContent();

    /// <summary>Full configuration as JSON. Without database ids: NavTiles link by slug, so it imports cleanly.</summary>
    [HttpGet("export")]
    public async Task<IActionResult> Export()
    {
        var dashboards = await db.Dashboards.AsNoTracking()
            .Include(d => d.Pages).ThenInclude(p => p.Widgets)
            .OrderBy(d => d.SortOrder).ToListAsync();

        var file = new ExportFile(CurrentVersion, DateTimeOffset.UtcNow, dashboards.Select(d =>
            new ExportDashboard(d.Name, d.Slug, d.SortOrder, d.Pages.OrderBy(p => p.SortOrder).Select(p =>
                new ExportPage(p.Name, p.Slug, p.SortOrder, p.Columns, p.Widgets.OrderBy(w => w.Y).ThenBy(w => w.X)
                    .Select(w => new ExportWidget(w.Type, w.X, w.Y, w.W, w.H, w.Title, Mapping.ParseConfig(w.ConfigJson)))
                    .ToList())).ToList())).ToList(), ExportSettings());

        Response.Headers.ContentDisposition = $"attachment; filename=homeydash-{DateTime.Now:yyyyMMdd-HHmm}.json";
        return Ok(file);
    }

    /// <summary>Replaces the whole configuration with the uploaded export, in one transaction.</summary>
    [HttpPost("import"), RequireEditorPin]
    public async Task<IActionResult> Import(ExportFile file)
    {
        if (file.Version > CurrentVersion) return BadRequest($"Export version {file.Version} is newer than this app");
        if (file.Dashboards is null || file.Dashboards.Count == 0) return BadRequest("No dashboards in file");
        foreach (var w in file.Dashboards.SelectMany(d => d.Pages ?? []).SelectMany(p => p.Widgets ?? []))
            if (!WidgetTypes.All.Contains(w.Type)) return BadRequest($"Unknown widget type '{w.Type}'");

        await using var tx = await db.Database.BeginTransactionAsync();
        await db.Widgets.ExecuteDeleteAsync();
        await db.Pages.ExecuteDeleteAsync();
        await db.Dashboards.ExecuteDeleteAsync();

        var dashSlugs = new List<string>();
        foreach (var d in file.Dashboards)
        {
            var dash = new Dashboard { Name = d.Name, Slug = Slugs.Unique(d.Slug ?? d.Name, dashSlugs), SortOrder = d.SortOrder };
            dashSlugs.Add(dash.Slug);
            var pageSlugs = new List<string>();
            foreach (var p in d.Pages ?? [])
            {
                var page = new Page
                {
                    Name = p.Name, Slug = Slugs.Unique(p.Slug ?? p.Name, pageSlugs), SortOrder = p.SortOrder,
                    Columns = Math.Clamp(p.Columns, 1, 24),
                    Widgets = (p.Widgets ?? []).Select(w => new Widget
                    {
                        Type = w.Type, X = w.X, Y = w.Y, W = Math.Max(1, w.W), H = Math.Max(1, w.H),
                        Title = w.Title ?? "", ConfigJson = w.Config.ValueKind == System.Text.Json.JsonValueKind.Object
                            ? w.Config.GetRawText() : "{}"
                    }).ToList()
                };
                pageSlugs.Add(page.Slug);
                dash.Pages.Add(page);
            }
            if (dash.Pages.Count == 0) dash.Pages.Add(new Page { Name = "Home", Slug = "home" });
            db.Dashboards.Add(dash);
        }

        await db.SaveChangesAsync();
        await tx.CommitAsync();
        if (file.Settings is { } imported)
        {
            // Calendar links that were hidden in the export (no PIN) keep their current value.
            var current = settings.Get().Calendars.ToDictionary(c => c.Name, c => c.Url);
            foreach (var c in imported.Calendars.Where(c => string.IsNullOrEmpty(c.Url)))
                c.Url = current.GetValueOrDefault(c.Name, "");
            settings.Save(imported);
        }
        return NoContent();
    }

    /// <summary>Settings for the export. Private calendar links only with the editor PIN (or when none is set).</summary>
    private HomeyDash.Api.Settings.AppSettings ExportSettings()
    {
        var s = settings.Get();
        var pin = editor.Value.Pin;
        if (string.IsNullOrEmpty(pin) || Request.Headers["X-Editor-Pin"].ToString() == pin) return s;
        var json = System.Text.Json.JsonSerializer.Serialize(s);
        var copy = System.Text.Json.JsonSerializer.Deserialize<HomeyDash.Api.Settings.AppSettings>(json)!;
        foreach (var c in copy.Calendars) c.Url = "";
        return copy;
    }
}
