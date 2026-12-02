using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace HomeyDash.Api.Services;

public static partial class Slugs
{
    public static string From(string name)
    {
        var normalized = name.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder();
        foreach (var c in normalized)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        var slug = NonAlnum().Replace(sb.ToString().ToLowerInvariant(), "-").Trim('-');
        return slug.Length == 0 ? "item" : slug[..Math.Min(slug.Length, 80)];
    }

    /// <summary>Returns a slug for <paramref name="name"/> that is not in <paramref name="taken"/>.</summary>
    public static string Unique(string name, IEnumerable<string> taken)
    {
        var set = taken.ToHashSet(StringComparer.OrdinalIgnoreCase);
        var baseSlug = From(name);
        var slug = baseSlug;
        for (var i = 2; set.Contains(slug); i++) slug = $"{baseSlug}-{i}";
        return slug;
    }

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NonAlnum();
}
