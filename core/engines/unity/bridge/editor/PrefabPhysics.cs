using System;
using System.Collections.Generic;
using UnityEngine;

namespace AssetViewerBridge
{
    internal static class PrefabPhysics
    {
        private const int ShapeLimit = 64;

        internal static PrefabCollision Read(GameObject root, ref int packageMeshBudget)
        {
            bool partial = false;
            var shapes = new List<PrefabShape>();
            int meshBudget = Math.Min(packageMeshBudget, PrefabMeshCollider.ValueLimit);
            foreach (var collider in root.GetComponentsInChildren<Collider>(true))
            {
                if (!collider.enabled || !collider.gameObject.activeInHierarchy) continue;
                if (shapes.Count == ShapeLimit) { partial = true; break; }
                var shape = ReadShape(collider, meshBudget);
                if (shape == null) partial = true;
                else
                {
                    int verticesAndIndices = (shape.vertices?.Length ?? 0) + (shape.indices?.Length ?? 0);
                    meshBudget -= verticesAndIndices;
                    packageMeshBudget -= verticesAndIndices;
                    shapes.Add(shape);
                }
            }
            var status = partial ? "partial" : shapes.Count == 0 ? "none" : "linked";
            return new PrefabCollision { status = status, shapes = shapes.ToArray() };
        }

        private static PrefabShape ReadShape(Collider collider, int meshBudget)
        {
            if (collider.isTrigger || collider.attachedRigidbody || collider.gameObject.layer != 0 ||
                collider.sharedMaterial || collider.includeLayers.value != 0 || collider.excludeLayers.value != 0)
                return null;

            var world = collider.transform.localToWorldMatrix;
            if (collider is MeshCollider mesh) return PrefabMeshCollider.Read(mesh, world, meshBudget);
            var x = world.MultiplyVector(Vector3.right);
            var y = world.MultiplyVector(Vector3.up);
            var z = world.MultiplyVector(Vector3.forward);
            var scale = new Vector3(x.magnitude, y.magnitude, z.magnitude);
            if (Mathf.Min(scale.x, scale.y, scale.z) <= 0.000001f ||
                Vector3.Dot(Vector3.Cross(x.normalized, y.normalized), z.normalized) < 0.99999f ||
                Mathf.Abs(Vector3.Dot(x.normalized, y.normalized)) > 0.00001f ||
                Mathf.Abs(Vector3.Dot(x.normalized, z.normalized)) > 0.00001f ||
                Mathf.Abs(Vector3.Dot(y.normalized, z.normalized)) > 0.00001f) return null;
            var rotation = Quaternion.LookRotation(z, y);

            if (collider is BoxCollider box)
            {
                var size = Vector3.Scale(box.size, scale);
                return Shape("box", world.MultiplyPoint3x4(box.center), rotation, new[] { size.x, size.y, size.z });
            }
            if (Mathf.Abs(scale.x - scale.y) > scale.x * 0.00001f || Mathf.Abs(scale.x - scale.z) > scale.x * 0.00001f)
                return null;
            if (collider is SphereCollider sphere)
                return Shape("sphere", world.MultiplyPoint3x4(sphere.center), Quaternion.identity, new[] { sphere.radius * scale.x });
            if (collider is CapsuleCollider capsule)
            {
                var axis = capsule.direction == 0 ? Vector3.right : capsule.direction == 2 ? Vector3.forward : Vector3.up;
                var aligned = rotation * Quaternion.FromToRotation(Vector3.up, axis);
                return Shape("capsule", world.MultiplyPoint3x4(capsule.center), aligned,
                    new[] { capsule.radius * scale.x, capsule.height * scale.x });
            }
            return null;
        }

        private static PrefabShape Shape(string type, Vector3 center, Quaternion rotation, float[] size) => new()
        {
            type = type, center = new[] { center.x, center.y, center.z },
            rotation = new[] { rotation.x, rotation.y, rotation.z, rotation.w }, size = size,
        };
    }
}
