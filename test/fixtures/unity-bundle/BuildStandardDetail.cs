using System;
using System.IO;
using UnityEditor;
using UnityEngine;

internal static partial class BundleFixtureMaterials
{
    public static void BuildStandardDetail()
    {
        const string root = "Assets/StandardDetail";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        PlayerSettings.colorSpace = ColorSpace.Linear;
        var standard = Shader.Find("Standard");
        var specular = Shader.Find("Standard (Specular setup)");
        if (!standard || !specular) throw new InvalidOperationException("Both Built-in Standard shaders are required.");

        var albedo = Map(root, "StandardDetailColor", new Color32(160, 93, 128, 27), false);
        var mask = Map(root, "StandardDetailAlpha", new Color32(255, 17, 8, 128), true);
        var detailNormal = Map(root, "StandardDetailNormal", new Color32(255, 92, 0, 183), true, true);
        var baseNormal = Map(root, "StandardPrimaryNormal", new Color32(255, 175, 0, 150), true, true);

        var layered = SaveMaterial(root, standard, "StandardDetailLayered", new Color32(100, 150, 210, 160));
        Sampling((Texture2D)layered.mainTexture);
        layered.SetTexture("_DetailAlbedoMap", albedo);
        layered.SetTexture("_DetailMask", mask);
        layered.SetTexture("_BumpMap", baseNormal);
        layered.SetTexture("_DetailNormalMap", detailNormal);
        layered.SetFloat("_BumpScale", 1.25f);
        layered.SetFloat("_DetailNormalMapScale", .75f);
        layered.SetFloat("_Mode", 1);
        layered.SetFloat("_Cutoff", .4375f);
        layered.SetColor("_Color", new Color(1, 1, 1, .75f));
        layered.EnableKeyword("_ALPHATEST_ON");
        layered.EnableKeyword("_NORMALMAP");
        layered.EnableKeyword("_DETAIL_MULX2");
        foreach (var slot in new[] { "_MainTex", "_DetailAlbedoMap" })
        {
            layered.SetTextureScale(slot, new Vector2(2, .5f));
            layered.SetTextureOffset(slot, new Vector2(.25f, .125f));
        }
        // The mask follows the main transform, even with separately saved values.
        layered.SetTextureScale("_DetailMask", new Vector2(7, 3));

        var standalone = new Material(specular) { name = "StandardDetailStandalone" };
        standalone.SetTexture("_DetailAlbedoMap", albedo);
        standalone.SetTextureScale("_DetailAlbedoMap", new Vector2(2, .5f));
        standalone.SetTextureOffset("_DetailAlbedoMap", new Vector2(.125f, .25f));
        standalone.SetFloat("_UVSec", 1);
        standalone.SetColor("_Color", new Color(.25f, .25f, .25f, 1));
        standalone.SetColor("_SpecColor", new Color(.2f, .4f, .8f, 1));
        standalone.EnableKeyword("_DETAIL_MULX2");
        AssetDatabase.CreateAsset(standalone, root + "/StandardDetailStandalone.mat");

        var mismatch = new Material(layered) { name = "StandardDetailMismatch" };
        mismatch.SetFloat("_UVSec", 1);
        AssetDatabase.CreateAsset(mismatch, root + "/StandardDetailMismatch.mat");

        var normalOnly = new Material(standard) { name = "StandardDetailNormalOnly" };
        normalOnly.SetTexture("_DetailNormalMap", detailNormal);
        normalOnly.SetTextureScale("_DetailAlbedoMap", new Vector2(3, .5f));
        normalOnly.SetTextureOffset("_DetailAlbedoMap", new Vector2(0, .25f));
        normalOnly.EnableKeyword("_DETAIL_MULX2");
        normalOnly.EnableKeyword("_NORMALMAP");
        AssetDatabase.CreateAsset(normalOnly, root + "/StandardDetailNormalOnly.mat");

        var inactive = new Material(layered) { name = "StandardDetailInactive" };
        inactive.DisableKeyword("_DETAIL_MULX2");
        AssetDatabase.CreateAsset(inactive, root + "/StandardDetailInactive.mat");
        EditorUtility.SetDirty(layered);

        var materials = new[] { layered, standalone, mismatch, normalOnly, inactive };
        var mesh = new Mesh { name = "StandardDetailMesh" };
        var vertices = new Vector3[materials.Length * 3];
        var uv = new Vector2[vertices.Length];
        var uv2 = new Vector2[vertices.Length];
        for (var index = 0; index < materials.Length; index++)
        {
            vertices[3 * index] = new Vector3(index, 0, 0);
            vertices[3 * index + 1] = new Vector3(index, 1, 0);
            vertices[3 * index + 2] = new Vector3(index + 1, 0, 0);
            uv[3 * index + 1] = Vector2.up;
            uv[3 * index + 2] = Vector2.right;
            uv2[3 * index + 1] = Vector2.right;
            uv2[3 * index + 2] = Vector2.up;
        }
        mesh.vertices = vertices;
        mesh.uv = uv;
        mesh.uv2 = uv2;
        mesh.subMeshCount = materials.Length;
        for (var index = 0; index < materials.Length; index++)
            mesh.SetTriangles(new[] { 3 * index, 3 * index + 1, 3 * index + 2 }, index);
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, root + "/StandardDetailMesh.asset");
        var prefab = SavePrefab(root, "StandardDetailBody", mesh, materials);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "standard-detail.bundle", assetNames = new[] { prefab } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode, BuildTarget.StandaloneWindows64) == null)
            throw new InvalidOperationException("Unity failed to build the Standard detail fixture.");
    }
}

public static class AssetViewerStandardDetailFixture
{
    public static void Build() => BundleFixtureMaterials.BuildStandardDetail();
}
