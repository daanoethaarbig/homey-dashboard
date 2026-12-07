using HomeyDash.Api.Info;

namespace HomeyDash.Api.Tests;

public class RainServiceTests
{
    [Fact]
    public void Parse_converts_values_to_mm_per_hour()
    {
        var points = RainService.Parse("000|14:05\n077|14:10\n");
        Assert.Equal(2, points.Count);
        Assert.Equal(new RainPoint("14:05", 0), points[0]);
        Assert.Equal("14:10", points[1].Time);
        Assert.Equal(Math.Pow(10, (77 - 109) / 32.0), points[1].MmPerHour, 6); // 0.1
    }

    [Fact]
    public void Parse_skips_malformed_lines_and_handles_crlf()
    {
        var points = RainService.Parse("garbage\r\n100|15:00\r\n|\r\nabc|15:10\r\n");
        Assert.Single(points);
        Assert.Equal("15:00", points[0].Time);
    }

    [Fact]
    public void Parse_empty_body_gives_no_points() => Assert.Empty(RainService.Parse(""));
}
