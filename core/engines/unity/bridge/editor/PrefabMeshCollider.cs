using System;
using System.Collections.Generic;
using Unity.Collections;
using UnityEditor;
using UnityEngine;

namespace AssetViewerBridge
{
    internal static class PrefabMeshCollider
    {
        internal const int ValueLimit = 8192;
        private const int SourceVertexLimit = 8192;

        internal static PrefabShape Read(MeshCollider collider, Matrix4x4 world, int budget)
        {
            var mesh = collider.sharedMesh;
            if (budget < 12 || !mesh || mesh.vertexCount < 3 || mesh.vertexCount > SourceVertexLimit ||
                mesh.subMeshCount == 0 || mesh.subMeshCount > 32 ||
                !float.IsFinite(world.determinant) || Mathf.Abs(world.determinant) < 1e-12f) return null;

            int indexCount = 0;
            for (int sub = 0; sub < mesh.subMeshCount; sub++)
            {
                uint count = mesh.GetIndexCount(sub);
                if (mesh.GetTopology(sub) != MeshTopology.Triangles || count % 3 != 0 || count > ValueLimit - indexCount)
                    return null;
                indexCount += (int)count;
            }
            if (indexCount == 0 || (!collider.convex && indexCount + 9 > budget)) return null;
            try
            {
                using var snapshot = MeshUtility.AcquireReadOnlyMeshData(mesh);
                return Geometry(snapshot[0], world, collider.convex, budget);
            }
            catch (ArgumentException) { return null; }
            catch (InvalidOperationException) { return null; }
        }

        private static PrefabShape Geometry(Mesh.MeshData mesh, Matrix4x4 world, bool convex, int budget)
        {
            using var source = new NativeArray<Vector3>(mesh.vertexCount, Allocator.Temp);
            mesh.GetVertices(source);
            var vertices = new List<float>();
            var indices = new List<int>();
            var points = new Dictionary<Vector3, int>();
            bool flip = world.determinant < 0;
            for (int sub = 0; sub < mesh.subMeshCount; sub++)
            {
                using var triangles = new NativeArray<int>(mesh.GetSubMesh(sub).indexCount, Allocator.Temp);
                if (triangles.Length == 0) continue;
                mesh.GetIndices(triangles, sub, applyBaseVertex: true);
                for (int at = 0; at < triangles.Length; at += 3)
                {
                    int a = Remap(triangles[at], source, world, points, vertices);
                    int b = Remap(triangles[at + 1], source, world, points, vertices);
                    int c = Remap(triangles[at + 2], source, world, points, vertices);
                    if (a < 0 || b < 0 || c < 0) return null;
                    if (!convex && a != b && b != c && a != c)
                    {
                        indices.Add(a);
                        indices.Add(flip ? c : b);
                        indices.Add(flip ? b : c);
                    }
                    if (vertices.Count + indices.Count > budget || (convex && points.Count > 256)) return null;
                }
            }
            if (convex ? points.Count < 4 : indices.Count == 0) return null;
            return new PrefabShape {
                type = convex ? "hull" : "mesh",
                center = new[] { world.m03, world.m13, world.m23 },
                rotation = new[] { 0f, 0f, 0f, 1f },
                vertices = vertices.ToArray(),
                indices = convex ? null : indices.ToArray(),
            };
        }

        private static int Remap(int index, NativeArray<Vector3> source, Matrix4x4 world,
            Dictionary<Vector3, int> points, List<float> vertices)
        {
            if (index < 0 || index >= source.Length) return -1;
            var point = world.MultiplyVector(source[index]);
            if (!float.IsFinite(point.x) || !float.IsFinite(point.y) || !float.IsFinite(point.z) ||
                Mathf.Abs(point.x) > 1e8f || Mathf.Abs(point.y) > 1e8f || Mathf.Abs(point.z) > 1e8f) return -1;
            if (points.TryGetValue(point, out int existing)) return existing;
            int next = points.Count;
            points.Add(point, next);
            vertices.Add(point.x);
            vertices.Add(point.y);
            vertices.Add(point.z);
            return next;
        }
    }
}
