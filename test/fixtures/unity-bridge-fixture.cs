using System.IO;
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
        AssetDatabase.CreateAsset(paint, folder + "/PhysicsPaint.mat");
        CreatePhysicsPrefab(folder, mesh, paint);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "NativeBridge.unitypackage"));
        AssetDatabase.ExportPackage(folder, output, ExportPackageOptions.Recurse);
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
        PrefabUtility.SaveAsPrefabAsset(root, folder + "/PhysicsPrefab.prefab");
        Object.DestroyImmediate(root);
    }
}
