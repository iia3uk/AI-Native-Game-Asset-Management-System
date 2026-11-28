using System.Text.Json;
using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal sealed record DecodedClip(string Name, float Duration, ClipTrack[] Tracks, string Layout)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };
    public int Keys => Tracks.Sum(track => track.Times.Length);

    public Product ToProduct(bool inspectOnly)
    {
        var bytes = inspectOnly ? [] : JsonSerializer.SerializeToUtf8Bytes(new
        {
            version = 1, coordinateSystem = "gltf", Name, Duration, Layout,
            tracks = Tracks.Select(track => new { track.Path, track.PathHash, track.Property, track.Interpolation, track.Times, track.Values }),
        }, Json);
        if (bytes.Length > 8L << 20) throw new BundleException("unity-bundle-animation-limit");
        return new Product(Name, "clip", bytes, Animation: new AnimationSummary(Duration, Tracks.Length, Keys, Layout));
    }
}

internal static class AnimationClipReader
{
    public const int TrackLimit = 256;
    public const int KeyLimit = 4096;
    public const int TotalKeyLimit = 32768;
    public const float DurationLimit = 600;

    public static DecodedClip Read(AssetTypeValueField clip)
    {
        if (new[] { "m_CompressedRotationCurves", "m_EulerCurves", "m_FloatCurves", "m_PPtrCurves" }
                .Any(field => clip[field + ".Array"].Children.Count != 0) ||
            (!clip["m_Compressed"].IsDummy && clip["m_Compressed"].AsBool))
            throw new BundleException("unity-bundle-animation-layout");
        var name = clip["m_Name"].AsString;
        if (name.Length > 160) name = name[..160];
        var layout = "named";
        var tracks = NamedCurves.Read(clip);
        float duration;
        var muscleSize = clip["m_MuscleClipSize"];
        if (tracks.Length > 0)
        {
            if (!muscleSize.IsDummy && muscleSize.AsUInt != 0)
                throw new BundleException("unity-bundle-animation-layout");
            duration = tracks.Max(track => track.Times[^1]);
        }
        else if (!muscleSize.IsDummy && muscleSize.AsUInt != 0 && !clip["m_Legacy"].AsBool &&
            !clip["m_HasGenericRootTransform"].AsBool && !clip["m_HasMotionFloatCurves"].AsBool)
        {
            layout = "generic";
            tracks = HashedCurves.Read(clip, out duration);
        }
        else throw new BundleException("unity-bundle-animation-layout");
        if (duration is <= 0 or > DurationLimit || tracks.Sum(track => track.Times.Length) > TotalKeyLimit)
            throw new BundleException("unity-bundle-animation-limit");
        return new DecodedClip(name, duration, tracks, layout);
    }
}
