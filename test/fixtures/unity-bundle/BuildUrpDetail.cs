using System;
using System.IO;
using UnityEditor;
using UnityEditor.Rendering.Universal.ShaderGUI;
using UnityEngine;

internal static partial class BundleFixtureMaterials
{
    public static void BuildUrpDetail()
    {
        const string root = "Assets/UrpDetail";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        ConfigureUrp(root);
        PlayerSettings.colorSpace = ColorSpace.Linear;
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader");
        if (!shader) throw new InvalidOperationException("URP Lit is required.");

        var scaled = MakeDetail("UrpDetailScaled");
        scaled.SetFloat("_AlphaClip", 1);
        scaled.SetFloat("_Cutoff", .4375f);
        scaled.SetColor("_BaseColor", new Color(1, 1, 1, .75f));
        scaled.SetFloat("_DetailAlbedoMapScale", .5f);
        scaled.SetFloat("_DetailNormalMapScale", .75f);
        scaled.SetTexture("_DetailAlbedoMap", Map(root, "UrpDetailColor", new Color32(192, 64, 128, 16), true));
        scaled.SetTexture("_DetailMask", Map(root, "UrpDetailCoverage", new Color32(23, 255, 16, 128), true));
        var detailNormal = Map(root, "UrpDetailNormal", new Color32(255, 92, 0, 183), true, true);
        scaled.SetTexture("_DetailNormalMap", detailNormal);
        scaled.SetTexture("_BumpMap", Map(root, "UrpPrimaryNormal", new Color32(255, 175, 0, 150), true, true));

        var tiled = MakeDetail("UrpDetailTiled");
        var tiledBase = (Texture2D)tiled.GetTexture("_BaseMap");
        tiledBase.wrapMode = TextureWrapMode.Repeat;
        EditorUtility.SetDirty(tiledBase);
        var striped = Map(root, "UrpDetailStripes", new Color32(64, 128, 128, 255), true);
        var pixels = striped.GetPixels32();
        for (var index = 0; index < pixels.Length; index++)
            if (index % 4 >= 2) pixels[index] = new Color32(192, 128, 128, 255);
        striped.SetPixels32(pixels);
        striped.Apply();
        striped.wrapMode = TextureWrapMode.Repeat;
        EditorUtility.SetDirty(striped);
        tiled.SetTexture("_DetailAlbedoMap", striped);
        tiled.SetTextureScale("_DetailAlbedoMap", new Vector2(2, 1));
        tiled.SetTextureOffset("_DetailAlbedoMap", new Vector2(.25f, 0));

        var nonPeriodic = new Material(tiled) { name = "UrpDetailNonPeriodic" };
        nonPeriodic.SetTextureScale("_DetailAlbedoMap", new Vector2(1.5f, 1));
        AssetDatabase.CreateAsset(nonPeriodic, root + "/UrpDetailNonPeriodic.mat");

        var normalOnly = new Material(shader) { name = "UrpDetailNormalOnly" };
        normalOnly.SetTexture("_DetailNormalMap", detailNormal);
        normalOnly.SetTextureScale("_DetailAlbedoMap", new Vector2(2, .5f));
        normalOnly.SetTextureOffset("_DetailAlbedoMap", new Vector2(.125f, .25f));
        AssetDatabase.CreateAsset(normalOnly, root + "/UrpDetailNormalOnly.mat");

        var linear = MakeDetail("UrpDetailLinear");
        var linearBase = (Texture2D)linear.GetTexture("_BaseMap");
        var linearDetail = Map(root, "UrpDetailColorLinear", new Color32(180, 172, 84, 255), false);
        foreach (var texture in new[] { linearBase, linearDetail })
        {
            texture.filterMode = FilterMode.Bilinear;
            EditorUtility.SetDirty(texture);
        }
        linear.SetTexture("_DetailAlbedoMap", linearDetail);

        var materials = new[] { scaled, tiled, nonPeriodic, normalOnly, linear };
        var inspectorType = typeof(LitGUI).Assembly.GetType("UnityEditor.Rendering.Universal.ShaderGUI.LitShader", true);
        var inspector = (ShaderGUI)Activator.CreateInstance(inspectorType, true);
        foreach (var material in materials)
        {
            inspector.ValidateMaterial(material);
            EditorUtility.SetDirty(material);
        }
        var mesh = new Mesh { name = "UrpDetailMesh" };
        var vertices = new Vector3[3 * materials.Length];
        var uv = new Vector2[vertices.Length];
        for (var index = 0; index < materials.Length; index++)
        {
            vertices[3 * index] = new Vector3(index, 0, 0);
            vertices[3 * index + 1] = new Vector3(index, 1, 0);
            vertices[3 * index + 2] = new Vector3(index + 1, 0, 0);
            uv[3 * index] = Vector2.zero;
            uv[3 * index + 1] = Vector2.up;
            uv[3 * index + 2] = Vector2.right;
        }
        mesh.vertices = vertices;
        mesh.uv = uv;
        mesh.subMeshCount = materials.Length;
        for (var index = 0; index < materials.Length; index++)
            mesh.SetTriangles(new[] { 3 * index, 3 * index + 1, 3 * index + 2 }, index);
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, root + "/UrpDetailMesh.asset");
        var prefab = SavePrefab(root, "UrpDetailBody", mesh, materials);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "urp-detail.bundle", assetNames = new[] { prefab } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode, BuildTarget.StandaloneWindows64) == null)
            throw new InvalidOperationException("Unity failed to build the URP detail fixture.");

        Material MakeDetail(string name)
        {
            var material = new Material(shader) { name = name };
            material.SetTexture("_BaseMap", Map(root, name + "Base", new Color32(100, 150, 210, 160), false));
            AssetDatabase.CreateAsset(material, root + "/" + name + ".mat");
            return material;
        }
    }
}

public static class AssetViewerUrpDetailFixture
{
    public static void Build() => BundleFixtureMaterials.BuildUrpDetail();
}
