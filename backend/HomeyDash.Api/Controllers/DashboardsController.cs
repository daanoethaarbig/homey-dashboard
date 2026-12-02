using HomeyDash.Api.Data;
using HomeyDash.Api.Dtos;
using HomeyDash.Api.Models;
using HomeyDash.Api.Security;
using HomeyDash.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HomeyDash.Api.Controllers;

[ApiController, Route("api/dashboards")]
public class DashboardsController(AppDbContext db) : ControllerBase
{
    /// <summary>All dashboards with their page list (no widgets). The frontend resolves slugs from this.</summary>
    [HttpGet]
    public async Task<List<DashboardDto>> GetAll() =>
        (await db.Dashboards.AsNoTracking().Include(d => d.Pages).OrderBy(d => d.SortOrder).ThenBy(d => d.Id).ToListAsync())
        .Select(d => d.ToDto()).ToList();

    [HttpGet("{id:int}")]
    public async Task<ActionResult<DashboardDto>> Get(int id)
    {
        var d = await db.Dashboards.AsNoTracking().Include(x => x.Pages).FirstOrDefaultAsync(x => x.Id == id);
        return d is null ? NotFound() : d.ToDto();
    }

    /// <summary>Creates a dashboard together with a first page called "Home".</summary>
    [HttpPost, RequireEditorPin]
    public async Task<ActionResult<DashboardDto>> Create(CreateDashboardRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest("Name is required");
        var slugs = await db.Dashboards.Select(d => d.Slug).ToListAsync();
        var order = await db.Dashboards.MaxAsync(d => (int?)d.SortOrder) ?? -1;
        var d = new Dashboard
        {
            Name = req.Name.Trim(), Slug = Slugs.Unique(req.Name, slugs), SortOrder = order + 1,
            Pages = [new Page { Name = "Home", Slug = "home" }]
        };
        db.Dashboards.Add(d);
        await db.SaveChangesAsync();
        return CreatedAtAction(nameof(Get), new { id = d.Id }, d.ToDto());
    }

    [HttpPut("{id:int}"), RequireEditorPin]
    public async Task<ActionResult<DashboardDto>> Update(int id, UpdateDashboardRequest req)
    {
        var d = await db.Dashboards.Include(x => x.Pages).FirstOrDefaultAsync(x => x.Id == id);
        if (d is null) return NotFound();
        if (string.IsNullOrWhiteSpace(req.Name)) return BadRequest("Name is required");
        if (d.Name != req.Name.Trim())
        {
            d.Name = req.Name.Trim();
            // NavTiles link by slug, so keep the slug stable unless the name really changed.
            d.Slug = Slugs.Unique(d.Name, await db.Dashboards.Where(x => x.Id != id).Select(x => x.Slug).ToListAsync());
        }
        d.SortOrder = req.SortOrder;
        await db.SaveChangesAsync();
        return d.ToDto();
    }

    [HttpDelete("{id:int}"), RequireEditorPin]
    public async Task<IActionResult> Delete(int id)
    {
        var n = await db.Dashboards.Where(d => d.Id == id).ExecuteDeleteAsync();
        return n == 0 ? NotFound() : NoContent();
    }
}
