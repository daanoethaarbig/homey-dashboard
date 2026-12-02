using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Options;

namespace HomeyDash.Api.Security;

public class EditorOptions
{
    /// <summary>Optional PIN for changing the layout. Empty = no PIN. Viewing and controlling devices never need it.</summary>
    public string Pin { get; set; } = "";
}

/// <summary>Requires header X-Editor-Pin on the endpoints it decorates, when a PIN is configured.</summary>
public class RequireEditorPinAttribute : TypeFilterAttribute
{
    public RequireEditorPinAttribute() : base(typeof(EditorPinFilter)) { }

    private class EditorPinFilter(IOptions<EditorOptions> options) : IActionFilter
    {
        public void OnActionExecuting(ActionExecutingContext context)
        {
            var pin = options.Value.Pin;
            if (string.IsNullOrEmpty(pin)) return;
            var given = context.HttpContext.Request.Headers["X-Editor-Pin"].ToString();
            if (!System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(
                    System.Text.Encoding.UTF8.GetBytes(given), System.Text.Encoding.UTF8.GetBytes(pin)))
                context.Result = new UnauthorizedObjectResult(new { error = "Editor PIN required" });
        }

        public void OnActionExecuted(ActionExecutedContext context) { }
    }
}
