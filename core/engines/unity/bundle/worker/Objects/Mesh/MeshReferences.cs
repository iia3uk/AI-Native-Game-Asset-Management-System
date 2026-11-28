using AssetViewer.UnityBundle.Objects.Animation;
using AssetViewer.UnityBundle.Objects.Collision;
using AssetViewer.UnityBundle.Objects.Materials;
using AssetViewer.UnityBundle.Objects.Mesh.Skin;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Mesh;

internal sealed record MeshReferences(Dictionary<ObjectAddress, MeshBindings> Materials, Dictionary<ObjectAddress, SkinBinding> Skins,
    AnimationCatalog Animations, Dictionary<ObjectAddress, ColliderBinding> Collisions)
{
    public static MeshReferences Read(IReadOnlyList<SerializedMember> members, ObjectTables tables)
    {
        var result = new MeshReferences([], [], new AnimationCatalog(tables, ClipOwners.Read(members, tables)),
            MeshColliders.Read(members, tables));
        foreach (var member in members)
        {
            MeshMaterialSlots.Read(member, tables, result.Materials);
            SkinRenderers.Read(member, tables, result.Skins, result.Materials);
        }
        return result;
    }
}
