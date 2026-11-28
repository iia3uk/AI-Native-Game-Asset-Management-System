using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal sealed record ClipTrack(string Property, string? Path, uint? PathHash, string Interpolation, float[] Times, float[] Values)
{
    public int Dimension => Property == "rotation" ? 4 : 3;

    public static float Number(AssetTypeValueField field)
    {
        var value = field.AsFloat;
        if (field.IsDummy || !float.IsFinite(value) || MathF.Abs(value) > 1e8f)
            throw new BundleException("unity-bundle-animation-value");
        return value;
    }

    public static void Reflect(string property, Span<float> vector)
    {
        if (property == "translation") vector[2] = -vector[2];
        if (property == "rotation")
        {
            vector[0] = -vector[0];
            vector[1] = -vector[1];
        }
    }

    public static void Rotation(Span<float> value, ReadOnlySpan<float> previous)
    {
        var length = MathF.Sqrt(Dot(value, value));
        if (MathF.Abs(length - 1) > .005f || (!previous.IsEmpty && Dot(value, previous) < 0))
            throw new BundleException("unity-bundle-animation-quaternion");
        for (var index = 0; index < 4; index++) value[index] /= length;
    }

    private static float Dot(ReadOnlySpan<float> a, ReadOnlySpan<float> b) =>
        a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}
