using System;
using System.Linq;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

public static class UnityFbxPrefabs
{
    internal static void Create(string folder, Material paint)
    {
        var full = AssetDatabase.LoadAllAssetsAtPath(folder + "/Mapped.fbx").OfType<Mesh>().Single();
        if (Math.Abs(full.bounds.size.x - 2) > 0.001f)
            throw new InvalidOperationException("The imported fixture geometry is not scaled: " + full.bounds.size.ToString("G6"));
        Save(folder, "MappedInstance", full, paint, true);
        var partial = AssetDatabase.LoadAllAssetsAtPath(folder + "/Multi.fbx").OfType<Mesh>().ToArray();
        if (partial.Length != 2) throw new InvalidOperationException("Expected two FBX mesh subassets");
        Save(folder, "PartialInstance", partial[0], paint, false);
    }

    private static void Save(string folder, string name, Mesh mesh, Material paint, bool collision)
    {
        var root = new GameObject(name);
        try
        {
            var child = new GameObject("OffsetMesh");
            child.transform.SetParent(root.transform, false);
            child.transform.localPosition = new Vector3(1.5f, 0, 0);
            child.AddComponent<MeshFilter>().sharedMesh = mesh;
            child.AddComponent<MeshRenderer>().sharedMaterial = paint;
            if (collision)
            {
                var collider = child.AddComponent<MeshCollider>();
                collider.sharedMesh = mesh;
                collider.convex = true;
            }
            PrefabUtility.SaveAsPrefabAsset(root, folder + "/" + name + ".prefab");
        }
        finally { Object.DestroyImmediate(root); }
    }
}
