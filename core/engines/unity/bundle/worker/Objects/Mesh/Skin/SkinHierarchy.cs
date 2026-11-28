using AssetsTools.NET;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Mesh.Skin;

internal sealed record SkinNode(ObjectAddress Address, string Name, int Parent, float[] Translation, float[] Rotation, float[] Scale);
internal sealed record SkinHierarchy(SkinNode[] Nodes, int Owner, int Skeleton, int[] Joints)
{
    public const int NodeLimit = 2048;

    public static SkinHierarchy Read(SkinBinding binding, ObjectTables tables)
    {
        var nodes = new List<SkinNode>();
        var visited = new Dictionary<ObjectAddress, int>();
        var path = new HashSet<ObjectAddress>();
        var owner = Visit(binding.Owner, 0);
        var joints = binding.Bones.Select(bone => Visit(bone, 0)).ToArray();
        var common = Ancestors(joints[0]).FirstOrDefault(candidate =>
            joints.All(joint => Ancestors(joint).Contains(candidate)), -1);
        if (common < 0) throw new BundleException("unity-bundle-skin-rig-hierarchy");
        if (binding.Root is { } root && visited.TryGetValue(root, out var supplied) && Ancestors(common).Contains(supplied))
            common = supplied;
        return new SkinHierarchy(nodes.ToArray(), owner, common, joints);

        IEnumerable<int> Ancestors(int node)
        {
            while (node >= 0)
            {
                yield return node;
                node = nodes[node].Parent;
            }
        }

        int Visit(ObjectAddress address, int depth)
        {
            if (visited.TryGetValue(address, out var existing)) return existing;
            if (depth >= 128 || nodes.Count + depth >= NodeLimit || !path.Add(address))
                throw new BundleException("unity-bundle-skin-rig-hierarchy");
            var transform = tables.ReadField(address);
            var father = SkinRenderers.Optional(tables, address, transform["m_Father"], 4);
            var parent = father is { } parentAddress ? Visit(parentAddress, depth + 1) : -1;
            var position = Vector(transform["m_LocalPosition"], "x", "y", "z");
            var rotation = Vector(transform["m_LocalRotation"], "x", "y", "z", "w");
            var scale = Vector(transform["m_LocalScale"], "x", "y", "z");
            var length = MathF.Sqrt(rotation.Sum(value => value * value));
            if (MathF.Abs(length - 1) > .005f || scale.Any(value => MathF.Abs(value) < 1e-8f))
                throw new BundleException("unity-bundle-skin-transform");
            position[2] = -position[2];
            for (var index = 0; index < rotation.Length; index++)
                rotation[index] = (index < 2 ? -rotation[index] : rotation[index]) / length;
            var gameObject = SkinRenderers.Required(tables, address, transform["m_GameObject"], 1);
            var name = tables.ReadField(gameObject)["m_Name"].AsString;
            if (name.Length > 160) name = name[..160];
            var node = nodes.Count;
            nodes.Add(new SkinNode(address, name, parent, position, rotation, scale));
            visited.Add(address, node);
            path.Remove(address);
            return node;
        }
    }

    private static float[] Vector(AssetTypeValueField field, params string[] axes)
    {
        var values = new float[axes.Length];
        for (var index = 0; index < axes.Length; index++)
        {
            var element = field[axes[index]];
            var value = element.AsFloat;
            if (element.IsDummy || !float.IsFinite(value) || MathF.Abs(value) > 1e8f)
                throw new BundleException("unity-bundle-skin-transform");
            values[index] = value;
        }
        return values;
    }
}
