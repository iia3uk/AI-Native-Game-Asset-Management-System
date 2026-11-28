using System;
using System.IO;
using UnityEditor;
using UnityEngine;

internal static partial class BundleFixtureMaterials
{
    private static Material UnlitMaterial(string root, Shader shader, string name, string slot, Color32 pixel, bool textured = true)
    {
        if (!shader) throw new InvalidOperationException("The fixture requires a stock Unity Unlit shader.");
        var material = new Material(shader) { name = name };
        if (textured) material.SetTexture(slot, Map(root, name + "Map", pixel, false));
        AssetDatabase.CreateAsset(material, root + "/" + name + ".mat");
        return material;
    }

    private static void SaveUnlitBundle(string root, string bundleName, string meshName, params Material[] materials)
    {
        var mesh = new Mesh { name = meshName };
        var vertices = new Vector3[3 * materials.Length];
        var uv = new Vector2[vertices.Length];
        var colors = new Color32[vertices.Length];
        for (var i = 0; i < materials.Length; i++)
        {
            vertices[3 * i] = new Vector3(i, 0, 0);
            vertices[3 * i + 1] = new Vector3(i, 1, 0);
            vertices[3 * i + 2] = new Vector3(i + 1, 0, 0);
            uv[3 * i] = Vector2.zero;
            uv[3 * i + 1] = Vector2.up;
            uv[3 * i + 2] = Vector2.right;
        }
        Array.Fill(colors, new Color32(255, 0, 255, 255));
        mesh.vertices = vertices;
        mesh.uv = uv;
        mesh.colors32 = colors;
        mesh.subMeshCount = materials.Length;
        for (var i = 0; i < materials.Length; i++)
            mesh.SetTriangles(new[] { 3 * i, 3 * i + 1, 3 * i + 2 }, i);
        mesh.RecalculateNormals();
        AssetDatabase.CreateAsset(mesh, root + "/" + meshName + ".asset");
        var prefab = SavePrefab(root, meshName + "Body", mesh, materials);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = bundleName, assetNames = new[] { prefab } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new InvalidOperationException("Unity failed to build the Unlit fixture.");
    }
}
