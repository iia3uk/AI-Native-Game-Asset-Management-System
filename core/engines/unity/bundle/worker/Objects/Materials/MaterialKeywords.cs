using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Materials;

internal static class MaterialKeywords
{
    public static string[]? Read(AssetTypeValueField material)
    {
        var current = material["m_ValidKeywords.Array"];
        if (!current.IsDummy) return ReadArray(current);
        var legacy = material["m_ShaderKeywords"];
        if (legacy.IsDummy) return null;
        var keywords = legacy.AsString;
        if (keywords.Length > 4096) throw new BundleException("unity-bundle-material-layout");
        return Select(keywords.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    public static string[]? ReadArray(AssetTypeValueField value)
    {
        if (value.IsDummy) return null;
        if (value.Children.Count > 256) throw new BundleException("unity-bundle-material-layout");
        return Select(value.Children.Select(keyword => keyword.AsString));
    }

    private static string[] Select(IEnumerable<string> keywords)
    {
        var values = keywords.Distinct().Order(StringComparer.Ordinal).ToArray();
        if (values.Length > 256 || values.Any(keyword => keyword.Length is < 1 or > 80 ||
            keyword.Any(character => char.IsControl(character) || char.IsWhiteSpace(character))))
            throw new BundleException("unity-bundle-material-layout");
        return values;
    }
}
