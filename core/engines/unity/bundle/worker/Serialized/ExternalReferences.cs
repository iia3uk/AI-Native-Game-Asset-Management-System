using AssetsTools.NET;
using AssetViewer.UnityBundle.Objects.Materials;

namespace AssetViewer.UnityBundle.Serialized;

internal static class ExternalReferences
{
    public static IEnumerable<int> FileIds(SerializedMember member)
    {
        var ids = new HashSet<int>();
        if (!member.File.Metadata.TypeTreeEnabled || member.File.Metadata.Externals.Count == 0) return ids;
        foreach (var info in member.File.AssetInfos)
        {
            var classId = info.GetTypeId(member.File);
            if (classId is not (4 or 21 or 23 or 33 or 91 or 95 or 111 or 137) || info.ByteSize > 2L << 20) continue;
            try
            {
                var field = member.ReadField(info);
                switch (classId)
                {
                    case 4:
                        Add(field["m_Father"]);
                        Add(field["m_GameObject"]);
                        break;
                    case 21:
                        Add(field["m_Shader"]);
                        var textures = field["m_SavedProperties.m_TexEnvs.Array"];
                        if (textures.Children.Count <= 64)
                            foreach (var texture in textures.Children) Add(texture["second.m_Texture"]);
                        break;
                    case 137:
                        Add(field["m_Mesh"]);
                        Add(field["m_RootBone"]);
                        Add(field["m_GameObject"]);
                        var bones = field["m_Bones.Array"];
                        if (bones.Children.Count <= 1024)
                            foreach (var bone in bones.Children) Add(bone);
                        goto case 23;
                    case 23:
                        var materials = field["m_Materials.Array"];
                        if (materials.Children.Count <= 128)
                            foreach (var material in materials.Children) Add(material);
                        break;
                    case 33:
                        Add(field["m_Mesh"]);
                        break;
                    case 91:
                        AddClips(field["m_AnimationClips.Array"]);
                        break;
                    case 95:
                        Add(field["m_GameObject"]);
                        Add(field["m_Controller"]);
                        break;
                    case 111:
                        Add(field["m_GameObject"]);
                        Add(field["m_Animation"]);
                        AddClips(field["m_Animations.Array"]);
                        break;
                }
            }
            catch (Exception error) when (error is not OutOfMemoryException) { }
        }
        return ids.Order();

        void Add(AssetTypeValueField field)
        {
            if (ObjectReference.Read(field) is { FileId: > 0 } reference &&
                reference.FileId <= member.File.Metadata.Externals.Count)
                ids.Add(reference.FileId);
        }

        void AddClips(AssetTypeValueField field)
        {
            if (field.Children.Count <= 256)
                foreach (var pointer in field.Children) Add(pointer);
        }
    }
}
