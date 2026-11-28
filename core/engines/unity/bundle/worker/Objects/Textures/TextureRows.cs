using BCnEncoder.Decoder;
using AssetViewer.Formats;
using AssetViewer.UnityBundle.Objects.Resources;

namespace AssetViewer.UnityBundle.Objects.Textures;

internal delegate void ReadTextureRow(int y, Span<byte> pixels);

internal sealed class TextureRows(int width, int height, string encoding, ReadOnlyMemory<byte> inline, ResourceSlice? external)
{
    public int Width => width;
    public int Height => height;

    public void Write(Stream target)
    {
        var readRow = ReadColumns(0, width);
        var row = new byte[width * 4];
        for (var y = 0; y < height; y++)
        {
            readRow(y, row);
            target.Write(row);
        }
    }

    public ReadTextureRow ReadColumns(int start, int columns)
    {
        if (encoding == "rgba32")
            return (y, pixels) => Read((y * width + start) * 4, pixels);

        const int blockSide = 4;
        var firstBlock = start / blockSide;
        var alignedLeft = firstBlock * blockSide;
        var lastBlock = (start + columns - 1) / blockSide;
        var stripWidth = Math.Min(width - alignedLeft, (lastBlock - firstBlock + 1) * blockSide);
        var blockBytes = encoding is "dxt5" or "bc5" or "bc7" ? 16 : 8;
        var sourceStride = ((width + blockSide - 1) / blockSide) * blockBytes;
        var encoded = new byte[(lastBlock - firstBlock + 1) * blockBytes];
        var rgba = new byte[stripWidth * blockSide * 4];
        var bc7 = encoding == "bc7" ? Bc7Texture.SequentialDecoder() : null;
        var previous = -1;
        return (y, pixels) =>
        {
            var blockY = y / blockSide;
            if (previous != blockY)
            {
                Read(blockY * sourceStride + firstBlock * blockBytes, encoded);
                DecodeStrip(encoded, rgba, stripWidth, Math.Min(blockSide, height - blockY * blockSide), bc7);
                previous = blockY;
            }
            rgba.AsSpan((y % blockSide * stripWidth + start - alignedLeft) * 4, columns * 4).CopyTo(pixels);
        };
    }

    private void DecodeStrip(byte[] encoded, byte[] rgba, int columns, int rows, BcDecoder? bc7)
    {
        switch (encoding)
        {
            case "dxt1":
            case "dxt5":
                BlockCompression.Decode(encoded, rgba, columns, rows, encoding == "dxt5");
                break;
            case "bc4":
            case "bc5":
                BlockCompression.DecodeChannels(encoded, rgba, columns, rows, encoding == "bc5", false);
                break;
            case "bc7":
                if (!Bc7Texture.DecodeRows(bc7!, encoded, rgba, columns, rows))
                    throw new BundleException("unity-bundle-texture-bc7-mode");
                break;
        }
    }

    private void Read(int offset, Span<byte> buffer)
    {
        if (external is { } resource) resource.Read(offset, buffer);
        else inline.Span.Slice(offset, buffer.Length).CopyTo(buffer);
    }
}
