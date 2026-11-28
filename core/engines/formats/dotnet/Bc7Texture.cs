using System.Runtime.InteropServices;
using BCnEncoder.Decoder;
using BCnEncoder.Shared;

namespace AssetViewer.Formats;

internal static class Bc7Texture
{
    private const int BlockPixels = 4;
    private const int BlockBytes = 16;

    public static byte[]? Decode(ReadOnlySpan<byte> input, int width, int height)
    {
        if (input.Length != BlockCompression.Size(width, height, true))
            return null;
        var decoder = SequentialDecoder();
        var encodedRow = new byte[BlockCompression.Size(width, BlockPixels, true)];
        var rgba = new byte[width * height * 4];
        for (var y = 0; y < height; y += BlockPixels)
        {
            input.Slice(y / BlockPixels * encodedRow.Length, encodedRow.Length).CopyTo(encodedRow);
            var rows = Math.Min(BlockPixels, height - y);
            if (!DecodeRows(decoder, encodedRow, rgba.AsSpan(y * width * 4), width, rows)) return null;
        }
        return rgba;
    }

    public static BcDecoder SequentialDecoder()
    {
        var decoder = new BcDecoder();
        decoder.Options.IsParallel = false;
        return decoder;
    }

    public static bool DecodeRows(BcDecoder decoder, byte[] input, Span<byte> output, int width, int rows)
    {
        for (var offset = 0; offset < input.Length; offset += BlockBytes)
            if (input[offset] == 0) return false;

        var pixels = decoder.DecodeRaw(input, width, rows, CompressionFormat.Bc7);
        MemoryMarshal.AsBytes(pixels.AsSpan()).CopyTo(output);
        return true;
    }
}
