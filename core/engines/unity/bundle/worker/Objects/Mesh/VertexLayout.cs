using System.Buffers.Binary;
using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Mesh;

internal readonly record struct VertexChannel(int Attribute, int Stream, int Offset, int Format, int Dimension)
{
    public int ComponentSize => Format switch
    {
        0 or 10 => 4,
        1 or 4 or 5 or 8 => 2,
        2 or 3 or 6 => 1,
        _ => throw new BundleException("unity-bundle-mesh-vertex-format"),
    };

    public int End => Offset + Dimension * ComponentSize;

    public float Value(ReadOnlySpan<byte> bytes) => Format switch
    {
        0 => BinaryPrimitives.ReadSingleLittleEndian(bytes),
        1 => (float)BinaryPrimitives.ReadHalfLittleEndian(bytes),
        2 => bytes[0] / 255f,
        3 => Math.Max(-1, (sbyte)bytes[0] / 127f),
        4 => BinaryPrimitives.ReadUInt16LittleEndian(bytes) / 65535f,
        5 => Math.Max(-1, BinaryPrimitives.ReadInt16LittleEndian(bytes) / 32767f),
        _ => throw new BundleException("unity-bundle-mesh-vertex-format"),
    };

    public ushort Joint(ReadOnlySpan<byte> bytes)
    {
        var index = Format switch
        {
            6 => bytes[0],
            8 => BinaryPrimitives.ReadUInt16LittleEndian(bytes),
            10 => BinaryPrimitives.ReadUInt32LittleEndian(bytes),
            _ => throw new BundleException("unity-bundle-skin-joint-format"),
        };
        if (index > ushort.MaxValue) throw new BundleException("unity-bundle-skin-joint");
        return (ushort)index;
    }
}

internal sealed record VertexStream(int Start, int Stride, VertexChannel[] Channels);

internal static class VertexLayout
{
    public static IReadOnlyList<VertexStream> Read(AssetTypeValueField vertexData, int vertices, int bytes, bool modern)
    {
        var entries = vertexData["m_Channels.Array"].Children;
        if (entries.Count is < 1 or > 14) throw new BundleException("unity-bundle-mesh-vertex-layout");
        var channels = new List<VertexChannel>();
        foreach (var (entry, index) in entries.Select((entry, index) => (entry, index)))
        {
            var dimension = entry["dimension"].AsByte;
            if (dimension == 0) continue;
            var channel = new VertexChannel(index, entry["stream"].AsByte, entry["offset"].AsByte,
                entry["format"].AsByte, dimension);
            if (channel.Stream >= 4 || (!modern && (channel.Stream != 0 || channel.Format != 0)) ||
                !Supported(channel))
                throw new BundleException("unity-bundle-mesh-vertex-layout");
            channels.Add(channel);
        }
        if (channels.Count == 0 || channels[0].Attribute != 0) throw new BundleException("unity-bundle-mesh-vertex-layout");
        var streams = new List<VertexStream>();
        var lastStream = channels.Max(channel => channel.Stream);
        var start = 0;
        var nextStream = 0;
        foreach (var stream in channels.GroupBy(channel => channel.Stream).OrderBy(group => group.Key))
        {
            if (stream.Key != nextStream++) throw new BundleException("unity-bundle-mesh-vertex-layout");
            var ordered = stream.OrderBy(channel => channel.Offset).ToArray();
            var stride = 0;
            foreach (var channel in ordered)
            {
                if (channel.Offset != stride) throw new BundleException("unity-bundle-mesh-vertex-layout");
                stride = channel.End;
            }
            if (stride == 0 || stride > 256 || stride * vertices > bytes - start)
                throw new BundleException("unity-bundle-mesh-vertex-layout");
            streams.Add(new VertexStream(start, stride, ordered));
            start += stride * vertices;
            if (stream.Key < lastStream) start = (start + 15) & ~15;
        }
        if (bytes - start > 15) throw new BundleException("unity-bundle-mesh-vertex-layout");
        return streams;
    }

    private static bool Supported(VertexChannel channel) => channel.Attribute switch
    {
        0 => channel.Dimension == 3 && channel.Format is 0 or 1,
        1 => channel.Dimension == 3 && channel.Format is 0 or 1 or 3 or 5,
        2 => channel.Dimension == 4 && channel.Format is 0 or 1 or 3 or 5,
        3 => channel.Dimension is 3 or 4 && channel.Format is 0 or 1 or 2 or 4,
        12 => channel.Dimension is >= 1 and <= 4 && channel.Format is 0 or 1 or 2 or 4,
        13 => channel.Dimension is >= 1 and <= 4 && channel.Format is 6 or 8 or 10,
        _ => channel.Dimension == 2 && channel.Format is 0 or 1 or 2 or 4,
    };
}
