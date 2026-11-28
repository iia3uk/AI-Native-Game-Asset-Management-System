using System.IO;
using UnityEditor;
using UnityEditor.Rendering.Universal.ShaderGUI;
using UnityEngine;

internal static partial class BundleFixtureMaterials
{
    public static void BuildUrpUnlit()
    {
        const string root = "Assets/UrpUnlit";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        ConfigureUrp(root);
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.universal/Shaders/Unlit.shader");

        var solid = UnlitMaterial(root, shader, "UrpUnlitSolid", "_BaseMap", default, false);
        solid.SetColor("_BaseColor", new Color(.25f, .5f, .75f, 1));

        var clip = UnlitMaterial(root, shader, "UrpUnlitCutout", "_BaseMap", new Color32(100, 140, 200, 160));
        clip.SetColor("_BaseColor", new Color(1, 1, 1, .75f));
        clip.SetFloat("_AlphaClip", 1);
        clip.SetFloat("_Cutoff", .4375f);
        clip.SetFloat("_Cull", 0);
        clip.SetTextureScale("_BaseMap", new Vector2(2, .5f));
        clip.SetTextureOffset("_BaseMap", new Vector2(.125f, .25f));

        var fade = UnlitMaterial(root, shader, "UrpUnlitAlpha", "_BaseMap", new Color32(56, 183, 76, 128));
        fade.SetFloat("_Surface", 1);
        fade.SetColor("_BaseColor", new Color(1, 1, 1, .5f));
        var additive = UnlitMaterial(root, shader, "UrpUnlitAdditive", "_BaseMap", new Color32(30, 120, 200, 200));
        additive.SetFloat("_Surface", 1);
        additive.SetFloat("_Blend", 2);

        foreach (var material in new[] { solid, clip, fade, additive })
        {
            BaseShaderGUI.SetMaterialKeywords(material);
            EditorUtility.SetDirty(material);
        }
        SaveUnlitBundle(root, "urp-unlit.bundle", "UrpUnlitMesh", solid, clip, fade, additive);
    }
}

public static class AssetViewerUrpUnlitFixture
{
    public static void Build() => BundleFixtureMaterials.BuildUrpUnlit();
}
