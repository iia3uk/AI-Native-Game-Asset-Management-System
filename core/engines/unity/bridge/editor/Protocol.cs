using System;
using System.Globalization;
using UnityEditor;

namespace AssetViewerBridge
{
    [Serializable] internal sealed class Request { public Target[] targets; }
    [Serializable] internal sealed class Target { public string id; public string path; public string kind; }
    [Serializable] internal sealed class Response
    {
        public string editorVersion;
        public string exporterVersion;
        public Result[] results;
    }
    [Serializable] internal sealed class Result { public string id; public string issue; public Product[] products; }
    [Serializable] internal sealed class Product
    {
        public string role;
        public string format;
        public string name;
        public string guid;
        public string fileID;
        public string nodePath;
        public int number;
        public int triangles;
        public int width;
        public int height;
        public string colorSpace;
        public string issue;
        public PrefabCollision collision;
        public PrefabMaterial[] prefabMaterials;
        public PrefabSourceMesh[] sourceMeshes;

        internal void SetSource(UnityEngine.Object source)
        {
            if (!source || !AssetDatabase.TryGetGUIDAndLocalFileIdentifier(source, out string sourceGuid, out long localID)) return;
            guid = sourceGuid;
            fileID = localID.ToString(CultureInfo.InvariantCulture);
        }
    }
    [Serializable] internal sealed class PrefabSourceMesh
    {
        public string guid;
        public string[] fileIDs;
        public int triangles;
    }
    [Serializable] internal sealed class PrefabMaterial
    {
        public string name;
        public string guid;
        public string fileID;
    }
    [Serializable] internal sealed class PrefabCollision { public string status; public PrefabShape[] shapes; }
    [Serializable] internal sealed class PrefabShape
    {
        public string type;
        public float[] center;
        public float[] rotation;
        public float[] size;
        public float[] vertices;
        public int[] indices;
    }
    [Serializable] internal sealed class TextureBinding
    {
        public string property;
        public string guid;
        public string fileID;
        public float scaleX, scaleY, offsetX, offsetY;
    }
    [Serializable] internal sealed class MaterialInfo
    {
        public string name;
        public string shader;
        public TextureBinding[] textures;
    }
}
