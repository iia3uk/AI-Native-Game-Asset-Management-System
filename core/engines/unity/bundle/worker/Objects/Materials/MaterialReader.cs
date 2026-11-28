using AssetsTools.NET;
using System.Text.Json.Serialization;

namespace AssetViewer.UnityBundle.Objects.Materials;

internal sealed record TextureBinding(string Property, ObjectReference Texture, float[] Scale, float[] Offset);
internal sealed record TextureTransform(float[] Scale, float[] Offset);
internal sealed record MaterialSource(ObjectReference? Shader, string? Profile, TextureBinding[] Textures,
    Dictionary<string, float> Numbers, float[]? Color,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? Keywords,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] float[]? EmissionColor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TextureTransform? MainTransform,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ShaderName,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] float[]? SpecularColor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string[]? InactiveKeywords,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] float[]? BaseColor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TextureTransform? BaseTransform,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] TextureTransform? DetailTransform,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Dictionary<string, float[]>? Vectors);

internal sealed class MaterialReader(Func<AssetTypeValueField, ObjectReference?> readReference,
    Func<ObjectReference, string?> shaderName)
{
    public MaterialSource Read(AssetTypeValueField field, ref int budget)
    {
        var saved = field["m_SavedProperties"];
        var maps = saved["m_TexEnvs.Array"];
        if (maps.IsDummy || maps.Children.Count > 64)
            throw new BundleException("unity-bundle-material-layout");
        var textures = new Dictionary<string, TextureBinding>();
        var transforms = new Dictionary<string, TextureTransform>();
        foreach (var pair in maps.Children)
        {
            var slot = pair["second"];
            var reference = readReference(slot["m_Texture"]);
            var property = pair["first"].AsString;
            var sharedTransform = property is "_MainTex" or "_BaseMap" or "_BaseColorMap" or "_UnlitColorMap" or
                "_DetailAlbedoMap" or "_DetailMap";
            if (reference == null && !sharedTransform) continue;
            var scale = Vector(slot["m_Scale"], "x", "y");
            var offset = Vector(slot["m_Offset"], "x", "y");
            if (sharedTransform && !transforms.TryAdd(property, new TextureTransform(scale, offset)))
                throw new BundleException("unity-bundle-material-layout");
            if (reference == null) continue;
            if (property.Length is < 1 or > 80 || property.Any(char.IsControl) ||
                !textures.TryAdd(property, new TextureBinding(property, reference, scale, offset)))
                throw new BundleException("unity-bundle-material-layout");
        }
        var numbers = new Dictionary<string, float>();
        foreach (var array in new[] { "m_Floats.Array", "m_Ints.Array" })
        {
            var properties = saved[array];
            if (properties.Children.Count > 1024) throw new BundleException("unity-bundle-material-layout");
            foreach (var pair in properties.Children)
            {
                var name = pair["first"].AsString;
                if (name is not ("_Mode" or "_Cutoff" or "_Metallic" or "_Glossiness" or "_GlossMapScale" or
                    "_OcclusionStrength" or "_BumpScale" or "_SmoothnessTextureChannel" or "_SrcBlend" or "_DstBlend" or "_ZWrite" or
                    "_WorkflowMode" or "_Smoothness" or "_Surface" or "_Blend" or "_AlphaClip" or "_Cull" or "_SrcBlendAlpha" or "_DstBlendAlpha" or
                    "_BlendModePreserveSpecular" or "_AlphaToMask" or "_DetailAlbedoMapScale" or "_DetailNormalMapScale" or
                    "_SpecularHighlights" or "_SmoothnessSource" or "_UVSec") && !HdrpMaterialProperties.IsNumber(name)) continue;
                var value = array == "m_Ints.Array" ? pair["second"].AsInt : pair["second"].AsFloat;
                if (!float.IsFinite(value) || !numbers.TryAdd(name, value))
                    throw new BundleException("unity-bundle-material-layout");
            }
        }
        float[]? color = null;
        float[]? emission = null;
        float[]? specular = null;
        float[]? baseColor = null;
        var hdrp = new Dictionary<string, float[]>();
        var colors = saved["m_Colors.Array"];
        if (colors.Children.Count > 1024) throw new BundleException("unity-bundle-material-layout");
        foreach (var pair in colors.Children)
        {
            var property = pair["first"].AsString;
            if (HdrpMaterialProperties.IsVector(property))
            {
                if (!hdrp.TryAdd(property, Vector(pair["second"], "r", "g", "b", "a")))
                    throw new BundleException("unity-bundle-material-layout");
                continue;
            }
            switch (property)
            {
                case "_Color" when color == null:
                    color = Vector(pair["second"], "r", "g", "b", "a");
                    break;
                case "_EmissionColor" when emission == null:
                    emission = Vector(pair["second"], "r", "g", "b", "a");
                    break;
                case "_SpecColor" when specular == null:
                    specular = Vector(pair["second"], "r", "g", "b", "a");
                    break;
                case "_BaseColor" when baseColor == null:
                    baseColor = Vector(pair["second"], "r", "g", "b", "a");
                    break;
                case "_Color" or "_EmissionColor" or "_SpecColor" or "_BaseColor":
                    throw new BundleException("unity-bundle-material-layout");
            }
        }
        var keywords = MaterialKeywords.Read(field);
        var inactive = MaterialKeywords.ReadArray(field["m_InvalidKeywords.Array"]);
        var units = textures.Count + hdrp.Count + 1 + (keywords?.Length ?? 0) + (inactive?.Length ?? 0);
        if (units > budget) throw new BundleException("unity-bundle-material-limit");
        budget -= units;
        var shader = readReference(field["m_Shader"]);
        var nameOfShader = shader != null ? shaderName(shader) : null;
        var profile = nameOfShader switch
        {
            "Standard" => "standard",
            "Standard (Specular setup)" => "standard-specular",
            "Universal Render Pipeline/Lit" => "urp-lit",
            "Universal Render Pipeline/Simple Lit" => "urp-simple-lit",
            "Universal Render Pipeline/Unlit" => "urp-unlit",
            "HDRP/Lit" => "hdrp-lit",
            "HDRP/Unlit" => "hdrp-unlit",
            "Unlit/Color" or "Unlit/Texture" or "Unlit/Transparent" or "Unlit/Transparent Cutout" => "builtin-unlit",
            _ => null,
        };
        var baseProperty = profile switch
        {
            "hdrp-lit" => "_BaseColorMap",
            "hdrp-unlit" => "_UnlitColorMap",
            _ => "_BaseMap",
        };
        return new MaterialSource(shader, profile, textures.Values.ToArray(), numbers, color, keywords,
            profile is "hdrp-lit" or "hdrp-unlit" ? hdrp.GetValueOrDefault("_EmissiveColor") : emission,
            transforms.GetValueOrDefault("_MainTex"), nameOfShader,
            profile == "hdrp-lit" ? hdrp.GetValueOrDefault("_SpecularColor") : specular, inactive,
            profile == "hdrp-unlit" ? hdrp.GetValueOrDefault("_UnlitColor") : baseColor,
            transforms.GetValueOrDefault(baseProperty),
            transforms.GetValueOrDefault(profile == "hdrp-lit" ? "_DetailMap" : "_DetailAlbedoMap"),
            hdrp.Count == 0 ? null : hdrp);
    }

    private static float[] Vector(AssetTypeValueField field, params string[] axes) => axes.Select(axis =>
    {
        var component = field[axis];
        if (component.IsDummy || !float.IsFinite(component.AsFloat))
            throw new BundleException("unity-bundle-material-layout");
        return component.AsFloat;
    }).ToArray();
}
