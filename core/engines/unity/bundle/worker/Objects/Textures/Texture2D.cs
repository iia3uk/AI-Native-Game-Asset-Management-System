using AssetsTools.NET;
using AssetViewer.Formats;
using AssetViewer.UnityBundle.Objects.Resources;

namespace AssetViewer.UnityBundle.Objects.Textures;

internal sealed record TextureInput(string Name, int Width, int Height, int Dimension, int Count, int Format, int? ColorSpace,
    ReadOnlyMemory<byte> Pixels, ResourceReference? External, TextureSampling? Sampler = null);

internal static class Texture2D
{
    public static Product Read(AssetTypeValueField field, string member, SerializedResources resources, bool inspectOnly,
        long outputLimit, bool streamRows = false)
    {
        var pixels = field["image data"].AsByteArray;
        var stream = field["m_StreamData"];
        var source = pixels.Length == 0 && !stream.IsDummy && stream["size"].AsUInt != 0
            ? new ResourceReference(stream["path"].AsString, stream["offset"].AsULong, stream["size"].AsUInt)
            : (ResourceReference?)null;
        var colorSpace = field["m_ColorSpace"];
        return Read(new TextureInput(field["m_Name"].AsString, field["m_Width"].AsInt, field["m_Height"].AsInt,
            field["m_TextureDimension"].AsInt, field["m_ImageCount"].AsInt, field["m_TextureFormat"].AsInt,
            colorSpace.IsDummy ? null : colorSpace.AsInt, pixels, source, Sampler(field)), member, resources, inspectOnly, outputLimit, streamRows);
    }

    public static Product Read(TextureInput input, string member, SerializedResources resources, bool inspectOnly,
        long outputLimit, bool streamRows)
    {
        var width = input.Width;
        var height = input.Height;
        if (width < 1 || height < 1 || input.Dimension != 2 || input.Count != 1)
            throw new BundleException("unity-bundle-texture-shape");
        var dimensionLimit = streamRows ? 8192 : 2048;
        if (width > dimensionLimit || height > dimensionLimit)
            throw new BundleException("unity-bundle-texture-dimensions");

        // Serialized values are assigned by UnityEngine.TextureFormat.
        var encoding = input.Format switch
        {
            4 => "rgba32",
            10 => "dxt1",
            12 => "dxt5",
            25 => "bc7",
            26 => "bc4",
            27 => "bc5",
            _ => throw new BundleException("unity-bundle-texture-format"),
        };
        var pixelBytes = width * height * 4;
        if (!inspectOnly && pixelBytes > outputLimit)
            throw new BundleException("unity-bundle-output-limit");
        var length = encoding == "rgba32" ? pixelBytes :
            BlockCompression.Size(width, height, encoding is "dxt5" or "bc5" or "bc7");
        var inline = input.Pixels;
        ResourceSlice? external = null;
        var storage = "inline";
        if (inline.IsEmpty && input.External is { Size: > 0 } source)
        {
            storage = resources.TextureStorage;
            external = resources.ResolveTexture(member, source, length);
        }
        else if (inline.Length < length) throw new BundleException("unity-bundle-texture-size");
        var colorSpace = encoding is "bc4" or "bc5" ? "linear" : input.ColorSpace switch
        {
            0 => "linear",
            1 => "srgb",
            _ => null,
        };
        var name = input.Name;
        var product = new Product(name.Length > 160 ? name[..160] : name, "rgba", [], Width: width, Height: height,
            TextureEncoding: encoding, TextureStorage: storage, TextureColorSpace: colorSpace, Sampler: input.Sampler);
        if (inspectOnly) return product;
        if (streamRows)
        {
            var rows = new TextureRows(width, height, encoding, inline, external);
            return product with { Streamed = new StreamedProduct(pixelBytes, rows.Write) };
        }
        var bytes = external.HasValue ? new byte[length] : inline[..length].ToArray();
        external?.Read(0, bytes);
        return product with { Bytes = Expand(bytes, width, height, encoding) };
    }

    private static TextureSampling? Sampler(AssetTypeValueField field)
    {
        var settings = field["m_TextureSettings"];
        var filter = settings["m_FilterMode"];
        var wrapU = settings["m_WrapU"];
        var wrapV = settings["m_WrapV"];
        var aniso = settings["m_Aniso"];
        var mips = field["m_MipCount"];
        if (filter.IsDummy || wrapU.IsDummy || wrapV.IsDummy || aniso.IsDummy || mips.IsDummy ||
            filter.AsInt is < 0 or > 2 || wrapU.AsInt is < 0 or > 3 || wrapV.AsInt is < 0 or > 3 ||
            aniso.AsInt is < 0 or > 16 || mips.AsInt is < 1 or > 32) return null;
        return new TextureSampling(filter.AsInt, wrapU.AsInt, wrapV.AsInt, aniso.AsInt, mips.AsInt > 1);
    }

    private static byte[] Expand(byte[] bytes, int width, int height, string encoding) => encoding switch
    {
        "dxt1" => BlockCompression.Decode(bytes, width, height, false),
        "dxt5" => BlockCompression.Decode(bytes, width, height, true),
        "bc4" => BlockCompression.DecodeChannels(bytes, width, height, false, false),
        "bc5" => BlockCompression.DecodeChannels(bytes, width, height, true, false),
        "bc7" => Bc7Texture.Decode(bytes, width, height) ?? throw new BundleException("unity-bundle-texture-bc7-mode"),
        _ => bytes,
    };
}
