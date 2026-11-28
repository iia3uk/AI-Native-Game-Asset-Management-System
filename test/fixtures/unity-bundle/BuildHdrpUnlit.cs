using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

internal static partial class BundleFixtureMaterials
{
    public static void BuildHdrpUnlit()
    {
        const string root = "Assets/HdrpUnlit";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        var pipeline = ScriptableObject.CreateInstance<HDRenderPipelineAsset>();
        AssetDatabase.CreateAsset(pipeline, root + "/Pipeline.asset");
        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = pipeline;
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Unlit/Unlit.shader");
        var clip = UnlitMaterial(root, shader, "HdrpUnlitCutout", "_UnlitColorMap", new Color32(63, 133, 201, 160));
        clip.SetColor("_UnlitColor", new Color(1, 1, 1, .75f));
        clip.SetFloat("_AlphaRemapMin", .125f);
        clip.SetFloat("_AlphaRemapMax", .875f);
        clip.SetFloat("_AlphaCutoffEnable", 1);
        clip.SetFloat("_AlphaCutoff", .375f);
        clip.SetFloat("_DoubleSidedEnable", 1);
        clip.SetTextureScale("_UnlitColorMap", new Vector2(.5f, 2));
        clip.SetTextureOffset("_UnlitColorMap", new Vector2(.25f, .125f));

        var fade = UnlitMaterial(root, shader, "HdrpUnlitAlpha", "_UnlitColorMap", new Color32(180, 95, 110, 128));
        fade.SetFloat("_SurfaceType", 1);
        fade.SetColor("_UnlitColor", new Color(1, 1, 1, .5f));

        var glow = UnlitMaterial(root, shader, "HdrpUnlitGlow", "_UnlitColorMap", new Color32(60, 100, 180, 255));
        glow.SetTexture("_EmissiveColorMap", Map(root, "HdrpUnlitEmissive", new Color32(45, 90, 155, 255), false));
        glow.SetColor("_EmissiveColor", new Color(2, .75f, .25f, 1));
        foreach (var material in new[] { clip, fade, glow })
        {
            if (!HDMaterial.ValidateMaterial(material)) throw new InvalidOperationException("HDRP Unlit material validation failed.");
            EditorUtility.SetDirty(material);
        }
        SaveUnlitBundle(root, "hdrp-unlit.bundle", "HdrpUnlitMesh", clip, fade, glow);
    }
}

public static class AssetViewerHdrpUnlitFixture
{
    public static void Build() => BundleFixtureMaterials.BuildHdrpUnlit();
}
