using AssetViewer.Formats;
using AssetViewer.UnityBundle.Objects.Resources;

namespace AssetViewer.UnityBundle.Objects.Textures;

internal sealed class TextureRows(int width, int height, string encoding, ReadOnlyMemory<byte> inline, ResourceSlice? external)
{
    public void Write(Stream target)
    {
        if (encoding == "rgba32")
        {
            var stride = width * 4;
            var row = new byte[stride];
            for (var y = 0; y < height; y++)
            {
                Read(y * stride, row);
                target.Write(row);
            }
            return;
        }

        const int blockRows = 4;
        var encoded = new byte[BlockCompression.Size(width, blockRows, encoding is "dxt5" or "bc5" or "bc7")];
        var rgba = new byte[width * blockRows * 4];
        var bc7 = encoding == "bc7" ? Bc7Texture.SequentialDecoder() : null;
        for (var y = 0; y < height; y += blockRows)
        {
            Read(y / blockRows * encoded.Length, encoded);
            var rows = Math.Min(blockRows, height - y);
            switch (encoding)
            {
                case "dxt1":
                case "dxt5":
                    BlockCompression.Decode(encoded, rgba, width, rows, encoding == "dxt5");
                    break;
                case "bc4":
                case "bc5":
                    BlockCompression.DecodeChannels(encoded, rgba, width, rows, encoding == "bc5", false);
                    break;
                case "bc7":
                    if (!Bc7Texture.DecodeRows(bc7!, encoded, rgba, width, rows))
                        throw new BundleException("unity-bundle-texture-bc7-mode");
                    break;
            }
            target.Write(rgba.AsSpan(0, rows * width * 4));
        }
    }

    private void Read(int offset, Span<byte> buffer)
    {
        if (external is { } resource) resource.Read(offset, buffer);
        else inline.Span.Slice(offset, buffer.Length).CopyTo(buffer);
    }
}
