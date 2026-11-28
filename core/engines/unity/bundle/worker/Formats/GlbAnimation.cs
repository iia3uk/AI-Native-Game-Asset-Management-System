using AssetViewer.UnityBundle.Objects.Animation;

namespace AssetViewer.UnityBundle.Formats;

internal static class GlbAnimation
{
    public static object[] Write(BoundClip[] clips, BinaryWriter writer, List<object> views, List<object> accessors)
    {
        return clips.Select(item =>
        {
            var channels = new List<object>();
            var samplers = new List<object>();
            for (var index = 0; index < item.Clip.Tracks.Length; index++)
            {
                var track = item.Clip.Tracks[index];
                var input = Accessor(track.Times, 1, true);
                var output = Accessor(track.Values, track.Dimension, false);
                channels.Add(new { sampler = samplers.Count, target = new { node = item.Nodes[index], path = track.Property } });
                samplers.Add(new { input, output, interpolation = track.Interpolation });
            }
            return new { name = item.Clip.Name, channels, samplers };
        }).ToArray();

        int Accessor(float[] samples, int dimension, bool time)
        {
            var start = (int)writer.BaseStream.Position;
            foreach (var sample in samples) writer.Write(sample);
            views.Add(new { buffer = 0, byteOffset = start, byteLength = (int)writer.BaseStream.Position - start });
            var index = accessors.Count;
            var entry = new Dictionary<string, object>
            {
                ["bufferView"] = views.Count - 1, ["componentType"] = 5126, ["count"] = samples.Length / dimension,
                ["type"] = dimension == 1 ? "SCALAR" : $"VEC{dimension}",
            };
            if (time)
            {
                entry["min"] = new[] { samples[0] };
                entry["max"] = new[] { samples[^1] };
            }
            accessors.Add(entry);
            return index;
        }
    }
}
