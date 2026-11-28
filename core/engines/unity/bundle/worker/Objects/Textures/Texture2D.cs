using AssetsTools.NET;
using AssetViewer.Formats;
using AssetViewer.UnityBundle.Objects.Resources;

namespace AssetViewer.UnityBundle.Objects.Textures;

internal sealed record TextureInput(string Name, int Width, int Height, int Dimension, int Count, int Format, int? ColorSpace,
    ReadOnlyMemory<byte> Pixels, ResourceReference? External, TextureSampling? Sampler = null);
internal sealed record TextureSource(Product Metadata, TextureRows Rows);

internal static class Texture2D
{
    public const int MaximumDimension = 8192;

    public static Product Read(AssetTypeValueField field, string member, SerializedResources resources, bool inspectOnly,
        long outputLimit) => Decode(Open(field, member, resources), inspectOnly, outputLimit);

    public static Product Read(TextureInput input, string member, SerializedResources resources, bool inspectOnly,
        long outputLimit) => Decode(Open(input, member, resources), inspectOnly, outputLimit);

    public static TextureSource Open(AssetTypeValueField field, string member, SerializedResources resources)
    {
        var pixels = field["image data"].AsByteArray;
        var stream = field["m_StreamData"];
        var source = pixels.Length == 0 && !stream.IsDummy && stream["size"].AsUInt != 0
            ? new ResourceReference(stream["path"].AsString, stream["offset"].AsULong, stream["size"].AsUInt)
            : (ResourceReference?)null;
        var colorSpace = field["m_ColorSpace"];
        return Open(new TextureInput(field["m_Name"].AsString, field["m_Width"].AsInt, field["m_Height"].AsInt,
            field["m_TextureDimension"].AsInt, field["m_ImageCount"].AsInt, field["m_TextureFormat"].AsInt,
            colorSpace.IsDummy ? null : colorSpace.AsInt, pixels, source, Sampler(field)), member, resources);
    }

    private static TextureSource Open(TextureInput input, string member, SerializedResources resources)
    {
        var width = input.Width;
        var height = input.Height;
        if (width < 1 || height < 1 || input.Dimension != 2 || input.Count != 1)
            throw new BundleException("unity-bundle-texture-shape");
        if (width > MaximumDimension || height > MaximumDimension)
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
        return new TextureSource(product, new TextureRows(width, height, encoding, inline, external));
    }

    private static Product Decode(TextureSource source, bool inspectOnly, long outputLimit)
    {
        if (inspectOnly) return source.Metadata;
        var size = source.Rows.Width * source.Rows.Height * 4;
        if (size > outputLimit) throw new BundleException("unity-bundle-output-limit");
        return source.Metadata with { Streamed = new StreamedProduct(size, source.Rows.Write) };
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
}
