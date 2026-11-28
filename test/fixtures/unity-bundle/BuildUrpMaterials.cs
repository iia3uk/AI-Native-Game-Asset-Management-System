using System.IO;
using UnityEditor;
using UnityEditor.Rendering.Universal.ShaderGUI;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

internal static partial class BundleFixtureMaterials
{
    public static void BuildUrp()
    {
        const string root = "Assets/UrpFixture";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        ConfigureUrp(root);
        var shader = AssetDatabase.LoadAssetAtPath<Shader>("Packages/com.unity.render-pipelines.universal/Shaders/Lit.shader");
        if (!shader) throw new System.InvalidOperationException("The installed URP Lit shader is required.");

        var cutout = MakeUrp("UrpCutout", new Color32(80, 150, 210, 128));
        cutout.SetFloat("_AlphaClip", 1);
        cutout.SetFloat("_Cutoff", .4375f);
        cutout.SetFloat("_Cull", 0);
        cutout.SetFloat("_Smoothness", .5f);
        cutout.SetFloat("_OcclusionStrength", .25f);
        cutout.SetColor("_BaseColor", new Color(1, 1, 1, .75f));
        cutout.SetColor("_EmissionColor", new Color(2, .5f, .25f, 1));
        cutout.globalIlluminationFlags = MaterialGlobalIlluminationFlags.BakedEmissive;
        cutout.SetTexture("_MetallicGlossMap", Map(root, "UrpMetallicGloss", new Color32(64, 21, 15, 192), true));
        cutout.SetTexture("_OcclusionMap", Map(root, "UrpOcclusion", new Color32(211, 57, 63, 255), true));
        cutout.SetTexture("_EmissionMap", Map(root, "UrpEmission", new Color32(56, 80, 26, 255), false));
        cutout.SetTexture("_BumpMap", Map(root, "UrpPackedNormal", new Color32(255, 165, 0, 155), true, true));
        cutout.SetTextureScale("_BaseMap", new Vector2(2, .5f));
        cutout.SetTextureOffset("_BaseMap", new Vector2(.125f, .25f));
        Validate(cutout);

        var specular = MakeUrp("UrpSpecular", new Color32(210, 84, 39, 96));
        specular.SetFloat("_WorkflowMode", 0);
        specular.SetFloat("_Smoothness", .75f);
        specular.SetFloat("_SmoothnessTextureChannel", 1);
        specular.SetTexture("_SpecGlossMap", Map(root, "UrpSpecularGloss", new Color32(70, 110, 190, 240), false));
        specular.SetTexture("_MetallicGlossMap", cutout.GetTexture("_MetallicGlossMap"));
        Validate(specular);

        var fade = MakeUrp("UrpFade", new Color32(25, 103, 241, 160));
        fade.SetFloat("_Surface", 1);
        fade.SetFloat("_Blend", 0);
        fade.SetFloat("_BlendModePreserveSpecular", 0);
        fade.SetColor("_BaseColor", new Color(1, 1, 1, .5f));
        Validate(fade);
        var multiply = MakeUrp("UrpMultiply", new Color32(92, 67, 39, 200));
        multiply.SetFloat("_Surface", 1);
        multiply.SetFloat("_Blend", 3);
        Validate(multiply);

        var mesh = new Mesh
        {
            name = "UrpLitMesh",
            vertices = new[] { Vector3.zero, Vector3.up, Vector3.right,
                new Vector3(1, 0, 0), new Vector3(1, 1, 0), new Vector3(2, 0, 0) },
            uv = new[] { Vector2.zero, Vector2.up, Vector2.right, Vector2.zero, Vector2.up, Vector2.right },
            subMeshCount = 2,
        };
        mesh.SetTriangles(new[] { 0, 1, 2 }, 0);
        mesh.SetTriangles(new[] { 3, 4, 5 }, 1);
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, root + "/UrpLitMesh.asset");
        var transparent = SaveMesh(root, mesh, "UrpTransparentMesh");
        var prefabs = new[] { SavePrefab(root, "LitBody", mesh, cutout, specular),
            SavePrefab(root, "TransparentBody", transparent, fade, multiply) };
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "urp-lit.bundle", assetNames = prefabs };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new System.InvalidOperationException("Unity failed to build the URP Lit fixture.");

        Material MakeUrp(string name, Color32 color)
        {
            var material = new Material(shader) { name = name };
            material.SetTexture("_BaseMap", Map(root, name + "Color", color, false));
            AssetDatabase.CreateAsset(material, root + "/" + name + ".mat");
            return material;
        }
    }

    private static void ConfigureUrp(string root)
    {
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        AssetDatabase.CreateAsset(renderer, root + "/Renderer.asset");
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        AssetDatabase.CreateAsset(pipeline, root + "/Pipeline.asset");
        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = pipeline;
    }

    private static void Validate(Material material)
    {
        BaseShaderGUI.SetMaterialKeywords(material, LitGUI.SetMaterialKeywords);
        EditorUtility.SetDirty(material);
    }
}

public static class AssetViewerUrpFixture
{
    public static void Build() => BundleFixtureMaterials.BuildUrp();
}
