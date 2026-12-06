using HomeyDash.Api.Info;

namespace HomeyDash.Api.Tests;

public class EnergyPriceServiceTests
{
    [Fact]
    public void Parse_hourly_prices()
    {
        var hours = EnergyPriceService.Parse("""
            {"Prices":[{"readingDate":"2026-12-04T23:00:00Z","price":0.3},{"readingDate":"2026-12-05T00:00:00Z","price":-0.01}]}
            """);
        Assert.Equal(2, hours.Count);
        Assert.Equal(new PriceHour(DateTimeOffset.Parse("2026-12-04T23:00:00Z"), 0.3), hours[0]);
        Assert.Equal(-0.01, hours[1].Price);
    }

    [Fact]
    public void Parse_averages_quarter_hours_into_one_hour()
    {
        var hours = EnergyPriceService.Parse("""
            {"Prices":[
              {"readingDate":"2026-12-05T10:00:00Z","price":0.10},{"readingDate":"2026-12-05T10:15:00Z","price":0.20},
              {"readingDate":"2026-12-05T10:30:00Z","price":0.30},{"readingDate":"2026-12-05T10:45:00Z","price":0.40}]}
            """);
        var h = Assert.Single(hours);
        Assert.Equal(DateTimeOffset.Parse("2026-12-05T10:00:00Z"), h.Start);
        Assert.Equal(0.25, h.Price, 6);
    }

    [Fact]
    public void Parse_empty_prices() => Assert.Empty(EnergyPriceService.Parse("""{"Prices":[]}"""));
}
