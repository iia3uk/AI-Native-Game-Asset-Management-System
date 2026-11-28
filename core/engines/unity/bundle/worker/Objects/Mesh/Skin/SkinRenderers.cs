using AssetsTools.NET;
using AssetViewer.UnityBundle.Objects.Materials;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Mesh.Skin;

internal sealed record SkinBinding(ObjectAddress Owner, ObjectAddress? Root, ObjectAddress[] Bones, string? Issue = null)
{
    public static SkinBinding Invalid(string issue) => new(default, null, [], issue);
}

internal static class SkinRenderers
{
    public const int JointLimit = 1024;

    public static void Read(SerializedMember member, ObjectTables tables, Dictionary<ObjectAddress, SkinBinding> skins,
        Dictionary<ObjectAddress, MeshBindings> materials)
    {
        if (!member.File.Metadata.TypeTreeEnabled) return;
        foreach (var info in tables.In(member).Values)
        {
            if (info.GetTypeId(member.File) != 137 || info.ByteSize > 2L << 20) continue;
            var renderer = new ObjectAddress(member.Name, info.PathId);
            AssetTypeValueField field;
            ObjectAddress? mesh;
            try
            {
                field = member.ReadField(info);
                mesh = tables.Address(renderer, field["m_Mesh"], 43);
            }
            catch (Exception error) when (error is not OutOfMemoryException) { continue; }
            if (mesh is not { } model) continue;

            SkinBinding binding;
            try { binding = ReadBinding(tables, renderer, field); }
            catch (BundleException error) { binding = SkinBinding.Invalid(error.Message); }
            catch (Exception error) when (error is not OutOfMemoryException)
            {
                binding = SkinBinding.Invalid("unity-bundle-skin-rig-reference");
            }
            if (!skins.TryAdd(model, binding))
            {
                var previous = skins[model];
                if (previous.Issue != binding.Issue || previous.Owner != binding.Owner || previous.Root != binding.Root ||
                    !previous.Bones.SequenceEqual(binding.Bones))
                    skins[model] = SkinBinding.Invalid("unity-bundle-skin-rig-ambiguous");
            }
            MeshBindings slots;
            try { slots = MeshMaterialSlots.FromRenderer(member, tables, field); }
            catch (Exception error) when (error is not OutOfMemoryException) { slots = new MeshBindings("unresolved"); }
            MeshMaterialSlots.Merge(materials, model, slots);
        }
    }

    private static SkinBinding ReadBinding(ObjectTables tables, ObjectAddress renderer, AssetTypeValueField field)
    {
        var pointers = field["m_Bones.Array"].Children;
        if (pointers.Count is < 1 or > JointLimit)
            throw new BundleException("unity-bundle-skin-bone-limit");
        var bones = pointers.Select(pointer => Required(tables, renderer, pointer, 4)).ToArray();
        if (bones.Distinct().Count() != bones.Length)
            throw new BundleException("unity-bundle-skin-rig-reference");
        var owner = Owner(tables, renderer, field);
        var root = Optional(tables, renderer, field["m_RootBone"], 4);
        return new SkinBinding(owner, root, bones);
    }

    internal static ObjectAddress Owner(ObjectTables tables, ObjectAddress component, AssetTypeValueField field)
    {
        var gameObject = Required(tables, component, field["m_GameObject"], 1);
        var components = tables.ReadField(gameObject)["m_Component.Array"].Children;
        if (components.Count is < 1 or > 1024)
            throw new BundleException("unity-bundle-skin-rig-reference");
        var transforms = components.Select(component => tables.Address(gameObject, component["component"], 4))
            .OfType<ObjectAddress>().ToArray();
        if (transforms.Length != 1 || tables.Address(transforms[0], tables.ReadField(transforms[0])["m_GameObject"], 1) != gameObject)
            throw new BundleException("unity-bundle-skin-rig-reference");
        return transforms[0];
    }

    internal static ObjectAddress Required(ObjectTables tables, ObjectAddress source, AssetTypeValueField pointer, int classId) =>
        tables.Address(source, pointer, classId) ?? throw new BundleException("unity-bundle-skin-rig-reference");

    internal static ObjectAddress? Optional(ObjectTables tables, ObjectAddress source, AssetTypeValueField pointer, int classId)
    {
        if (!pointer["m_PathID"].IsDummy && !pointer["m_FileID"].IsDummy &&
            pointer["m_FileID"].AsInt == 0 && pointer["m_PathID"].AsLong == 0) return null;
        return Required(tables, source, pointer, classId);
    }
}
