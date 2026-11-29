using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace AssetViewerBridge
{
    internal static class PrefabSourceMeshes
    {
        private const int Limit = 128;

        internal static PrefabSourceMesh[] Read(IEnumerable<Mesh> renderMeshes)
        {
            var sources = renderMeshes.Distinct().GroupBy(AssetDatabase.GetAssetPath).Where(group =>
                group.Key.StartsWith("Assets/BridgeInput/", StringComparison.Ordinal) &&
                group.Key.EndsWith(".fbx", StringComparison.OrdinalIgnoreCase));
            var result = new List<PrefabSourceMesh>();
            int remaining = Limit;
            foreach (var source in sources.Take(Limit))
            {
                var allMeshes = AssetDatabase.LoadAllAssetsAtPath(source.Key).OfType<Mesh>().ToArray();
                if (allMeshes.Length == 0 || allMeshes.Length > remaining ||
                    !new HashSet<Mesh>(source).SetEquals(allMeshes)) continue;

                var ids = new List<string>();
                long triangles = 0;
                string guid = null;
                foreach (var mesh in allMeshes)
                {
                    if (!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(mesh, out string current, out long fileID) ||
                        fileID == 0 || (guid != null && guid != current)) break;
                    if (Enumerable.Range(0, mesh.subMeshCount).Any(i => mesh.GetTopology(i) != MeshTopology.Triangles))
                        break;
                    guid = current;
                    ids.Add(fileID.ToString(CultureInfo.InvariantCulture));
                    for (int i = 0; i < mesh.subMeshCount; i++) triangles += mesh.GetIndexCount(i) / 3;
                }
                if (ids.Count != allMeshes.Length || triangles <= 0 || triangles > int.MaxValue) continue;
                result.Add(new PrefabSourceMesh { guid = guid, fileIDs = ids.ToArray(), triangles = (int)triangles });
                remaining -= ids.Count;
            }
            return result.ToArray();
        }
    }
}
