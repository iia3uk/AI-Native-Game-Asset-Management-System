using System.Collections.Generic;
using System.Globalization;
using UnityEditor;
using UnityEngine;

namespace AssetViewerBridge
{
    internal static class PrefabMaterials
    {
        internal static PrefabMaterial[] Read(Renderer[] renderers)
        {
            var seen = new HashSet<Material>();
            var rows = new List<PrefabMaterial>();
            foreach (var renderer in renderers)
            foreach (var material in renderer.sharedMaterials)
            {
                if (!material || !seen.Add(material)) continue;
                if (rows.Count == 128) return null;
                var row = new PrefabMaterial { name = material.name };
                rows.Add(row);
                if (!AssetDatabase.TryGetGUIDAndLocalFileIdentifier(material, out string guid, out long id)) continue;
                row.guid = guid;
                row.fileID = id.ToString(CultureInfo.InvariantCulture);
            }
            return rows.ToArray();
        }
    }
}
