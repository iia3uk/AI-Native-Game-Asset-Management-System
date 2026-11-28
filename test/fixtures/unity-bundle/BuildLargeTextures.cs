using System.IO;
using UnityEditor;
using UnityEngine;

public static class AssetViewerLargeTextures
{
    public static void Build()
    {
        EditorSettings.serializationMode = SerializationMode.ForceBinary;
        var rgba = SaveTexture("Rgba4K", 4096, TextureImporterFormat.RGBA32, false);
        var bc1 = SaveTexture("Bc1_8K", 8192, TextureImporterFormat.DXT1, true);
        var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../..", "Bundles"));
        Directory.CreateDirectory(output);
        var mapping = new AssetBundleBuild { assetBundleName = "large-textures.bundle", assetNames = new[] { rgba, bc1 } };
        if (BuildPipeline.BuildAssetBundles(output, new[] { mapping },
            BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode,
            BuildTarget.StandaloneWindows64) == null)
            throw new System.InvalidOperationException("Unity failed to build the large texture fixture.");
    }

    private static string SaveTexture(string name, int size, TextureImporterFormat format, bool srgb)
    {
        var path = $"Assets/{name}.png";
        var texture = new Texture2D(size, size, TextureFormat.RGBA32, false, !srgb);
        var pixels = texture.GetRawTextureData<Color32>();
        for (var y = 0; y < size; y++)
        {
            var row = y * size;
            var alpha = srgb ? (byte)255 : y < size / 2 ? (byte)85 : (byte)170;
            for (var x = 0; x < size; x++)
            {
                pixels[row + x] = new Color32(y < size / 2 ? (byte)255 : (byte)0,
                    x < size / 2 ? (byte)255 : (byte)0, 0, alpha);
            }
        }
        texture.Apply();
        File.WriteAllBytes(path, texture.EncodeToPNG());
        Object.DestroyImmediate(texture);
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
        var importer = (TextureImporter)AssetImporter.GetAtPath(path);
        importer.mipmapEnabled = true;
        importer.streamingMipmaps = true;
        importer.sRGBTexture = srgb;
        importer.alphaSource = srgb ? TextureImporterAlphaSource.None : TextureImporterAlphaSource.FromInput;
        importer.SetPlatformTextureSettings(new TextureImporterPlatformSettings
        {
            name = "Standalone",
            overridden = true,
            maxTextureSize = size,
            format = format,
        });
        importer.SaveAndReimport();
        return path;
    }
}
