using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.HighDefinition;

internal static partial class BundleFixtureMaterials
{
    public static void BuildHdrpDetail()
    {
        const string root = "Assets/HdrpDetail";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        var pipeline = ScriptableObject.CreateInstance<HDRenderPipelineAsset>();
        AssetDatabase.CreateAsset(pipeline, root + "/Pipeline.asset");
        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = pipeline;
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.high-definition/Runtime/Material/Lit/Lit.shader");
        if (!shader) throw new InvalidOperationException("HDRP Lit is required.");

        var detail = Map(root, "HdrpPackedDetail", new Color32(224, 96, 192, 170), true);
        var mask = Map(root, "HdrpDetailMask", new Color32(64, 96, 128, 192), true);
        var baseMap = Map(root, "HdrpDetailBase", new Color32(70, 120, 190, 160), false);
        var linked = MakeDetail("HdrpDetailLinked");
        linked.SetTexture("_BaseColorMap", baseMap);
        linked.SetTexture("_MaskMap", mask);
        linked.SetTexture("_NormalMap", Map(root, "HdrpDetailPrimaryNormal", new Color32(255, 175, 0, 150), true, true));
        linked.SetFloat("_NormalScale", .75f);
        linked.SetFloat("_DetailAlbedoScale", .75f);
        linked.SetFloat("_DetailNormalScale", .5f);
        linked.SetFloat("_DetailSmoothnessScale", .5f);
        linked.SetFloat("_MetallicRemapMin", .25f);
        linked.SetFloat("_MetallicRemapMax", .75f);
        linked.SetFloat("_AORemapMin", .125f);
        linked.SetFloat("_AORemapMax", .625f);
        linked.SetFloat("_SmoothnessRemapMin", .125f);
        linked.SetFloat("_SmoothnessRemapMax", .875f);
        linked.SetFloat("_AlphaRemapMin", .125f);
        linked.SetFloat("_AlphaRemapMax", .875f);
        linked.SetFloat("_AlphaCutoffEnable", 1);
        linked.SetFloat("_AlphaCutoff", .375f);
        linked.SetColor("_BaseColor", new Color(1, 1, 1, .75f));
        linked.SetTextureScale("_BaseColorMap", new Vector2(2, .5f));
        linked.SetTextureOffset("_BaseColorMap", new Vector2(.125f, .25f));

        var separate = new Material(linked) { name = "HdrpDetailSeparateUv" };
        SetSecondaryDetail(separate);
        AssetDatabase.CreateAsset(separate, root + "/HdrpDetailSeparateUv.mat");

        var standalone = MakeDetail("HdrpDetailStandalone");
        SetSecondaryDetail(standalone);
        standalone.SetFloat("_DetailNormalScale", 0);
        standalone.SetColor("_BaseColor", new Color(.375f, .5f, .25f, 1));
        standalone.SetFloat("_Metallic", .25f);
        standalone.SetFloat("_Smoothness", .625f);
        standalone.SetTextureScale("_DetailMap", new Vector2(.5f, 2));
        standalone.SetTextureOffset("_DetailMap", new Vector2(.25f, .125f));

        var materials = new[] { linked, separate, standalone };
        foreach (var material in materials)
        {
            if (!HDMaterial.ValidateMaterial(material)) throw new InvalidOperationException("HDRP detail material validation failed.");
            EditorUtility.SetDirty(material);
        }
        var mesh = new Mesh { name = "HdrpDetailMesh" };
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
        mesh.subMeshCount = materials.Length;
        for (var index = 0; index < materials.Length; index++)
            mesh.SetTriangles(new[] { 3 * index, 3 * index + 1, 3 * index + 2 }, index);
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, root + "/HdrpDetailMesh.asset");
        var prefab = SavePrefab(root, "HdrpDetailBody", mesh, materials);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "hdrp-detail.bundle", assetNames = new[] { prefab } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new InvalidOperationException("Unity failed to build the HDRP detail fixture.");

        Material MakeDetail(string name)
        {
            var material = new Material(shader) { name = name };
            material.SetTexture("_DetailMap", detail);
            AssetDatabase.CreateAsset(material, root + "/" + name + ".mat");
            return material;
        }
    }

    private static void SetSecondaryDetail(Material material)
    {
        material.SetInt("_UVDetail", 1);
        material.SetVector("_UVDetailsMappingMask", new Vector4(0, 1, 0, 0));
        material.SetFloat("_LinkDetailsWithBase", 0);
    }
}

public static class AssetViewerHdrpDetailFixture
{
    public static void Build() => BundleFixtureMaterials.BuildHdrpDetail();
}
