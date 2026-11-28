using System.Globalization;
using AssetsTools.NET;
using AssetViewer.UnityBundle.Formats;
using AssetViewer.UnityBundle.Objects.Animation;
using AssetViewer.UnityBundle.Objects.Mesh.Skin;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Mesh;

internal sealed record MeshGeometry(string Name, VertexBuffer Vertices, IReadOnlyList<uint[]> Groups, SkinMesh? Skin, MeshClips? Animations)
{
    public static MeshGeometry Read(AssetTypeValueField field, string version, SkinBinding? binding, ObjectTables tables,
        AnimationCatalog catalog)
    {
        if (field["m_MeshCompression"].AsByte != 0 || field["m_Shapes.vertices.Array"].Children.Count != 0)
            throw new BundleException("unity-bundle-mesh-complex");
        var period = version.IndexOf('.');
        var modern = period > 0 && int.TryParse(version.AsSpan(0, period), out var major) && major >= 2019;
        var vertices = VertexBufferReader.Read(field["m_VertexData"], modern);
        var groups = TriangleGroups.Read(field, vertices.Count);
        var name = field["m_Name"].AsString;
        var skin = binding != null || vertices.Weights != null || field["m_BindPose.Array"].Children.Count != 0 ||
            field["m_BoneNameHashes.Array"].Children.Count != 0
            ? SkinMesh.Read(field, vertices, binding, tables)
            : null;
        return new MeshGeometry(name.Length > 160 ? name[..160] : name, vertices, groups, skin,
            skin == null ? null : catalog.Bind(skin.Hierarchy));
    }

    public Product ToProduct(bool inspectOnly)
    {
        var indices = Groups.Sum(group => group.Length);
        var count = Vertices.Attributes.Values.Sum(attribute => attribute.Length) + indices;
        var estimated = 4L * count;
        if (Skin != null)
        {
            var weightSets = Skin.Influences.MaxInfluences > 4 ? 2 : 1;
            estimated += 24L * Vertices.Count * weightSets + 4L * Skin.InverseBinds.Length;
        }
        if (estimated > 16L << 20) throw new BundleException("unity-bundle-mesh-output-size");
        var clips = Animations;
        if (clips != null)
        {
            var remaining = (15L << 20) - estimated;
            var selected = new List<BoundClip>();
            foreach (var clip in clips.Clips)
            {
                var bytesNeeded = 4L * clip.Clip.Tracks.Sum(track => track.Times.Length + track.Values.Length);
                if (bytesNeeded > remaining) continue;
                selected.Add(clip);
                remaining -= bytesNeeded;
            }
            clips = new MeshClips(selected.ToArray(), clips.Unbound + clips.Clips.Length - selected.Count);
        }
        var bytes = inspectOnly ? [] : Glb.Write(this with { Animations = clips });
        if (bytes.Length > 16L << 20 && clips is { Clips.Length: > 0 })
        {
            clips = new MeshClips([], clips.Unbound + clips.Clips.Length);
            bytes = Glb.Write(this with { Animations = null });
        }
        if (bytes.Length > 16L << 20) throw new BundleException("unity-bundle-mesh-output-size");
        var skin = Skin is { } rig ? new SkinSummary(rig.Hierarchy.Joints.Length, rig.Influences.MaxInfluences) : null;
        var references = clips is { Clips.Length: > 0 } ? clips.Clips.Select(clip =>
            new ClipReference(clip.Address.Member, clip.Address.PathId.ToString(CultureInfo.InvariantCulture))).ToArray() : null;
        return new Product(Name, "glb", bytes, Vertices: Vertices.Count, Triangles: indices / 3, Skin: skin,
            Clips: references, UnboundClips: clips?.Unbound ?? 0);
    }
}
