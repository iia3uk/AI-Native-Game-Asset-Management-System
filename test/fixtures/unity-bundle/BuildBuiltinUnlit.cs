using System.IO;
using UnityEditor;
using UnityEngine;

internal static partial class BundleFixtureMaterials
{
    public static void BuildBuiltinUnlit()
    {
        const string root = "Assets/BuiltinUnlit";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        var solid = UnlitMaterial(root, Shader.Find("Unlit/Color"), "BuiltinUnlitSolid", "_MainTex", default, false);
        solid.SetColor("_Color", new Color(.25f, .5f, .75f, 1));
        var texture = UnlitMaterial(root, Shader.Find("Unlit/Texture"), "BuiltinUnlitTexture", "_MainTex", new Color32(69, 119, 220, 112));
        var clip = UnlitMaterial(root, Shader.Find("Unlit/Transparent Cutout"), "BuiltinUnlitCutout", "_MainTex", new Color32(80, 160, 210, 128));
        clip.SetFloat("_Cutoff", .375f);
        var fade = UnlitMaterial(root, Shader.Find("Unlit/Transparent"), "BuiltinUnlitAlpha", "_MainTex", new Color32(33, 44, 55, 96));
        fade.SetTextureScale("_MainTex", new Vector2(.5f, 2));
        fade.SetTextureOffset("_MainTex", new Vector2(.25f, .125f));
        foreach (var material in new[] { solid, texture, clip, fade }) EditorUtility.SetDirty(material);
        SaveUnlitBundle(root, "builtin-unlit.bundle", "BuiltinUnlitMesh", solid, texture, clip, fade);
    }
}

public static class AssetViewerBuiltinUnlitFixture
{
    public static void Build() => BundleFixtureMaterials.BuildBuiltinUnlit();
}
