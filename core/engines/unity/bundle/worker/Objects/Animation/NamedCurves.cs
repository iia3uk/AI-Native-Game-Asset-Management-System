using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal static class NamedCurves
{
    public static ClipTrack[] Read(AssetTypeValueField clip)
    {
        var tracks = new List<ClipTrack>();
        var targets = new HashSet<(string Path, string Property)>();
        foreach (var (field, property) in new[] { ("m_PositionCurves", "translation"), ("m_RotationCurves", "rotation"),
            ("m_ScaleCurves", "scale") })
        {
            var curves = clip[field + ".Array"].Children;
            if (curves.Count > AnimationClipReader.TrackLimit - tracks.Count)
                throw new BundleException("unity-bundle-animation-limit");
            foreach (var curve in curves)
            {
                var path = curve["path"].AsString;
                if (path.Length > 1024 || path.Any(char.IsControl) ||
                    (path.Length != 0 && path.Split('/').Any(part => string.IsNullOrEmpty(part))) ||
                    !targets.Add((path, property)))
                    throw new BundleException("unity-bundle-animation-path");
                tracks.Add(Curve(curve["curve"], path, property));
            }
        }
        return tracks.ToArray();
    }

    private static ClipTrack Curve(AssetTypeValueField curve, string path, string property)
    {
        var keys = curve["m_Curve.Array"].Children;
        if (keys.Count is < 1 or > AnimationClipReader.KeyLimit ||
            curve["m_PreInfinity"].AsInt != 2 || curve["m_PostInfinity"].AsInt != 2)
            throw new BundleException("unity-bundle-animation-curve");
        var axes = property == "rotation" ? "xyzw" : "xyz";
        var dim = axes.Length;
        var times = new float[keys.Count];
        var samples = new float[keys.Count * dim * 3];
        var steps = false;
        var smooth = false;
        for (var index = 0; index < keys.Count; index++)
        {
            var key = keys[index];
            var time = ClipTrack.Number(key["time"]);
            if (time < 0 || time > AnimationClipReader.DurationLimit || (index != 0 && time <= times[index - 1]) ||
                (!key["weightedMode"].IsDummy && key["weightedMode"].AsInt != 0))
                throw new BundleException("unity-bundle-animation-curve");
            times[index] = time;
            ReadVector(key["value"], Offset(index, 1), false);
            if (index > 0) ReadVector(key["inSlope"], Offset(index, 0), true);
            if (index < keys.Count - 1) ReadVector(key["outSlope"], Offset(index, 2), true);
            if (property == "rotation")
                ClipTrack.Rotation(Offset(index, 1), index > 0 ? Offset(index - 1, 1) : ReadOnlySpan<float>.Empty);
        }
        for (var index = 0; index < keys.Count - 1; index++)
        {
            var start = Offset(index, 1);
            var end = Offset(index + 1, 1);
            var outgoing = Offset(index, 2);
            var incoming = Offset(index + 1, 0);
            var segmentStep = false;
            var segmentSmooth = false;
            for (var axis = 0; axis < dim; axis++)
            {
                if (float.IsInfinity(outgoing[axis]) || float.IsInfinity(incoming[axis])) segmentStep = true;
                else if (outgoing[axis] != 0 || incoming[axis] != 0 || start[axis] != end[axis]) segmentSmooth = true;
            }
            steps |= segmentStep;
            smooth |= segmentSmooth;
        }
        if (steps && (smooth || property == "rotation"))
            throw new BundleException("unity-bundle-animation-interpolation");
        var interpolation = steps ? "STEP" : keys.Count == 1 ? "LINEAR" : "CUBICSPLINE";
        if (interpolation != "CUBICSPLINE")
        {
            var values = new float[keys.Count * dim];
            for (var index = 0; index < keys.Count; index++) Offset(index, 1).CopyTo(values.AsSpan(index * dim, dim));
            return new ClipTrack(property, path, null, interpolation, times, values);
        }
        return new ClipTrack(property, path, null, interpolation, times, samples);

        Span<float> Offset(int key, int part) => samples.AsSpan((key * 3 + part) * dim, dim);

        void ReadVector(AssetTypeValueField vector, Span<float> result, bool slope)
        {
            for (var axis = 0; axis < dim; axis++)
            {
                var component = vector[axes[axis].ToString()];
                result[axis] = slope && !component.IsDummy && float.IsPositiveInfinity(component.AsFloat)
                    ? component.AsFloat : ClipTrack.Number(component);
            }
            ClipTrack.Reflect(property, result);
        }
    }
}
