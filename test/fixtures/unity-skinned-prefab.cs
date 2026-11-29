using System.IO;
using UnityEditor;
using UnityEngine;

public static class UnitySkinnedPrefabFixture
{
    private const string Folder = "Assets/SkinFixture";

    public static void Create()
    {
        EditorSettings.serializationMode = SerializationMode.ForceText;
        Directory.CreateDirectory(Folder);
        AssetDatabase.Refresh();

        var character = new GameObject("Character");
        var rig = new GameObject("Skeleton").transform;
        rig.SetParent(character.transform, false);
        rig.localPosition = new Vector3(2, 0, 0);
        var arm = new GameObject("Arm").transform;
        arm.SetParent(rig, false);
        arm.localPosition = Vector3.up;
        var render = new GameObject("Visual");
        render.transform.SetParent(character.transform, false);
        render.transform.localPosition = new Vector3(2, 0, 0.25f);

        var mesh = new Mesh {
            name = "Coat",
            vertices = new[] { Vector3.zero, Vector3.right, Vector3.up * 2, Vector3.right + Vector3.up * 2 },
            triangles = new[] { 0, 2, 1, 1, 2, 3 },
            uv = new[] { Vector2.zero, Vector2.right, Vector2.up, Vector2.one },
        };
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        mesh.bindposes = new[] {
            rig.worldToLocalMatrix * render.transform.localToWorldMatrix,
            arm.worldToLocalMatrix * render.transform.localToWorldMatrix,
        };
        var stiff = new BoneWeight { boneIndex0 = 0, weight0 = 1 };
        var flexible = new BoneWeight { boneIndex0 = 1, weight0 = 0.75f, boneIndex1 = 0, weight1 = 0.25f };
        mesh.boneWeights = new[] { stiff, stiff, flexible, flexible };
        AssetDatabase.CreateAsset(mesh, Folder + "/Coat.asset");
        var renderer = render.AddComponent<SkinnedMeshRenderer>();
        renderer.sharedMesh = mesh;
        renderer.rootBone = rig;
        renderer.bones = new[] { rig, arm };
        renderer.sharedMaterial = Paint();

        var clip = new AnimationClip { name = "Raise", legacy = true, frameRate = 30 };
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localPosition.x",
            AnimationCurve.Linear(0, 0, 1, 0.8f));
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localPosition.y",
            AnimationCurve.Linear(0, 1, 1, 1.4f));
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localPosition.z",
            AnimationCurve.Constant(0, 1, 0));
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localRotation.x", AnimationCurve.Constant(0, 1, 0));
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localRotation.y", AnimationCurve.Constant(0, 1, 0));
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localRotation.z",
            AnimationCurve.Linear(0, 0, 1, Mathf.Sin(Mathf.PI / 12)));
        clip.SetCurve("Skeleton/Arm", typeof(Transform), "localRotation.w",
            AnimationCurve.Linear(0, 1, 1, Mathf.Cos(Mathf.PI / 12)));
        clip.EnsureQuaternionContinuity();
        AssetDatabase.CreateAsset(clip, Folder + "/Raise.anim");
        var animation = character.AddComponent<Animation>();
        AnimationUtility.SetAnimationClips(animation, new[] { clip });
        animation.clip = clip;

        PrefabUtility.SaveAsPrefabAsset(character, Folder + "/Character.prefab");
        Object.DestroyImmediate(character);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Skinned.unitypackage"));
        AssetDatabase.ExportPackage(Folder, output, ExportPackageOptions.Recurse);
    }

    private static Material Paint()
    {
        var texture = new Texture2D(4, 4, TextureFormat.RGBA32, false);
        var pixels = new Color32[16];
        for (int i = 0; i < pixels.Length; i++) pixels[i] = new Color32(22, (byte)(80 + i * 8), 181, 255);
        texture.SetPixels32(pixels);
        texture.Apply();
        var path = Folder + "/Fabric.png";
        File.WriteAllBytes(path, texture.EncodeToPNG());
        Object.DestroyImmediate(texture);
        AssetDatabase.ImportAsset(path);
        var material = new Material(Shader.Find("Standard")) {
            name = "Fabric", mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(path)
        };
        AssetDatabase.CreateAsset(material, Folder + "/Fabric.mat");
        return material;
    }
}
