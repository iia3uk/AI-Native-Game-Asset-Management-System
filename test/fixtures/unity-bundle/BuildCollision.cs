using System;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class AssetViewerCollisionFixture
{
    public static void Build()
    {
        var solid = Mesh("Solid");
        Prefab("SolidFixture", solid, root =>
        {
            var box = root.AddComponent<BoxCollider>();
            box.center = new Vector3(0.75f, 0, 0.25f);
            box.size = new Vector3(0.5f, 0.4f, 0.6f);
            var sphere = root.AddComponent<SphereCollider>();
            sphere.center = new Vector3(-0.75f, 0, -0.5f);
            sphere.radius = 0.25f;
            var capsule = root.AddComponent<CapsuleCollider>();
            capsule.center = new Vector3(0, 0, 1.25f);
            capsule.direction = 0;
            capsule.radius = 0.2f;
            capsule.height = 1.4f;
            var trigger = root.AddComponent<BoxCollider>();
            trigger.center = new Vector3(4, 0, 0);
            trigger.isTrigger = true;
            var disabled = root.AddComponent<BoxCollider>();
            disabled.enabled = false;
        });
        var shared = Mesh("Shared");
        Prefab("SharedA", shared, root => root.AddComponent<BoxCollider>().size = new Vector3(1, 2, 1));
        Prefab("SharedB", shared, root => root.AddComponent<BoxCollider>().size = new Vector3(1, 3, 1));
        Prefab("Plain", Mesh("Plain"), _ => {});
        AssetDatabase.SaveAssets();
        Directory.CreateDirectory("../Bundles");
        if (BuildPipeline.BuildAssetBundles("../Bundles", BuildAssetBundleOptions.ChunkBasedCompression,
            BuildTarget.StandaloneWindows64) == null) throw new Exception("Collision bundle build failed.");
    }

    private static Mesh Mesh(string name)
    {
        var mesh = new Mesh { name = name };
        mesh.vertices = new[] { new Vector3(-1, 0, -1), new Vector3(1, 0, -1), new Vector3(0, 0, 1) };
        mesh.triangles = new[] { 0, 2, 1 };
        mesh.RecalculateNormals();
        mesh.RecalculateBounds();
        AssetDatabase.CreateAsset(mesh, "Assets/" + name + ".asset");
        return mesh;
    }

    private static void Prefab(string name, Mesh mesh, Action<GameObject> configure)
    {
        var root = new GameObject(name);
        root.AddComponent<MeshFilter>().sharedMesh = mesh;
        root.AddComponent<MeshRenderer>();
        configure(root);
        var path = "Assets/" + name + ".prefab";
        PrefabUtility.SaveAsPrefabAsset(root, path);
        AssetImporter.GetAtPath(path).assetBundleName = "collision.bundle";
        UnityEngine.Object.DestroyImmediate(root);
    }
}
