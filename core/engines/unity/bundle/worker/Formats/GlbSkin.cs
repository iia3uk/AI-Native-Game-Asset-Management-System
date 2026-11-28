using AssetViewer.UnityBundle.Objects.Mesh.Skin;

namespace AssetViewer.UnityBundle.Formats;

internal sealed record GlbSkin(object[] Nodes, int[] Roots, object[] Skins)
{
    public static GlbSkin Write(string mesh, SkinMesh skin, BinaryWriter writer, int vertices, Dictionary<string, int> attributes,
        List<object> views, List<object> accessors)
    {
        var hierarchy = skin.Hierarchy;
        var influences = skin.Influences;
        var stride = SkinWeights.Limit;
        for (var set = 0; set < (influences.MaxInfluences > 4 ? 2 : 1); set++)
        {
            var start = (int)writer.BaseStream.Position;
            for (var vertex = 0; vertex < vertices; vertex++)
                for (var slot = 0; slot < 4; slot++)
                    writer.Write(influences.Joints[vertex * stride + set * 4 + slot]);
            attributes.Add($"JOINTS_{set}", Attribute(start, 5123));

            start = (int)writer.BaseStream.Position;
            for (var vertex = 0; vertex < vertices; vertex++)
                for (var slot = 0; slot < 4; slot++)
                    writer.Write(influences.Weights[vertex * stride + set * 4 + slot]);
            attributes.Add($"WEIGHTS_{set}", Attribute(start, 5126));
        }
        var startMatrix = (int)writer.BaseStream.Position;
        foreach (var value in skin.InverseBinds) writer.Write(value);
        views.Add(new { buffer = 0, byteOffset = startMatrix, byteLength = (int)writer.BaseStream.Position - startMatrix });
        var matrices = accessors.Count;
        accessors.Add(new { bufferView = views.Count - 1, componentType = 5126, count = hierarchy.Joints.Length, type = "MAT4" });

        var parents = hierarchy.Nodes.Select((node, index) => (node.Parent, Index: index)).ToLookup(row => row.Parent, row => row.Index);
        var nodes = new object[hierarchy.Nodes.Length + 1];
        for (var index = 0; index < hierarchy.Nodes.Length; index++)
        {
            var node = hierarchy.Nodes[index];
            var children = parents[index].ToList();
            if (index == hierarchy.Owner) children.Add(hierarchy.Nodes.Length);
            var output = new Dictionary<string, object>
            {
                ["name"] = node.Name, ["translation"] = node.Translation, ["rotation"] = node.Rotation, ["scale"] = node.Scale,
            };
            if (children.Count > 0) output["children"] = children;
            nodes[index] = output;
        }
        nodes[^1] = new { name = mesh, mesh = 0, skin = 0 };
        return new GlbSkin(nodes, parents[-1].ToArray(), [
            new { joints = hierarchy.Joints, skeleton = hierarchy.Skeleton, inverseBindMatrices = matrices },
        ]);

        int Attribute(int start, int type)
        {
            views.Add(new { buffer = 0, byteOffset = start, byteLength = (int)writer.BaseStream.Position - start, target = 34962 });
            var accessor = accessors.Count;
            accessors.Add(new { bufferView = views.Count - 1, componentType = type, count = vertices, type = "VEC4" });
            return accessor;
        }
    }
}
