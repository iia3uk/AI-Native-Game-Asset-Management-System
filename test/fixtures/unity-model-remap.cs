using System;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class UnityModelRemapFixture
{
    private const string Folder = "Assets/Fixture";

    public static void Create()
    {
        EditorSettings.serializationMode = SerializationMode.ForceText;
        var prefabTest = File.Exists(Folder + "/Multi.fbx");
        var material = new Material(Shader.Find("Standard")) { name = "AssignedPaint" };
        material.mainTexture = Texture("VerifiedColor", new Color32(219, 43, 77, 255), true);
        if (!prefabTest) SurfaceMaps(material);
        AssetDatabase.CreateAsset(material, Folder + "/AssignedPaint.mat");

        var path = Folder + "/Mapped.fbx";
        var importer = (ModelImporter)AssetImporter.GetAtPath(path);
        if (prefabTest) importer.globalScale = 2;
        importer.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), "EmbeddedSlot"), material);
        importer.SaveAndReimport();
        var model = AssetDatabase.LoadAssetAtPath<GameObject>(path);
        if (model.GetComponentInChildren<MeshRenderer>().sharedMaterial != material)
            throw new InvalidOperationException("The authored Material remap did not apply");
        if (prefabTest) UnityFbxPrefabs.Create(Folder, material);
        AssetDatabase.SaveAssets();
        AssetDatabase.ExportPackage(Folder, Path.GetFullPath("../Mapped.unitypackage"), ExportPackageOptions.Recurse);
    }

    private static void SurfaceMaps(Material material)
    {
        material.SetTexture("_MetallicGlossMap", Texture("Surface", new Color32(128, 16, 0, 136), false));
        material.SetFloat("_GlossMapScale", 0.75f);
        material.SetTexture("_BumpMap", Texture("Normal", new Color32(128, 180, 245, 255), false, true));
        material.SetTexture("_OcclusionMap", Texture("Occlusion", new Color32(0, 92, 0, 255), false));
        material.SetTexture("_EmissionMap", Texture("Emission", new Color32(0, 48, 160, 255), true));
        material.SetColor("_EmissionColor", Color.white * 0.5f);
        material.EnableKeyword("_METALLICGLOSSMAP");
        material.EnableKeyword("_NORMALMAP");
        material.EnableKeyword("_EMISSION");
    }

    private static Texture2D Texture(string name, Color32 color, bool srgb, bool normal = false)
    {
        var png = new Texture2D(4, 4, TextureFormat.RGBA32, false);
        var pixels = new Color32[16];
        Array.Fill(pixels, color);
        png.SetPixels32(pixels);
        png.Apply();
        var path = Folder + "/" + name + ".png";
        File.WriteAllBytes(path, png.EncodeToPNG());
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
}
