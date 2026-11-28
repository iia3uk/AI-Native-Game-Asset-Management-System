using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

internal static partial class BundleFixtureMaterials
{
    public static void BuildSpecular()
    {
        const string root = "Assets/SpecularFixture";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        var shader = Shader.Find("Standard (Specular setup)");
        var standard = Shader.Find("Standard");
        if (!shader || !standard) throw new System.InvalidOperationException("Expected both built-in Standard shaders.");
        if (AssetDatabase.TryGetGUIDAndLocalFileIdentifier(shader, out string guid, out long id))
            Debug.Log($"Asset Viewer fixture built-in specular shader: {guid}/{id}");

        var mapped = SaveMaterial(root, shader, "SpecularMapped", new Color32(221, 114, 75, 255));
        mapped.SetTexture("_SpecGlossMap", Map(root, "SpecularGloss", new Color32(65, 110, 170, 208), false));
        mapped.EnableKeyword("_SPECGLOSSMAP");
        mapped.SetFloat("_GlossMapScale", .5f);
        mapped.SetColor("_SpecColor", Color.red);
        mapped.SetTextureScale("_MainTex", new Vector2(2, .5f));
        mapped.SetTextureOffset("_MainTex", new Vector2(.25f, .125f));
        EditorUtility.SetDirty(mapped);

        var fade = SaveMaterial(root, shader, "SpecularFade", new Color32(30, 100, 225, 128));
        fade.SetColor("_SpecColor", new Color(.2f, .4f, .8f, 1));
        fade.SetColor("_Color", new Color(1, 1, 1, .75f));
        fade.SetFloat("_Glossiness", .25f);
        Blend(fade, 2, BlendMode.SrcAlpha, "_ALPHABLEND_ON");

        var transparent = SaveMaterial(root, standard, "MetalTransparent", new Color32(95, 160, 50, 112));
        transparent.SetFloat("_Metallic", .45f);
        Blend(transparent, 3, BlendMode.One, "_ALPHAPREMULTIPLY_ON");
        var invalid = SaveMaterial(root, standard, "InvalidBlend", new Color32(112, 50, 90, 180));
        Blend(invalid, 2, BlendMode.One, "_ALPHABLEND_ON");

        var mesh = new Mesh
        {
            name = "SpecularMesh",
            vertices = new[] { Vector3.zero, Vector3.up, Vector3.right,
                new Vector3(1, 0, 0), new Vector3(1, 1, 0), new Vector3(2, 0, 0) },
            uv = new[] { Vector2.zero, Vector2.up, Vector2.right, Vector2.zero, Vector2.up, Vector2.right },
            subMeshCount = 2,
        };
        mesh.SetTriangles(new[] { 0, 1, 2 }, 0);
        mesh.SetTriangles(new[] { 3, 4, 5 }, 1);
        mesh.RecalculateNormals();
        AssetDatabase.CreateAsset(mesh, root + "/SpecularMesh.asset");
        var transparentMesh = SaveMesh(root, mesh, "TransparentMesh");
        var prefabs = new[] { SavePrefab(root, "SpecularBody", mesh, mapped, fade),
            SavePrefab(root, "TransparentBody", transparentMesh, transparent, invalid) };
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "specular.bundle", assetNames = prefabs };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new System.InvalidOperationException("Unity failed to build the specular fixture.");
    }

    private static void Blend(Material material, float mode, BlendMode source, string keyword)
    {
        material.SetFloat("_Mode", mode);
        material.SetFloat("_SrcBlend", (float)source);
        material.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
        material.SetFloat("_ZWrite", 0);
        material.SetOverrideTag("RenderType", "Transparent");
        material.renderQueue = (int)RenderQueue.Transparent;
        material.EnableKeyword(keyword);
        EditorUtility.SetDirty(material);
    }
}

public static class AssetViewerSpecularFixture
{
    public static void Build() => BundleFixtureMaterials.BuildSpecular();
}
