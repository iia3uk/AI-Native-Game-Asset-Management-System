using System.IO;
using UnityEditor;
using UnityEngine;

public static class UnityNestedPrefabFixture
{
    private const string Folder = "Assets/NestedFixture";

    public static void Create()
    {
        EditorSettings.serializationMode = SerializationMode.ForceText;
        Directory.CreateDirectory(Folder);
        AssetDatabase.Refresh();
        var mesh = new Mesh {
            name = "Panel",
            vertices = new[] { Vector3.zero, Vector3.right, Vector3.up },
            triangles = new[] { 0, 2, 1 },
            uv = new[] { Vector2.zero, Vector2.right, Vector2.up }
        };
        mesh.RecalculateNormals();
        mesh.RecalculateTangents();
        AssetDatabase.CreateAsset(mesh, Folder + "/Panel.asset");
        var baseMaterial = Paint("PanelRed", Color.red);
        var overrideMaterial = Paint("PanelBlue", Color.blue);
        var baseObject = new GameObject("Panel");
        var geometry = new GameObject("Geometry");
        geometry.transform.SetParent(baseObject.transform, false);
        geometry.transform.localPosition = Vector3.right;
        geometry.AddComponent<MeshFilter>().sharedMesh = mesh;
        geometry.AddComponent<MeshRenderer>().sharedMaterial = baseMaterial;
        var collider = geometry.AddComponent<BoxCollider>();
        collider.center = new Vector3(0, 0.4f, 0);
        collider.size = new Vector3(0.5f, 0.8f, 0.5f);
        var panel = PrefabUtility.SaveAsPrefabAsset(baseObject, Folder + "/Panel.prefab");
        Object.DestroyImmediate(baseObject);

        var variant = (GameObject)PrefabUtility.InstantiatePrefab(panel);
        variant.transform.localScale = new Vector3(3, 1, 1);
        PrefabUtility.RecordPrefabInstancePropertyModifications(variant.transform);
        PrefabUtility.SaveAsPrefabAsset(variant, Folder + "/Variant.prefab");
        Object.DestroyImmediate(variant);

        var group = new GameObject("Group");
        var left = AddPanel(panel, group.transform, "Left", 2);
        var rendered = left.transform.Find("Geometry").GetComponent<MeshRenderer>();
        rendered.sharedMaterial = overrideMaterial;
        PrefabUtility.RecordPrefabInstancePropertyModifications(rendered);
        var right = AddPanel(panel, group.transform, "Right", -2);
        right.transform.localScale = new Vector3(2, 1, 1);
        PrefabUtility.RecordPrefabInstancePropertyModifications(right.transform);
        var groupPrefab = PrefabUtility.SaveAsPrefabAsset(group, Folder + "/Group.prefab");
        Object.DestroyImmediate(group);

        var outer = new GameObject("Outer");
        var groupInstance = AddPanel(groupPrefab, outer.transform, "OuterGroup", 8);
        groupInstance.transform.localRotation = Quaternion.Euler(0, 180, 0);
        PrefabUtility.RecordPrefabInstancePropertyModifications(groupInstance.transform);
        PrefabUtility.SaveAsPrefabAsset(outer, Folder + "/Outer.prefab");
        Object.DestroyImmediate(outer);
        AssetDatabase.SaveAssets();
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Nested.unitypackage"));
        AssetDatabase.ExportPackage(Folder, output, ExportPackageOptions.Recurse);
    }

    private static GameObject AddPanel(GameObject prefab, Transform parent, string name, float x)
    {
        var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab, parent);
        instance.name = name;
        instance.transform.localPosition = new Vector3(x, 0, 0);
        PrefabUtility.RecordPrefabInstancePropertyModifications(instance);
        PrefabUtility.RecordPrefabInstancePropertyModifications(instance.transform);
        return instance;
    }

    private static Material Paint(string name, Color color)
    {
        var texture = new Texture2D(4, 4, TextureFormat.RGBA32, false);
        var pixels = new Color[16];
        System.Array.Fill(pixels, color);
        texture.SetPixels(pixels);
        texture.Apply();
        var path = Folder + "/" + name + ".png";
        File.WriteAllBytes(path, texture.EncodeToPNG());
        Object.DestroyImmediate(texture);
        AssetDatabase.ImportAsset(path);
        var material = new Material(Shader.Find("Standard")) {
            name = name, mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(path)
        };
        AssetDatabase.CreateAsset(material, Folder + "/" + name + ".mat");
        return material;
    }
}
