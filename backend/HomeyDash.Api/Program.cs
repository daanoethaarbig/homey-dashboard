using System.Net.Http.Headers;
using HomeyDash.Api.Cameras;
using HomeyDash.Api.Controllers;
using HomeyDash.Api.Info;
using HomeyDash.Api.Settings;
using HomeyDash.Api.Data;
using HomeyDash.Api.Homey;
using HomeyDash.Api.Models;
using HomeyDash.Api.Security;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);

// ---------- Homey ----------
builder.Services.Configure<HomeyOptions>(builder.Configuration.GetSection("Homey"));
builder.Services.Configure<EditorOptions>(builder.Configuration.GetSection("Editor"));
builder.Services.AddHttpClient<HomeyClient>((sp, c) =>
{
    var o = sp.GetRequiredService<IOptions<HomeyOptions>>().Value;
    if (string.IsNullOrWhiteSpace(o.BaseUrl))
        throw new InvalidOperationException("Homey:BaseUrl is not configured (env var Homey__BaseUrl)");
    c.BaseAddress = new Uri(o.BaseUrl.TrimEnd('/') + "/api/");
    c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", o.ApiKey);
    c.Timeout = TimeSpan.FromSeconds(10);
});
// ---------- Cameras (go2rtc) ----------
builder.Services.Configure<Go2rtcOptions>(builder.Configuration.GetSection("Go2rtc"));
builder.Services.AddHttpClient<Go2rtcClient>((sp, c) =>
{
    var url = sp.GetRequiredService<IOptions<Go2rtcOptions>>().Value.BaseUrl;
    // Placeholder when not configured; CamerasController never calls it then.
    c.BaseAddress = new Uri(string.IsNullOrWhiteSpace(url) ? "http://localhost/" : url.TrimEnd('/') + "/");
    c.Timeout = TimeSpan.FromSeconds(5);
});

builder.Services.AddSingleton<DeviceStateCache>();
builder.Services.AddSingleton<HubConnectionCounter>();
builder.Services.AddSingleton<HomeyPollSignal>();
builder.Services.AddHostedService<HomeyPoller>();
builder.Services.AddSignalR();

// ---------- Data ----------
var connectionString = builder.Configuration.GetConnectionString("Default") ?? "Data Source=data/dash.db";
var dbFile = new Microsoft.Data.Sqlite.SqliteConnectionStringBuilder(connectionString).DataSource;
if (Path.GetDirectoryName(Path.GetFullPath(dbFile)) is { } dir) Directory.CreateDirectory(dir);
builder.Services.AddDbContext<AppDbContext>(o => o.UseSqlite(connectionString));

// ---------- Display settings, weather, calendar, photos ----------
var dataDir = Path.GetDirectoryName(Path.GetFullPath(dbFile)) ?? ".";
builder.Services.AddSingleton(new SettingsStore(dataDir));
builder.Services.AddHttpClient<WeatherService>(c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddHttpClient<CalendarService>(c =>
{
    c.Timeout = TimeSpan.FromSeconds(20);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("HomeyDash/1.0");
});
builder.Services.AddSingleton<WeatherService>(sp => ActivatorUtilities.CreateInstance<WeatherService>(sp,
    sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(WeatherService))));
builder.Services.AddSingleton<CalendarService>(sp => ActivatorUtilities.CreateInstance<CalendarService>(sp,
    sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(CalendarService))));
builder.Services.Configure<PhotoOptions>(builder.Configuration.GetSection("Photos"));

// ---------- Web ----------
builder.Services.AddControllers();
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<HomeyExceptionHandler>();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
    if (!await db.Dashboards.AnyAsync())
    {
        db.Dashboards.Add(new Dashboard { Name = "Home", Slug = "home", Pages = [new Page { Name = "Home", Slug = "home" }] });
        await db.SaveChangesAsync();
    }
}

app.UseExceptionHandler();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapOpenApi();                                        // /openapi/v1.json
app.UseSwaggerUI(o => o.SwaggerEndpoint("/openapi/v1.json", "HomeyDash")); // /swagger
app.MapControllers();
app.MapHub<HomeyHub>("/hubs/homey");
app.MapGet("/healthz", (DeviceStateCache c) => Results.Ok(new { homeyOnline = c.HomeyOnline, c.LastPoll }));
app.MapFallbackToFile("index.html");                     // React routes like /d/home/home

app.Run();

/// <summary>Homey errors become 502 Bad Gateway with the reason, instead of a generic 500.</summary>
internal class HomeyExceptionHandler(IProblemDetailsService problems) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        if (ex is not HomeyException hex) return false;
        ctx.Response.StatusCode = StatusCodes.Status502BadGateway;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = ctx,
            ProblemDetails = { Title = "Homey request failed", Detail = hex.Message, Status = 502 }
        });
    }
}
