using HomeyDash.Api.Data;
using HomeyDash.Api.Dtos;
using HomeyDash.Api.Models;
using HomeyDash.Api.Security;
using HomeyDash.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HomeyDash.Api.Controllers;

[ApiController, Route("api/pages")]
public class PagesController(AppDbContext db) : ControllerBase
{
    /// <summary>A page including all of its widgets.</summary>
    [HttpGet("{id:int}")]
    public async Task<ActionResult<PageDto>> Get(int id)
    {
        var p = await db.Pages.AsNoTracking().Include(x => x.Widgets).FirstOrDefaultAsync(x => x.Id == id);
        return p is null ? NotFound() : p.ToDto();
    }

    [HttpPost, RequireEditorPin]
    public async Task<ActionResult<PageDto>> Create(CreatePageRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest("Name is required");
        if (!await db.Dashboards.AnyAsync(d => d.Id == req.DashboardId)) return BadRequest("Unknown dashboard");
        var siblings = await db.Pages.Where(p => p.DashboardId == req.DashboardId).ToListAsync();
        var p = new Page
        {
            DashboardId = req.DashboardId, Name = req.Name.Trim(),
            Slug = Slugs.Unique(req.Name, siblings.Select(s => s.Slug)),
            SortOrder = siblings.Count == 0 ? 0 : siblings.Max(s => s.SortOrder) + 1,
            Columns = Math.Clamp(req.Columns, 1, 24)
        };
        db.Pages.Add(p);
        await db.SaveChangesAsync();
        return CreatedAtAction(nameof(Get), new { id = p.Id }, p.ToDto());
    }

    [HttpPut("{id:int}"), RequireEditorPin]
    public async Task<ActionResult<PageDto>> Update(int id, UpdatePageRequest req)
    {
        var p = await db.Pages.Include(x => x.Widgets).FirstOrDefaultAsync(x => x.Id == id);
        if (p is null) return NotFound();
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest("Name is required");
        if (p.Name != req.Name.Trim())
        {
            p.Name = req.Name.Trim();
            p.Slug = Slugs.Unique(p.Name, await db.Pages
                .Where(x => x.DashboardId == p.DashboardId && x.Id != id).Select(x => x.Slug).ToListAsync());
        }
        p.SortOrder = req.SortOrder;
        p.Columns = Math.Clamp(req.Columns, 1, 24);
        await db.SaveChangesAsync();
        return p.ToDto();
    }

    [HttpDelete("{id:int}"), RequireEditorPin]
    public async Task<IActionResult> Delete(int id)
    {
        var p = await db.Pages.FindAsync(id);
        if (p is null) return NotFound();
        if (await db.Pages.CountAsync(x => x.DashboardId == p.DashboardId) == 1)
            return BadRequest("A dashboard needs at least one page");
        db.Pages.Remove(p);
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Saves all widget positions at once after dragging/resizing in the editor.</summary>
    [HttpPut("{id:int}/layout"), RequireEditorPin]
    public async Task<IActionResult> SaveLayout(int id, List<LayoutItemRequest> items)
    {
        var widgets = await db.Widgets.Where(w => w.PageId == id).ToDictionaryAsync(w => w.Id);
        foreach (var i in items)
        {
            if (!widgets.TryGetValue(i.Id, out var w)) continue; // ignore widgets of other pages
            (w.X, w.Y, w.W, w.H) = (Math.Max(0, i.X), Math.Max(0, i.Y), Math.Max(1, i.W), Math.Max(1, i.H));
        }
        await db.SaveChangesAsync();
        return NoContent();
    }
}
