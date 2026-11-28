using System.Text;
using AssetViewer.UnityBundle.Objects.Mesh.Skin;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal sealed class ClipTargets
{
    private readonly Dictionary<string, int> names = new(StringComparer.Ordinal);
    private readonly Dictionary<uint, int> hashes = [];

    public ClipTargets(SkinHierarchy hierarchy, int owner)
    {
        var relative = new string?[hierarchy.Nodes.Length];
        relative[owner] = "";
        for (var node = owner; node < relative.Length; node++)
        {
            var transform = hierarchy.Nodes[node];
            if (node != owner && transform.Parent >= 0 && relative[transform.Parent] is { } prefix &&
                transform.Name.Length > 0 && !transform.Name.Contains('/'))
                relative[node] = prefix.Length == 0 ? transform.Name : prefix + "/" + transform.Name;
            if (relative[node] is not { Length: <= 1024 } path) continue;
            if (!names.TryAdd(path, node)) names[path] = -1;
            var hash = PathHash(path);
            if (!hashes.TryAdd(hash, node)) hashes[hash] = -1;
        }
    }

    public int[]? Bind(DecodedClip clip)
    {
        var result = new int[clip.Tracks.Length];
        for (var index = 0; index < result.Length; index++)
        {
            var track = clip.Tracks[index];
            var node = track.Path is { } path ? names.GetValueOrDefault(path, -1) :
                track.PathHash is { } hash ? hashes.GetValueOrDefault(hash, -1) : -1;
            if (node < 0) return null;
            result[index] = node;
        }
        return result;
    }

    private static uint PathHash(string path)
    {
        var value = uint.MaxValue;
        foreach (var next in Encoding.UTF8.GetBytes(path))
        {
            value ^= next;
            for (var bit = 0; bit < 8; bit++) value = (value >> 1) ^ ((value & 1) == 0 ? 0 : 0xedb88320u);
        }
        return ~value;
    }
}
