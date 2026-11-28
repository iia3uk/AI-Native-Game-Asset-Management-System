using System.Numerics;
using AssetsTools.NET;
using AssetViewer.UnityBundle.Serialized;

namespace AssetViewer.UnityBundle.Objects.Mesh.Skin;

internal sealed record SkinMesh(SkinHierarchy Hierarchy, SkinWeights Influences, float[] InverseBinds)
{
    public static SkinMesh Read(AssetTypeValueField mesh, VertexBuffer vertices, SkinBinding? binding, ObjectTables tables)
    {
        if (binding == null) throw new BundleException("unity-bundle-skin-rig-missing");
        if (binding.Issue is { } issue) throw new BundleException(issue);
        var matrices = mesh["m_BindPose.Array"].Children;
        if (matrices.Count != binding.Bones.Length)
            throw new BundleException("unity-bundle-skin-bind-count");

        var inverse = new float[16 * matrices.Count];
        for (var index = 0; index < matrices.Count; index++)
            ReadMatrix(matrices[index], inverse.AsSpan(index * 16, 16));

        var hierarchy = SkinHierarchy.Read(binding, tables);
        var weights = SkinWeights.Read(mesh, vertices, binding.Bones.Length);
        return new SkinMesh(hierarchy, weights, inverse);
    }

    private static void ReadMatrix(AssetTypeValueField matrix, Span<float> destination)
    {
        for (var column = 0; column < 4; column++)
        {
            for (var row = 0; row < 4; row++)
            {
                var element = matrix[$"e{row}{column}"];
                var value = element.AsFloat;
                if (element.IsDummy || !float.IsFinite(value) || MathF.Abs(value) > 1e8f ||
                    (row == 3 && value != (column == 3 ? 1 : 0)))
                    throw new BundleException("unity-bundle-skin-bind-matrix");
                destination[column * 4 + row] = (column == 2) ^ (row == 2) ? -value : value;
            }
        }
        var transform = new Matrix4x4(destination[0], destination[1], destination[2], destination[3],
            destination[4], destination[5], destination[6], destination[7],
            destination[8], destination[9], destination[10], destination[11],
            destination[12], destination[13], destination[14], destination[15]);
        var determinant = transform.GetDeterminant();
        if (!float.IsFinite(determinant) || MathF.Abs(determinant) < 1e-18f)
            throw new BundleException("unity-bundle-skin-bind-matrix");
    }
}
