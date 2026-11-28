using AssetsTools.NET;
using AssetViewer.UnityBundle.Objects.Materials;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Collision;

internal sealed record ColliderShape(string Type, float[] Center, float[] Size, int Direction = 1);
internal sealed record ColliderBinding(string Status, ColliderShape[] Shapes);

internal static class MeshColliders
{
    private const int MeshFilter = 33, Mesh = 43, Rigidbody = 54, MeshCollider = 64, Box = 65, Sphere = 135, Capsule = 136;
    private const int ShapeLimit = 64;

    public static Dictionary<ObjectAddress, ColliderBinding> Read(IReadOnlyList<SerializedMember> members, ObjectTables tables)
    {
        var result = new Dictionary<ObjectAddress, ColliderBinding>();
        var remaining = 4096;
        foreach (var member in members)
        {
            if (!member.File.Metadata.TypeTreeEnabled) continue;
            var objects = tables.In(member);
            var filters = Filters(member, tables, objects.Values);
            if (filters.Count == 0) continue;
            var owners = filters.Keys.ToDictionary(id => id, _ => new Owner());
            foreach (var info in objects.Values)
            {
                var type = info.GetTypeId(member.File);
                if (type is not (Box or Sphere or Capsule or MeshCollider or Rigidbody) || info.ByteSize > 2L << 20) continue;
                Owner? owner = null;
                try
                {
                    var field = member.ReadField(info);
                    if (!owners.TryGetValue(ObjectReference.Local(field["m_GameObject"]), out owner)) continue;
                    if (type == Rigidbody)
                    {
                        owner.Dynamic = true;
                        continue;
                    }
                    if (!Flag(field["m_Enabled"])) continue;
                    if (owner.Shapes.Count >= ShapeLimit || remaining == 0 || type == MeshCollider ||
                        Flag(field["m_IsTrigger"]) || HasLayerOverride(field))
                    {
                        owner.Omitted = true;
                        continue;
                    }
                    owner.Shapes.Add(ReadShape(type, field));
                    remaining--;
                }
                catch (Exception error) when (error is not OutOfMemoryException)
                {
                    if (owner != null) owner.Omitted = true;
                }
            }

            foreach (var (id, owner) in owners)
            {
                var meshes = filters[id];
                var shapes = owner.Dynamic || meshes.Count != 1 ? [] : owner.Shapes.ToArray();
                var omitted = owner.Omitted || shapes.Length != owner.Shapes.Count;
                var binding = new ColliderBinding(omitted ? "partial" : shapes.Length == 0 ? "none" : "linked", shapes);
                foreach (var mesh in meshes)
                {
                    if (!result.TryAdd(mesh, binding) && !Equal(result[mesh], binding))
                        result[mesh] = new ColliderBinding("ambiguous", []);
                }
            }
        }
        return result;
    }

    private static Dictionary<long, HashSet<ObjectAddress>> Filters(SerializedMember member, ObjectTables tables,
        IEnumerable<AssetFileInfo> objects)
    {
        var filters = new Dictionary<long, HashSet<ObjectAddress>>();
        foreach (var info in objects)
        {
            if (info.GetTypeId(member.File) != MeshFilter || info.ByteSize > 2L << 20) continue;
            try
            {
                var field = member.ReadField(info);
                var owner = ObjectReference.Local(field["m_GameObject"]);
                var mesh = tables.Address(member, tables.ReadReference(member, field["m_Mesh"]), Mesh);
                if (mesh is not { } target || owner == 0 || !tables.IsClass(member.Name, owner, 1)) continue;
                if (!filters.TryGetValue(owner, out var meshes)) filters.Add(owner, meshes = []);
                meshes.Add(target);
            }
            catch (Exception error) when (error is not OutOfMemoryException) { }
        }
        return filters;
    }

    private static bool Equal(ColliderBinding first, ColliderBinding second) =>
        first.Status == second.Status && first.Shapes.Length == second.Shapes.Length &&
        first.Shapes.Zip(second.Shapes).All(pair => pair.First.Type == pair.Second.Type &&
            pair.First.Direction == pair.Second.Direction && pair.First.Center.SequenceEqual(pair.Second.Center) &&
            pair.First.Size.SequenceEqual(pair.Second.Size));

    private static bool Flag(AssetTypeValueField field)
    {
        if (field.IsDummy) throw new BundleException("unity-bundle-collision-layout");
        return field.AsBool;
    }

    private static bool HasLayerOverride(AssetTypeValueField field)
    {
        var included = field["m_IncludeLayers.m_Bits"];
        var excluded = field["m_ExcludeLayers.m_Bits"];
        return (!included.IsDummy && included.AsUInt != 0) || (!excluded.IsDummy && excluded.AsUInt != 0);
    }

    private static ColliderShape ReadShape(int type, AssetTypeValueField field)
    {
        var center = Vector(field["m_Center"], false);
        if (type == Box) return new ColliderShape("box", center, Vector(field["m_Size"], true));
        var radius = Number(field["m_Radius"], true);
        if (type == Sphere) return new ColliderShape("sphere", center, [radius]);
        var direction = field["m_Direction"];
        if (direction.IsDummy || direction.AsInt is < 0 or > 2)
            throw new BundleException("unity-bundle-collision-layout");
        return new ColliderShape("capsule", center, [radius, Number(field["m_Height"], true)], direction.AsInt);
    }

    private static float[] Vector(AssetTypeValueField field, bool positive) =>
        [Number(field["x"], positive), Number(field["y"], positive), Number(field["z"], positive)];

    private static float Number(AssetTypeValueField field, bool positive)
    {
        if (field.IsDummy) throw new BundleException("unity-bundle-collision-layout");
        var value = field.AsFloat;
        if (!float.IsFinite(value) || MathF.Abs(value) > 1e8f || (positive && value < 1e-6f))
            throw new BundleException("unity-bundle-collision-layout");
        return value;
    }

    private sealed class Owner
    {
        public List<ColliderShape> Shapes { get; } = [];
        public bool Omitted { get; set; }
        public bool Dynamic { get; set; }
    }
}
