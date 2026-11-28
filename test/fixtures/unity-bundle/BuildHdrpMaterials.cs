using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

internal static partial class BundleFixtureMaterials
{
    public static void BuildHdrp()
    {
        const string root = "Assets/HdrpFixture";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        var pipeline = ScriptableObject.CreateInstance<HDRenderPipelineAsset>();
        AssetDatabase.CreateAsset(pipeline, root + "/Pipeline.asset");
        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = pipeline;
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Lit/Lit.shader");
        if (!shader) throw new InvalidOperationException("The installed HDRP Lit shader is required.");

        var clip = MakeHdrp("HdrpCutout", new Color32(60, 120, 180, 160));
        var mask = Map(root, "HdrpMask", new Color32(64, 96, 170, 192), true);
        clip.SetTexture("_MaskMap", mask);
        clip.SetFloat("_MetallicRemapMin", .25f);
        clip.SetFloat("_MetallicRemapMax", .75f);
        clip.SetFloat("_AORemapMin", .125f);
        clip.SetFloat("_AORemapMax", .625f);
        clip.SetFloat("_SmoothnessRemapMin", .125f);
        clip.SetFloat("_SmoothnessRemapMax", .875f);
        clip.SetFloat("_AlphaRemapMin", .125f);
        clip.SetFloat("_AlphaRemapMax", .875f);
        clip.SetInt("_AlphaCutoffEnable", 1);
        clip.SetFloat("_AlphaCutoff", .375f);
        clip.SetInt("_DoubleSidedEnable", 1);
        clip.SetInt("_DoubleSidedNormalMode", 0);
        clip.SetColor("_BaseColor", new Color(1, 1, 1, .75f));
        clip.SetTextureScale("_BaseColorMap", new Vector2(2, .5f));
        clip.SetTextureOffset("_BaseColorMap", new Vector2(.125f, .25f));
        clip.SetTexture("_NormalMap", Map(root, "HdrpNormal", new Color32(255, 165, 0, 155), true, true));
        clip.SetFloat("_NormalScale", 1.25f);
        clip.SetColor("_EmissiveColor", new Color(2, .5f, .25f, 1));
        clip.SetTexture("_EmissiveColorMap", Map(root, "HdrpGlow", new Color32(70, 100, 140, 255), false));
        clip.SetFloat("_UVEmissive", 1);
        clip.SetVector("_UVMappingMaskEmissive", new Vector4(0, 1, 0, 0));
        clip.SetTextureScale("_EmissiveColorMap", new Vector2(.5f, 2));
        clip.SetTextureOffset("_EmissiveColorMap", new Vector2(.25f, .125f));

        var spec = MakeHdrp("HdrpSpecular", new Color32(90, 150, 210, 255));
        spec.SetInt("_MaterialID", (int)MaterialId.LitSpecular);
        spec.SetFloat("_UVBase", 1);
        spec.SetVector("_UVMappingMask", new Vector4(0, 1, 0, 0));
        spec.SetColor("_SpecularColor", new Color(.5f, .25f, 1, 1));
        spec.SetTexture("_SpecularColorMap", Map(root, "HdrpSpecularTint", new Color32(170, 130, 90, 255), false));
        spec.SetTexture("_MaskMap", mask);

        var fade = MakeHdrp("HdrpAlpha", new Color32(80, 64, 220, 128));
        fade.SetFloat("_SurfaceType", 1);
        fade.SetFloat("_BlendMode", 0);
        fade.SetInt("_EnableBlendModePreserveSpecularLighting", 0);
        fade.SetColor("_BaseColor", new Color(1, 1, 1, .5f));
        fade.SetFloat("_Metallic", .25f);
        fade.SetFloat("_Smoothness", .625f);

        var planar = MakeHdrp("HdrpPlanar", new Color32(55, 200, 60, 255));
        planar.SetFloat("_UVBase", 4);
        planar.SetVector("_UVMappingMask", Vector4.zero);
        var materials = new[] { clip, spec, fade, planar };
        foreach (var material in materials)
        {
            if (!HDMaterial.ValidateMaterial(material))
                throw new InvalidOperationException("HDRP material validation failed.");
            EditorUtility.SetDirty(material);
        }

        var mesh = new Mesh { name = "HdrpLitMesh", subMeshCount = materials.Length };
        var vertices = new Vector3[3 * materials.Length];
        var uv = new Vector2[vertices.Length];
        var secondaryUv = new Vector2[vertices.Length];
        for (var index = 0; index < materials.Length; index++)
        {
            vertices[3 * index] = new Vector3(index, 0, 0);
            vertices[3 * index + 1] = new Vector3(index, 1, 0);
            vertices[3 * index + 2] = new Vector3(index + 1, 0, 0);
            uv[3 * index] = Vector2.zero;
            uv[3 * index + 1] = Vector2.up;
            uv[3 * index + 2] = Vector2.right;
            secondaryUv[3 * index] = new Vector2(.125f, .25f);
            secondaryUv[3 * index + 1] = new Vector2(.25f, .75f);
            secondaryUv[3 * index + 2] = new Vector2(.75f, .5f);
        }
        mesh.vertices = vertices;
        mesh.uv = uv;
        mesh.uv2 = secondaryUv;
        for (var index = 0; index < materials.Length; index++)
            mesh.SetTriangles(new[] { 3 * index, 3 * index + 1, 3 * index + 2 }, index);
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, root + "/HdrpLitMesh.asset");
        var prefab = SavePrefab(root, "HdrpLitBody", mesh, materials);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "hdrp-lit.bundle", assetNames = new[] { prefab } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new InvalidOperationException("Unity failed to build the HDRP Lit fixture.");

        Material MakeHdrp(string name, Color32 color)
        {
            var material = new Material(shader) { name = name };
            material.SetTexture("_BaseColorMap", Map(root, name + "Color", color, false));
            AssetDatabase.CreateAsset(material, root + "/" + name + ".mat");
            return material;
        }
    }
}

public static class AssetViewerHdrpFixture
{
    public static void Build() => BundleFixtureMaterials.BuildHdrp();
}
