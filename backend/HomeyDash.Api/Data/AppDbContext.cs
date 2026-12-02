using HomeyDash.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace HomeyDash.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Dashboard> Dashboards => Set<Dashboard>();
    public DbSet<Page> Pages => Set<Page>();
    public DbSet<Widget> Widgets => Set<Widget>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Dashboard>(e =>
        {
            e.HasIndex(x => x.Slug).IsUnique();
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Slug).HasMaxLength(100);
            e.HasMany(x => x.Pages).WithOne(x => x.Dashboard!).HasForeignKey(x => x.DashboardId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Page>(e =>
        {
            e.HasIndex(x => new { x.DashboardId, x.Slug }).IsUnique();
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Slug).HasMaxLength(100);
            e.HasMany(x => x.Widgets).WithOne(x => x.Page!).HasForeignKey(x => x.PageId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Widget>(e =>
        {
            e.Property(x => x.Type).HasMaxLength(40);
            e.Property(x => x.Title).HasMaxLength(100);
        });
    }
}
