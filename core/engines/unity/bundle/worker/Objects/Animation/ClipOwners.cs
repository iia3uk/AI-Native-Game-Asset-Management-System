using AssetsTools.NET;
using AssetViewer.UnityBundle.Objects.Mesh.Skin;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Animation;

internal static class ClipOwners
{
    public static Dictionary<ObjectAddress, HashSet<ObjectAddress>> Read(IReadOnlyList<SerializedMember> members, ObjectTables tables)
    {
        var result = new Dictionary<ObjectAddress, HashSet<ObjectAddress>>();
        var controllers = new Dictionary<ObjectAddress, ObjectAddress[]>();
        var associations = 0;
        foreach (var member in members)
        {
            if (!member.File.Metadata.TypeTreeEnabled) continue;
            foreach (var info in tables.In(member).Values)
            {
                var classId = info.GetTypeId(member.File);
                if (classId is not (95 or 111) || info.ByteSize > 2L << 20) continue;
                var address = new ObjectAddress(member.Name, info.PathId);
                try
                {
                    var field = member.ReadField(info);
                    var clips = classId == 111 ? Legacy(address, field) : Animator(address, field);
                    if (clips.Length == 0) continue;
                    var owner = SkinRenderers.Owner(tables, address, field);
                    if (!result.TryGetValue(owner, out var set)) result.Add(owner, set = []);
                    foreach (var clip in clips)
                    {
                        if (set.Count >= 256) break;
                        if (set.Add(clip) && ++associations >= 8192) return result;
                    }
                }
                catch (Exception error) when (error is not OutOfMemoryException) { }
            }
        }
        return result;

        ObjectAddress[] Legacy(ObjectAddress address, AssetTypeValueField field)
        {
            var list = field["m_Animations.Array"].Children;
            if (list.Count > 256) return [];
            return ReadPointers(address, list.Append(field["m_Animation"]));
        }

        ObjectAddress[] Animator(ObjectAddress address, AssetTypeValueField field)
        {
            if (tables.Address(address, field["m_Controller"], 91) is not { } controller) return [];
            if (controllers.TryGetValue(controller, out var cached)) return cached;
            var list = tables.ReadField(controller)["m_AnimationClips.Array"].Children;
            return controllers[controller] = list.Count <= 256 ? ReadPointers(controller, list) : [];
        }

        ObjectAddress[] ReadPointers(ObjectAddress source, IEnumerable<AssetTypeValueField> pointers) =>
            pointers.Select(pointer => tables.Address(source, pointer, 74)).OfType<ObjectAddress>().Distinct().ToArray();
    }
}
