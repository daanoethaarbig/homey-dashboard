using HomeyDash.Api.Controllers;

namespace HomeyDash.Api.Tests;

public class MicrosoftControllerTests
{
    [Theory]
    [InlineData("https://dash.example.nl/api/microsoft/callback", true)]
    [InlineData("http://localhost:5080/api/microsoft/callback", true)]
    [InlineData("http://127.0.0.1:5080/api/microsoft/callback", true)]
    [InlineData("http://192.168.1.20:5080/api/microsoft/callback", false)]
    [InlineData("not a uri", false)]
    public void Redirect_allowed(string uri, bool ok) => Assert.Equal(ok, MicrosoftController.RedirectAllowed(uri));
}
