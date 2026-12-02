namespace HomeyDash.Api.Homey;

public class HomeyOptions
{
    /// <summary>Base URL of the Homey (Pro or Self-Hosted Server), without /api. E.g. http://192.168.1.50 or
    /// http://192.168.1.50:4859. Check the port in your own install; it is not hard-coded here on purpose.</summary>
    public string BaseUrl { get; set; } = "";

    /// <summary>API key from Homey → Settings → API Keys. Give it device control, flow start and mood scopes.</summary>
    public string ApiKey { get; set; } = "";

    /// <summary>Poll interval while at least one browser is connected.</summary>
    public double PollIntervalSeconds { get; set; } = 2;

    /// <summary>Poll interval when nobody is watching (keeps the cache warm without wasting CPU).</summary>
    public double IdlePollIntervalSeconds { get; set; } = 30;
}
