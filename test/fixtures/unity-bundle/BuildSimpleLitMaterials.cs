using System.IO;
using UnityEditor;
using UnityEditor.Rendering.Universal.ShaderGUI;
using UnityEngine;

internal static partial class BundleFixtureMaterials
{
    public static void BuildSimpleLit()
    {
        const string root = "Assets/SimpleLitFixture";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        ConfigureUrp(root);
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.universal/Shaders/SimpleLit.shader");
        if (!shader) throw new System.InvalidOperationException("The installed URP Simple Lit shader is required.");

        var cutout = MakeMaterial("SimpleCutout", new Color32(42, 126, 210, 144));
        cutout.SetFloat("_AlphaClip", 1);
        cutout.SetFloat("_Cutoff", .375f);
        cutout.SetFloat("_Cull", 0);
        cutout.SetFloat("_Smoothness", .5f);
        cutout.SetColor("_BaseColor", new Color(1, 1, 1, .875f));
        cutout.SetColor("_SpecColor", new Color(.5f, .25f, 1, .75f));
        cutout.SetTexture("_SpecGlossMap", Map(root, "SimpleHighlight", new Color32(70, 130, 190, 160), false));
        cutout.SetTexture("_BumpMap", Map(root, "SimpleNormal", new Color32(255, 165, 0, 155), true, true));
        cutout.SetFloat("_BumpScale", .25f);
        cutout.SetColor("_EmissionColor", new Color(2, .5f, .25f, 1));
        cutout.globalIlluminationFlags = MaterialGlobalIlluminationFlags.BakedEmissive;
        cutout.SetTexture("_EmissionMap", Map(root, "SimpleEmission", new Color32(56, 80, 26, 255), false));
        cutout.SetTextureScale("_BaseMap", new Vector2(2, .5f));
        cutout.SetTextureOffset("_BaseMap", new Vector2(.125f, .25f));

        var sourceAlpha = MakeMaterial("SimpleSourceAlpha", new Color32(112, 34, 210, 192));
        sourceAlpha.SetFloat("_SmoothnessSource", 1);
        sourceAlpha.SetFloat("_Smoothness", .75f);
        sourceAlpha.SetFloat("_AlphaClip", 1);
        sourceAlpha.SetFloat("_Cutoff", .25f);
        sourceAlpha.SetColor("_SpecColor", new Color(.25f, .5f, 1, .25f));

        var fade = MakeMaterial("SimpleFade", new Color32(25, 103, 241, 160));
        fade.SetFloat("_Surface", 1);
        fade.SetFloat("_BlendModePreserveSpecular", 0);
        fade.SetFloat("_SpecularHighlights", 1);
        fade.SetTexture("_SpecGlossMap", cutout.GetTexture("_SpecGlossMap"));
        fade.SetColor("_BaseColor", new Color(1, 1, 1, .5f));
        foreach (var material in new[] { cutout, sourceAlpha, fade })
        {
            BaseShaderGUI.SetMaterialKeywords(material, SimpleLitGUI.SetMaterialKeywords);
            EditorUtility.SetDirty(material);
        }

        var mesh = new Mesh
        {
            name = "SimpleLitMesh",
            vertices = new[] { Vector3.zero, Vector3.up, Vector3.right,
                new Vector3(1, 0, 0), new Vector3(1, 1, 0), new Vector3(2, 0, 0),
                new Vector3(2, 0, 0), new Vector3(2, 1, 0), new Vector3(3, 0, 0) },
            uv = new[] { Vector2.zero, Vector2.up, Vector2.right, Vector2.zero, Vector2.up, Vector2.right,
                Vector2.zero, Vector2.up, Vector2.right },
            subMeshCount = 3,
        };
        for (var index = 0; index < 3; index++)
            mesh.SetTriangles(new[] { 3 * index, 3 * index + 1, 3 * index + 2 }, index);
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, root + "/SimpleLitMesh.asset");
        var prefab = SavePrefab(root, "SimpleLitBody", mesh, cutout, sourceAlpha, fade);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "urp-simple-lit.bundle", assetNames = new[] { prefab } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new System.InvalidOperationException("Unity failed to build the URP Simple Lit fixture.");

        Material MakeMaterial(string name, Color32 color)
        {
            var material = new Material(shader) { name = name };
            material.SetFloat("_SpecularHighlights", 0);
            material.SetTexture("_BaseMap", Map(root, name + "Color", color, false));
            AssetDatabase.CreateAsset(material, root + "/" + name + ".mat");
            return material;
        }
    }
}

public static class AssetViewerSimpleLitFixture
{
    public static void Build() => BundleFixtureMaterials.BuildSimpleLit();
}
