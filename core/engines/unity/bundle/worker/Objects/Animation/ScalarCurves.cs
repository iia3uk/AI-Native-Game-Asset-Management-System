using AssetsTools.NET;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal readonly record struct ScalarKey(float Time, float Cubic, float Quadratic, float Slope, float Value)
{
    public (float Value, float Slope) At(float time)
    {
        var delta = time - Time;
        return ((((Cubic * delta) + Quadratic) * delta + Slope) * delta + Value,
            ((3 * Cubic * delta + 2 * Quadratic) * delta) + Slope);
    }
}

internal sealed record ScalarCurve(ScalarKey[] Keys)
{
    public (float Value, float In, float Out) At(float time)
    {
        var low = 0;
        var high = Keys.Length;
        while (low < high)
        {
            var mid = (low + high) / 2;
            if (Keys[mid].Time <= time) low = mid + 1;
            else high = mid;
        }
        var index = low - 1;
        if (index < 0) return (Keys[0].Value, 0, 0);
        var key = Keys[index];
        if (time == key.Time)
        {
            var incoming = 0f;
            if (index > 0)
            {
                var previous = Keys[index - 1].At(time);
                if (MathF.Abs(previous.Value - key.Value) > .001f + .0001f * MathF.Abs(key.Value))
                    throw new BundleException("unity-bundle-animation-interpolation");
                incoming = previous.Slope;
            }
            return (key.Value, incoming, index == Keys.Length - 1 ? 0 : key.Slope);
        }
        if (index == Keys.Length - 1) return (key.Value, 0, 0);
        var current = key.At(time);
        return (current.Value, current.Slope, current.Slope);
    }

    public static List<ScalarCurve> Read(AssetTypeValueField clip, int expected)
    {
        var streamed = clip["m_StreamedClip"];
        var dense = clip["m_DenseClip"];
        var constant = clip["m_ConstantClip.data.Array"].Children;
        var streams = streamed["curveCount"].AsInt;
        var denseCount = dense["m_CurveCount"].AsInt;
        if (streamed.IsDummy || dense.IsDummy || streams < 0 || denseCount < 0 ||
            streams > expected || denseCount > expected || streams + denseCount + constant.Count != expected ||
            (!streamed["discreteCurveCount"].IsDummy && streamed["discreteCurveCount"].AsInt != 0))
            throw new BundleException("unity-bundle-animation-stream");
        var curves = Streamed(streamed["data.Array"].Children, streams);
        curves.AddRange(Dense(dense, denseCount));
        curves.AddRange(constant.Select(value => new ScalarCurve([new ScalarKey(0, 0, 0, 0, ClipTrack.Number(value))])));
        return curves;
    }

    private static List<ScalarCurve> Streamed(IList<AssetTypeValueField> words, int count)
    {
        if (count == 0 && words.Count == 0) return [];
        if (count == 0 || words.Count is < 4 or > 262144)
            throw new BundleException("unity-bundle-animation-stream");
        var keys = Enumerable.Range(0, count).Select(_ => new List<ScalarKey>()).ToArray();
        var initial = new float?[count];
        var offset = 0;
        var lastTime = float.NegativeInfinity;
        var firstFrame = true;
        var ended = false;
        while (offset + 2 <= words.Count)
        {
            var time = FloatWord(offset++);
            var size = words[offset++].AsUInt;
            if (float.IsPositiveInfinity(time) && size == 0 && offset == words.Count)
            {
                ended = true;
                break;
            }
            var sentinel = firstFrame && (time == -float.MaxValue || float.IsNegativeInfinity(time));
            if ((!sentinel && (!float.IsFinite(time) || time < 0 || time <= lastTime || time > AnimationClipReader.DurationLimit)) ||
                size == 0 || size > count || (long)offset + 5L * size > words.Count)
                throw new BundleException("unity-bundle-animation-stream");
            firstFrame = false;
            lastTime = time;
            var frame = new HashSet<int>();
            for (var entry = 0; entry < size; entry++)
            {
                var index = words[offset++].AsUInt;
                if (index >= count || !frame.Add((int)index) || keys[index].Count >= AnimationClipReader.KeyLimit)
                    throw new BundleException("unity-bundle-animation-stream");
                var curve = new ScalarKey(time, Coefficient(), Coefficient(), Coefficient(), Coefficient());
                if (sentinel)
                {
                    if (curve.Cubic != 0 || curve.Quadratic != 0 || curve.Slope != 0)
                        throw new BundleException("unity-bundle-animation-stream");
                    initial[index] = curve.Value;
                }
                else keys[index].Add(curve);
            }
        }
        if (!ended) throw new BundleException("unity-bundle-animation-stream");
        var result = new List<ScalarCurve>(count);
        for (var index = 0; index < count; index++)
        {
            var channel = keys[index];
            if (channel.Count == 0 || channel[0].Time > 0)
            {
                if (initial[index] is not { } value) throw new BundleException("unity-bundle-animation-stream");
                channel.Insert(0, new ScalarKey(0, 0, 0, 0, value));
            }
            result.Add(new ScalarCurve(channel.ToArray()));
        }
        return result;

        float FloatWord(int index) => BitConverter.UInt32BitsToSingle(words[index].AsUInt);
        float Coefficient()
        {
            var value = FloatWord(offset++);
            if (!float.IsFinite(value) || MathF.Abs(value) > 1e8f)
                throw new BundleException("unity-bundle-animation-stream");
            return value;
        }
    }

    private static List<ScalarCurve> Dense(AssetTypeValueField dense, int count)
    {
        var samples = dense["m_SampleArray.Array"].Children;
        if (count == 0 && samples.Count == 0) return [];
        var frames = dense["m_FrameCount"].AsInt;
        var rate = ClipTrack.Number(dense["m_SampleRate"]);
        var begin = ClipTrack.Number(dense["m_BeginTime"]);
        if (count == 0 || frames is < 1 or > AnimationClipReader.KeyLimit ||
            rate is < 1 or > 240 || begin != 0 || (long)frames * count != samples.Count || samples.Count > 131072)
            throw new BundleException("unity-bundle-animation-stream");
        var curves = new List<ScalarCurve>(count);
        for (var channel = 0; channel < count; channel++)
        {
            var rows = new ScalarKey[frames];
            var value = ClipTrack.Number(samples[channel]);
            for (var frame = 0; frame < frames; frame++)
            {
                var next = frame + 1 == frames ? value : ClipTrack.Number(samples[(frame + 1) * count + channel]);
                rows[frame] = new ScalarKey(frame / rate, 0, 0, (next - value) * rate, value);
                value = next;
            }
            curves.Add(new ScalarCurve(rows));
        }
        return curves;
    }
}
