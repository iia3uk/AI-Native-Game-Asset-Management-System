using AssetViewer.UnityBundle.Objects.Mesh.Skin;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal sealed record BoundClip(ObjectAddress Address, DecodedClip Clip, int[] Nodes);
internal sealed record MeshClips(BoundClip[] Clips, int Unbound);

internal sealed class AnimationCatalog(ObjectTables tables, Dictionary<ObjectAddress, HashSet<ObjectAddress>> owners)
{
    private readonly Dictionary<ObjectAddress, (DecodedClip? Clip, string? Issue)> entries = [];
    private int remainingKeys = 262144;

    public DecodedClip Read(ObjectAddress address)
    {
        if (!entries.TryGetValue(address, out var stored))
        {
            try
            {
                var clip = AnimationClipReader.Read(tables.ReadField(address));
                if (clip.Keys > remainingKeys) throw new BundleException("unity-bundle-animation-limit");
                remainingKeys -= clip.Keys;
                stored = (clip, null);
            }
            catch (BundleException error) { stored = (null, error.Message); }
            catch (Exception error) when (error is not OutOfMemoryException) { stored = (null, "unity-bundle-animation-layout"); }
            entries.Add(address, stored);
        }
        return stored.Clip ?? throw new BundleException(stored.Issue!);
    }

    public MeshClips Bind(SkinHierarchy hierarchy)
    {
        var candidates = new Dictionary<ObjectAddress, BoundClip?>();
        for (var index = 0; index < hierarchy.Nodes.Length; index++)
        {
            if (!owners.TryGetValue(hierarchy.Nodes[index].Address, out var refs)) continue;
            var targets = new ClipTargets(hierarchy, index);
            foreach (var address in refs)
            {
                BoundClip? candidate;
                try
                {
                    var clip = Read(address);
                    var nodes = targets.Bind(clip);
                    candidate = nodes != null ? new BoundClip(address, clip, nodes) : null;
                }
                catch (BundleException) { candidate = null; }
                if (!candidates.TryAdd(address, candidate) && candidates[address] is { } previous &&
                    (candidate == null || !previous.Nodes.SequenceEqual(candidate.Nodes)))
                    candidates[address] = null;
            }
        }
        var budget = 65536;
        var bound = new List<BoundClip>();
        foreach (var candidate in candidates.Values.OfType<BoundClip>())
        {
            if (bound.Count < 32 && candidate.Clip.Keys <= budget)
            {
                bound.Add(candidate);
                budget -= candidate.Clip.Keys;
            }
        }
        return new MeshClips(bound.ToArray(), candidates.Count - bound.Count);
    }
}
