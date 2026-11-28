using System.IO;
using System.Linq;
using Unity.Collections;
using UnityEditor;
using UnityEngine;

internal static class BundleFixtureSkin
{
    public static AssetBundleBuild[] Create(string root, Mesh source)
    {
        root += "/Skin";
        Directory.CreateDirectory(root);
        AssetDatabase.Refresh();
        var avatar = new GameObject("SkinAvatar");
        avatar.transform.localPosition = new Vector3(1, 2, 3);
        var body = Child("SkinBody", avatar.transform, new Vector3(.5f, .25f, 1));
        var pelvis = Child("Pelvis", avatar.transform, new Vector3(0, .5f, .125f));
        var spacer = Child("SpineOffset", pelvis, new Vector3(0, 1, 0));
        var spine = Child("Spine", spacer, new Vector3(0, .25f, .5f));
        var arm = Child("Arm", spine, new Vector3(.5f, .25f, 0));
        var hand = Child("Hand", arm, new Vector3(.5f, 0, .25f));
        var thumb = Child("Thumb", hand, new Vector3(0, .25f, .25f));
        var finger = Child("Finger", hand, new Vector3(.25f, 0, 0));
        var head = Child("Head", spine, new Vector3(0, .5f, 0));
        var bones = new[] { pelvis, spine, arm, hand, thumb, finger, head };
        arm.localRotation = Quaternion.Euler(0, 0, 30);
        var mesh = Object.Instantiate(source);
        mesh.name = "SkinnedBody";
        mesh.bindposes = bones.Select(bone => bone.worldToLocalMatrix * body.localToWorldMatrix).ToArray();
        mesh.uv2 = mesh.uv.Select(uv => uv * .5f).ToArray();
        mesh.colors32 = Enumerable.Repeat(new Color32(23, 98, 163, 241), mesh.vertexCount).ToArray();
        mesh.RecalculateTangents();
        var counts = new byte[] { 1, 4, 7, 1, 2, 4 };
        var weights = new[] {
            new[] {1f}, new[] {.4f, .3f, .2f, .1f}, new[] {.25f, .2f, .18f, .14f, .1f, .08f, .05f},
            new[] {1f}, new[] {.6f, .4f}, new[] {.4f, .3f, .2f, .1f},
        };
        using (var countData = new NativeArray<byte>(counts, Allocator.Temp))
        using (var weightData = new NativeArray<BoneWeight1>(weights.SelectMany((row, vertex) => row.Select((weight, index) =>
            new BoneWeight1 { boneIndex = vertex == 3 ? 6 : index, weight = weight })).ToArray(), Allocator.Temp))
        {
            mesh.SetBoneWeights(countData, weightData);
        }
        var geometry = root + "/SkinnedBody.asset";
        AssetDatabase.CreateAsset(mesh, geometry);
        var material = new Material(Shader.Find("Standard")) { name = "SkinFabric" };
        var texture = new Texture2D(4, 4, TextureFormat.RGBA32, false) { name = "SkinFabricColor" };
        texture.SetPixels32(Enumerable.Repeat(new Color32(55, 128, 186, 255), 16).ToArray());
        texture.Apply();
        AssetDatabase.CreateAsset(texture, root + "/SkinFabricColor.asset");
        material.mainTexture = texture;
        AssetDatabase.CreateAsset(material, root + "/SkinFabric.mat");
        var renderer = body.gameObject.AddComponent<SkinnedMeshRenderer>();
        renderer.sharedMesh = mesh;
        renderer.bones = bones;
        renderer.rootBone = pelvis;
        renderer.sharedMaterials = new[] { material, material };
        var clips = BundleFixtureSkinClips.Attach(avatar, root);
        var path = root + "/SkinAvatar.prefab";
        PrefabUtility.SaveAsPrefabAsset(avatar, path);
        Object.DestroyImmediate(avatar);
        return new[] {
            new AssetBundleBuild { assetBundleName = "skin.bundle", assetNames = new[] { path } },
            new AssetBundleBuild { assetBundleName = "skin-geometry.bundle", assetNames = new[] { geometry } },
            new AssetBundleBuild { assetBundleName = "skin-clips.bundle", assetNames = clips },
        };
    }

    private static Transform Child(string name, Transform parent, Vector3 position)
    {
        var transform = new GameObject(name).transform;
        transform.SetParent(parent, false);
        transform.localPosition = position;
        return transform;
    }
}
