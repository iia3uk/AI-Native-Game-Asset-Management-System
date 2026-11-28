using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Mesh;

internal sealed record VertexBuffer(int Count, Dictionary<string, float[]> Attributes,
    float[]? Weights, ushort[]? Joints, int WeightComponents);

internal static class VertexBufferReader
{
    public static VertexBuffer Read(AssetTypeValueField vertexData, bool modern)
    {
        if (vertexData["m_VertexCount"].AsUInt is < 3 or > 200000)
            throw new BundleException("unity-bundle-mesh-vertex-limit");
        var count = vertexData["m_VertexCount"].AsInt;
        var bytes = vertexData["m_DataSize"].AsByteArray;
        var streams = VertexLayout.Read(vertexData, count, bytes.Length, modern);
        var attributes = new Dictionary<string, float[]>();
        float[]? weights = null;
        ushort[]? joints = null;
        var weightComponents = 0;
        foreach (var stream in streams)
        {
            foreach (var channel in stream.Channels)
            {
                if (channel.Attribute == 13)
                {
                    joints = new ushort[count * channel.Dimension];
                    for (var vertex = 0; vertex < count; vertex++)
                    {
                        var start = stream.Start + vertex * stream.Stride + channel.Offset;
                        for (var axis = 0; axis < channel.Dimension; axis++)
                            joints[vertex * channel.Dimension + axis] = channel.Joint(bytes.AsSpan(start + axis * channel.ComponentSize,
                                channel.ComponentSize));
                    }
                    continue;
                }
                var values = Values(bytes, count, stream, channel);
                if (channel.Attribute == 12)
                {
                    weights = values;
                    weightComponents = channel.Dimension;
                }
                else attributes.Add(Semantic(channel.Attribute), values);
            }
        }
        if ((weights == null) != (joints == null) || (joints != null && joints.Length != weights!.Length))
            throw new BundleException("unity-bundle-skin-vertex-layout");
        return new VertexBuffer(count, attributes, weights, joints, weightComponents);
    }

    private static string Semantic(int attribute) => attribute switch
    {
        0 => "POSITION", 1 => "NORMAL", 2 => "TANGENT", 3 => "COLOR_0", _ => $"TEXCOORD_{attribute - 4}",
    };

    private static float[] Values(byte[] bytes, int count, VertexStream stream, VertexChannel channel)
    {
        var values = new float[count * channel.Dimension];
        for (var vertex = 0; vertex < count; vertex++)
        {
            var start = stream.Start + vertex * stream.Stride + channel.Offset;
            var position = vertex * channel.Dimension;
            for (var axis = 0; axis < channel.Dimension; axis++)
            {
                var value = channel.Value(bytes.AsSpan(start + axis * channel.ComponentSize, channel.ComponentSize));
                if (!float.IsFinite(value) || MathF.Abs(value) > 1e8f || (channel.Attribute == 3 && value is < 0 or > 1))
                    throw new BundleException("unity-bundle-mesh-vertex-value");
                values[position + axis] = value;
            }
            var vector = values.AsSpan(position, channel.Dimension);
            if (channel.Attribute is >= 4 and <= 11) vector[1] = 1 - vector[1];
            if (channel.Attribute is 0 or 1 or 2) vector[2] = -vector[2];
            if (channel.Attribute is not (1 or 2)) continue;
            var length = MathF.Sqrt(vector[0] * vector[0] + vector[1] * vector[1] + vector[2] * vector[2]);
            if (channel.Attribute == 2 && (length < 1e-6f || vector[3] is not (-1 or 1)))
                throw new BundleException("unity-bundle-mesh-tangent");
            if (length < 1e-6f) throw new BundleException("unity-bundle-mesh-normal");
            for (var axis = 0; axis < 3; axis++) vector[axis] /= length;
        }
        return values;
    }
}
