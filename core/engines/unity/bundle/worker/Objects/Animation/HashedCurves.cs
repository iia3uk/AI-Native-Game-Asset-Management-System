using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal static class HashedCurves
{
    public static ClipTrack[] Read(AssetTypeValueField clip, out float duration)
    {
        var muscle = clip["m_MuscleClip"];
        var bindings = clip["m_ClipBindingConstant.genericBindings.Array"].Children;
        var start = ClipTrack.Number(muscle["m_StartTime"]);
        duration = ClipTrack.Number(muscle["m_StopTime"]);
        if (bindings.Count is < 1 or > AnimationClipReader.TrackLimit || start != 0 ||
            duration is <= 0 or > AnimationClipReader.DurationLimit)
            throw new BundleException("unity-bundle-animation-stream");
        var fields = new List<(uint Path, string Property, int Dimension)>();
        var used = new HashSet<(uint Path, string Property)>();
        foreach (var binding in bindings)
        {
            if (binding["typeID"].AsInt != 4 || binding["customType"].AsInt != 0 || binding["isPPtrCurve"].AsInt != 0 ||
                (!binding["isIntCurve"].IsDummy && binding["isIntCurve"].AsInt != 0) ||
                binding["script.m_PathID"].AsLong != 0 || binding["script.m_FileID"].AsInt != 0)
                throw new BundleException("unity-bundle-animation-binding");
            var property = binding["attribute"].AsUInt switch
            {
                1 => "translation", 2 => "rotation", 3 => "scale",
                _ => throw new BundleException("unity-bundle-animation-binding"),
            };
            var path = binding["path"].AsUInt;
            if (!used.Add((path, property))) throw new BundleException("unity-bundle-animation-binding");
            fields.Add((path, property, property == "rotation" ? 4 : 3));
        }

        var channels = ScalarCurve.Read(muscle["m_Clip.data"], fields.Sum(field => field.Dimension));
        var tracks = new List<ClipTrack>();
        var offset = 0;
        foreach (var (path, property, dimension) in fields)
        {
            tracks.Add(Combine(path, property, channels.GetRange(offset, dimension), duration));
            offset += dimension;
        }
        return tracks.ToArray();
    }

    private static ClipTrack Combine(uint path, string property, List<ScalarCurve> channels, float duration)
    {
        var times = channels.SelectMany(channel => channel.Keys).Select(key => key.Time)
            .Where(time => time >= 0 && time <= duration).Append(0).Append(duration).Distinct().Order().ToArray();
        if (times.Length > AnimationClipReader.KeyLimit) throw new BundleException("unity-bundle-animation-limit");
        var dim = channels.Count;
        var values = new float[times.Length * dim * 3];
        for (var key = 0; key < times.Length; key++)
        {
            var start = key * dim * 3;
            for (var axis = 0; axis < dim; axis++)
            {
                var (value, incoming, outgoing) = channels[axis].At(times[key]);
                values[start + axis] = key > 0 ? incoming : 0;
                values[start + dim + axis] = value;
                values[start + 2 * dim + axis] = key != times.Length - 1 ? outgoing : 0;
            }
            for (var part = 0; part < 3; part++) ClipTrack.Reflect(property, values.AsSpan(start + part * dim, dim));
            if (property == "rotation")
                ClipTrack.Rotation(values.AsSpan(start + dim, dim),
                    key == 0 ? ReadOnlySpan<float>.Empty : values.AsSpan(start - 2 * dim, dim));
        }
        if (values.Any(value => !float.IsFinite(value) || MathF.Abs(value) > 1e8f))
            throw new BundleException("unity-bundle-animation-value");
        return new ClipTrack(property, null, path, "CUBICSPLINE", times, values);
    }
}
