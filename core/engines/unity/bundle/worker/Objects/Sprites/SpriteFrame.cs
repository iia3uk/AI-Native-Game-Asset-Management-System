using System.Runtime.InteropServices;
using AssetsTools.NET;
using AssetViewer.UnityBundle.Objects.Textures;

namespace AssetViewer.UnityBundle.Objects.Sprites;

internal readonly record struct SpriteFrame(int X, int Y, int CropWidth, int CropHeight,
    int Width, int Height, int OffsetX, int OffsetY, int Rotation)
{
    private const string RectIssue = "unity-bundle-sprite-rect";

    public static SpriteFrame Read(AssetTypeValueField sprite, AssetTypeValueField render, bool packed)
    {
        var settings = render["settingsRaw"];
        if (settings.IsDummy) throw new BundleException("unity-bundle-sprite-packing");
        var flags = settings.AsUInt;
        var rotation = packed ? (int)(flags >> 2 & 0xf) : 0;
        const uint ancillaryMask = 0xc40;
        var packing = flags & ~ancillaryMask;
        var expected = packed ? 3u | (uint)rotation << 2 : 0u;
        if ((flags & ancillaryMask) is not (0 or 0x40 or 0xc00 or 0xc40) || packing != expected || rotation > 3)
            throw new BundleException("unity-bundle-sprite-packing");

        var rect = render["textureRect"];
        var x = Coordinate(rect["x"]);
        var y = Coordinate(rect["y"]);
        var cropWidth = Coordinate(rect["width"]);
        var cropHeight = Coordinate(rect["height"]);
        if (cropWidth == 0 || cropHeight == 0) throw new BundleException(RectIssue);
        if (!packed) return new SpriteFrame(x, y, cropWidth, cropHeight, cropWidth, cropHeight, 0, 0, 0);

        var scale = render["downscaleMultiplier"];
        if (scale.IsDummy || scale.AsFloat != 1) throw new BundleException("unity-bundle-sprite-atlas-variant");
        var frame = sprite["m_Rect"];
        var width = Coordinate(frame["width"]);
        var height = Coordinate(frame["height"]);
        var offset = render["textureRectOffset"];
        var offsetX = Coordinate(offset["x"]);
        var offsetY = Coordinate(offset["y"]);
        if (offsetX + cropWidth > width || offsetY + cropHeight > height)
            throw new BundleException(RectIssue);
        return new SpriteFrame(x, y, cropWidth, cropHeight, width, height, offsetX, offsetY, rotation);
    }

    public void CheckBounds(int textureWidth, int textureHeight)
    {
        if (X + CropWidth > textureWidth || Y + CropHeight > textureHeight)
            throw new BundleException(RectIssue);
    }

    public void Write(TextureRows texture, Stream target)
    {
        var readRow = texture.ReadColumns(X, CropWidth);
        var scanline = new byte[Width * 4];
        var region = scanline.AsSpan(OffsetX * 4, CropWidth * 4);
        var flipX = (Rotation & 1) != 0;
        var flipY = (Rotation & 2) != 0;
        for (var row = 0; row < Height; row++)
        {
            var cropRow = row - OffsetY;
            if (cropRow >= 0 && cropRow < CropHeight)
            {
                readRow(Y + (flipY ? CropHeight - 1 - cropRow : cropRow), region);
                if (flipX) MemoryMarshal.Cast<byte, uint>(region).Reverse();
            }
            else region.Clear();
            target.Write(scanline);
        }
    }

    private static int Coordinate(AssetTypeValueField field)
    {
        if (field.IsDummy) throw new BundleException(RectIssue);
        var value = field.AsFloat;
        if (!float.IsFinite(value) || value < 0 || value > Texture2D.MaximumDimension || value != MathF.Truncate(value))
            throw new BundleException(RectIssue);
        return (int)value;
    }
}
