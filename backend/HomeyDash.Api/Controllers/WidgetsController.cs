using HomeyDash.Api.Data;
using HomeyDash.Api.Dtos;
using HomeyDash.Api.Models;
using HomeyDash.Api.Security;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HomeyDash.Api.Controllers;

[ApiController, Route("api/widgets"), RequireEditorPin]
public class WidgetsController(AppDbContext db) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<WidgetDto>> Create(CreateWidgetRequest req)
    {
        if (!WidgetTypes.All.Contains(req.Type)) return BadRequest($"Unknown widget type '{req.Type}'");
        if (!await db.Pages.AnyAsync(p => p.Id == req.PageId)) return BadRequest("Unknown page");
        var w = new Widget
        {
            PageId = req.PageId, Type = req.Type, X = Math.Max(0, req.X), Y = Math.Max(0, req.Y),
            W = Math.Max(1, req.W), H = Math.Max(1, req.H), Title = req.Title?.Trim() ?? "",
            ConfigJson = req.Config?.GetRawText() ?? "{}"
        };
        db.Widgets.Add(w);
        await db.SaveChangesAsync();
        return Ok(w.ToDto());
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<WidgetDto>> Update(int id, UpdateWidgetRequest req)
    {
        var w = await db.Widgets.FindAsync(id);
        if (w is null) return NotFound();
        if (req.Config.ValueKind != System.Text.Json.JsonValueKind.Object) return BadRequest("Config must be an object");
        w.Title = req.Title?.Trim() ?? "";
        w.ConfigJson = req.Config.GetRawText();
        await db.SaveChangesAsync();
        return w.ToDto();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var n = await db.Widgets.Where(w => w.Id == id).ExecuteDeleteAsync();
        return n == 0 ? NotFound() : NoContent();
    }
}
