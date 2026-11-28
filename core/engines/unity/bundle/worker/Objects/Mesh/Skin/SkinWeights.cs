using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Mesh.Skin;

internal sealed record SkinWeights(ushort[] Joints, float[] Weights, int MaxInfluences)
{
    public const int Limit = 8;

    public static SkinWeights Read(AssetTypeValueField mesh, VertexBuffer vertices, int jointCount)
    {
        var variable = mesh["m_VariableBoneCountWeights.m_Data.Array"].Children;
        var count = vertices.Count;
        var hasVariable = variable.Count > 0;
        if (hasVariable && (variable.Count > (Limit + 1) * count + 1 || variable.Count < 2 * count + 1 ||
            variable[0].AsUInt != count + 1 || variable[count].AsUInt != variable.Count))
            throw new BundleException("unity-bundle-skin-weight-layout");
        if (!hasVariable && (vertices.Weights == null || vertices.Joints == null))
            throw new BundleException("unity-bundle-skin-weight-layout");

        var joints = new ushort[count * Limit];
        var weights = new float[count * Limit];
        var maximum = 0;
        Span<ushort> seen = stackalloc ushort[Limit];
        for (var vertex = 0; vertex < count; vertex++)
        {
            var start = hasVariable ? variable[vertex].AsUInt : (uint)(vertex * vertices.WeightComponents);
            var end = hasVariable ? variable[vertex + 1].AsUInt : start + (uint)vertices.WeightComponents;
            if (end <= start || (hasVariable && (start < count + 1 || end > variable.Count)))
                throw new BundleException("unity-bundle-skin-weight-layout");
            if (end - start > Limit) throw new BundleException("unity-bundle-skin-influence-limit");
            var active = 0;
            var sum = 0f;
            var offset = vertex * Limit;
            for (var influence = start; influence < end; influence++)
            {
                var packed = hasVariable ? variable[(int)influence].AsUInt : 0;
                var joint = hasVariable ? (ushort)(packed & 0xffff) : vertices.Joints![(int)influence];
                var weight = hasVariable ? (packed >> 16) / 65535f : vertices.Weights![(int)influence];
                if (weight is < 0 or > 1 || !float.IsFinite(weight))
                    throw new BundleException("unity-bundle-skin-weight-value");
                if (weight == 0) continue;
                if (joint >= jointCount || seen[..active].Contains(joint))
                    throw new BundleException("unity-bundle-skin-joint");
                seen[active] = joint;
                joints[offset + active] = joint;
                weights[offset + active++] = weight;
                sum += weight;
            }
            if (active == 0 || MathF.Abs(sum - 1) > .02f)
                throw new BundleException("unity-bundle-skin-weight-value");
            for (var index = 0; index < active; index++) weights[offset + index] /= sum;
            maximum = Math.Max(maximum, active);
        }
        return new SkinWeights(joints, weights, maximum);
    }
}
