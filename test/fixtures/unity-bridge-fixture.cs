using System.IO;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

public static class UnityBridgeFixture
{
    public static void Create()
    {
        EditorSettings.serializationMode = SerializationMode.ForceText;
        const string folder = "Assets/Fixture";
        Directory.CreateDirectory(folder);
        AssetDatabase.Refresh();

        var mesh = new Mesh {
            name = "Triangle",
            vertices = new[] { Vector3.zero, Vector3.up, Vector3.right },
            triangles = new[] { 0, 1, 2 },
            uv = new[] { Vector2.zero, Vector2.up, Vector2.right }
        };
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, folder + "/Triangle.asset");

        var root = new GameObject("BridgeFixture");
        foreach (var part in new[] { "LeftPart", "RightPart" })
        {
            var child = new GameObject(part);
            child.transform.SetParent(root.transform, false);
            child.transform.localPosition = part == "LeftPart" ? Vector3.left : Vector3.right;
            if (part == "LeftPart")
            {
                child.AddComponent<MeshFilter>().sharedMesh = mesh;
                child.AddComponent<MeshRenderer>();
            }
            else
            {
                var bone = new GameObject("RigBone").transform;
                bone.SetParent(child.transform, false);
                var skin = Object.Instantiate(mesh);
                skin.name = "Skin";
                skin.bindposes = new[] { bone.worldToLocalMatrix * child.transform.localToWorldMatrix };
                var weight = new BoneWeight { boneIndex0 = 0, weight0 = 1 };
                skin.boneWeights = new[] { weight, weight, weight };
                AssetDatabase.CreateAsset(skin, folder + "/Skin.asset");
                var renderer = child.AddComponent<SkinnedMeshRenderer>();
                renderer.sharedMesh = skin;
                renderer.bones = new[] { bone };
                renderer.rootBone = bone;
            }
        }
        PrefabUtility.SaveAsPrefabAsset(root, folder + "/BridgeFixture.prefab");
        Object.DestroyImmediate(root);

        var clip = new AnimationClip { name = "Lift", legacy = true, frameRate = 30 };
        clip.SetCurve("LeftPart", typeof(Transform), "localPosition.y", AnimationCurve.Linear(0, 0, 1, 2));
        AssetDatabase.CreateAsset(clip, folder + "/Lift.anim");

        var texture = new Texture2D(4, 4, TextureFormat.RGBA32, false) { name = "Albedo" };
        var pixels = new Color32[16];
        for (int i = 0; i < pixels.Length; i++) pixels[i] = new Color32((byte)(i * 12), 64, 128, 255);
        texture.SetPixels32(pixels);
        texture.Apply();
        AssetDatabase.CreateAsset(texture, folder + "/Albedo.asset");

        var material = new Material(Shader.Find("Standard")) { name = "FixtureMaterial", mainTexture = texture };
        AssetDatabase.CreateAsset(material, folder + "/FixtureMaterial.mat");
        File.WriteAllBytes(folder + "/PhysicsColor.png", texture.EncodeToPNG());
        AssetDatabase.ImportAsset(folder + "/PhysicsColor.png");
        var paint = new Material(Shader.Find("Standard")) {
            name = "PhysicsPaint", mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(folder + "/PhysicsColor.png")
        };
        ConfigurePhysicsPaint(folder, paint);
        AssetDatabase.CreateAsset(paint, folder + "/PhysicsPaint.mat");
        CreatePhysicsPrefab(folder, mesh, paint);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "NativeBridge.unitypackage"));
        AssetDatabase.ExportPackage(folder, output, ExportPackageOptions.Recurse);
    }

    private static void ConfigurePhysicsPaint(string folder, Material material)
    {
        material.SetTexture("_MetallicGlossMap", Map(folder, "PhysicsSurface", new Color32(128, 16, 0, 136), false));
        material.SetFloat("_GlossMapScale", 0.75f);
        material.SetTexture("_BumpMap", Map(folder, "PhysicsNormal", new Color32(128, 180, 245, 255), false, true));
        material.SetTexture("_OcclusionMap", Map(folder, "PhysicsOcclusion", new Color32(0, 92, 0, 255), false));
        material.SetTexture("_EmissionMap", Map(folder, "PhysicsEmission", new Color32(0, 48, 160, 255), true));
        material.SetColor("_EmissionColor", Color.white * 0.5f);
        material.EnableKeyword("_METALLICGLOSSMAP");
        material.EnableKeyword("_NORMALMAP");
        material.EnableKeyword("_EMISSION");
    }

    private static Texture2D Map(string folder, string name, Color32 color, bool srgb, bool normal = false)
    {
        var image = new Texture2D(4, 4, TextureFormat.RGBA32, false);
        var pixels = new Color32[16];
        System.Array.Fill(pixels, color);
        image.SetPixels32(pixels);
        image.Apply();
        var path = folder + "/" + name + ".png";
        File.WriteAllBytes(path, image.EncodeToPNG());
        Object.DestroyImmediate(image);
        AssetDatabase.ImportAsset(path);
        var importer = (TextureImporter)AssetImporter.GetAtPath(path);
        importer.sRGBTexture = srgb;
        if (normal)
        {
            importer.textureType = TextureImporterType.NormalMap;
            importer.flipGreenChannel = true;
        }
        importer.SaveAndReimport();
        return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    }

    private static void CreatePhysicsPrefab(string folder, Mesh mesh, Material material)
    {
        var root = new GameObject("PhysicsPrefab");
        var body = new GameObject("BoxMesh");
        body.transform.SetParent(root.transform, false);
        body.transform.localPosition = new Vector3(1.2f, 0, 0.85f);
        body.transform.localRotation = Quaternion.Euler(0, 30, 0);
        body.AddComponent<MeshFilter>().sharedMesh = mesh;
        body.AddComponent<MeshRenderer>().sharedMaterial = material;
        var box = body.AddComponent<BoxCollider>();
        box.center = new Vector3(0.2f, 0.1f, 0.1f);
        box.size = new Vector3(0.55f, 0.4f, 0.3f);

        var sphere = new GameObject("Sphere");
        sphere.transform.SetParent(root.transform, false);
        sphere.transform.localPosition = new Vector3(-1.2f, 0.1f, 0.6f);
        sphere.AddComponent<SphereCollider>().radius = 0.25f;

        var capsule = new GameObject("Capsule");
        capsule.transform.SetParent(root.transform, false);
        capsule.transform.localPosition = new Vector3(0.1f, 0, -1.25f);
        var capsuleCollider = capsule.AddComponent<CapsuleCollider>();
        capsuleCollider.direction = 0;
        capsuleCollider.radius = 0.2f;
        capsuleCollider.height = 0.8f;

        var trigger = new GameObject("Trigger");
        trigger.transform.SetParent(root.transform, false);
        trigger.transform.localPosition = new Vector3(3.0f, 0, -1.0f);
        trigger.AddComponent<BoxCollider>().isTrigger = true;
        trigger.AddComponent<SphereCollider>().enabled = false;
        CreateMeshColliders(folder, root.transform);
        PrefabUtility.SaveAsPrefabAsset(root, folder + "/PhysicsPrefab.prefab");
        Object.DestroyImmediate(root);
    }

    private static void CreateMeshColliders(string folder, Transform root)
    {
        var tetrahedron = new Mesh {
            name = "ColliderWedge",
            vertices = new[] { Vector3.zero, Vector3.right, Vector3.forward, Vector3.up },
            triangles = new[] { 0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3 },
        };
        AssetDatabase.CreateAsset(tetrahedron, folder + "/ColliderWedge.asset");
        var wedge = new GameObject("ConvexWedge");
        wedge.transform.SetParent(root, false);
        wedge.transform.localPosition = new Vector3(-2.2f, 0.1f, -1.5f);
        wedge.transform.localRotation = Quaternion.Euler(0, 90, 0);
        wedge.transform.localScale = new Vector3(2, 0.5f, 1);
        var hull = wedge.AddComponent<MeshCollider>();
        hull.convex = true;
        hull.sharedMesh = tetrahedron;

        var vertices = new List<Vector3>();
        var triangles = new List<int>();
        void Surface(float x0, float x1, float z0, float z1)
        {
            int at = vertices.Count;
            vertices.AddRange(new[] { new Vector3(x0, 0, z0), new Vector3(x0, 0, z1),
                new Vector3(x1, 0, z1), new Vector3(x1, 0, z0) });
            triangles.AddRange(new[] { at, at + 1, at + 2, at, at + 2, at + 3 });
        }
        Surface(-1, -0.5f, -1, 1);
        Surface(0.5f, 1, -1, 1);
        Surface(-0.5f, 0.5f, 0.5f, 1);
        var mesh = new Mesh { name = "ColliderOpening", vertices = vertices.ToArray(), triangles = triangles.ToArray() };
        AssetDatabase.CreateAsset(mesh, folder + "/ColliderOpening.asset");
        var opening = new GameObject("ConcaveOpening");
        opening.transform.SetParent(root, false);
        opening.transform.localPosition = new Vector3(2, 0.65f, 2.5f);
        opening.transform.localScale = new Vector3(-1, 1, 1);
        opening.AddComponent<MeshCollider>().sharedMesh = mesh;
    }
}
