using AssetViewer.UnityBundle.Objects.Materials;
using AssetViewer.UnityBundle.Objects.Mesh.Skin;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Mesh;

internal sealed record MeshReferences(Dictionary<ObjectAddress, MeshBindings> Materials, Dictionary<ObjectAddress, SkinBinding> Skins)
{
    public static MeshReferences Read(IReadOnlyList<SerializedMember> members, ObjectTables tables)
    {
        var result = new MeshReferences([], []);
        foreach (var member in members)
        {
            MeshMaterialSlots.Read(member, tables, result.Materials);
            SkinRenderers.Read(member, tables, result.Skins, result.Materials);
        }
        return result;
    }
}
