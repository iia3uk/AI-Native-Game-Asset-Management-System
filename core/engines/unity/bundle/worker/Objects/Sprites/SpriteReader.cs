using System.Globalization;
using AssetsTools.NET;
using AssetViewer.UnityBundle.Objects.Textures;
using AssetViewer.UnityBundle.Objects.Resources;

namespace AssetViewer.UnityBundle.Objects.Sprites;

internal sealed class SpriteReader(string member, SerializedResources resources, bool inspectOnly,
    Func<long, AssetTypeValueField> readTexture, SpriteAtlasReader atlases)
{
    private long cachedPathId;
    private TextureSource? cachedTexture;

    public Product Read(AssetTypeValueField field, long outputLimit)
    {
        var atlas = field["m_SpriteAtlas"];
        var atlasPathId = HasReference(atlas) ? LocalPathId(atlas, SpriteAtlasReader.ReferenceIssue) : 0;
        var render = atlasPathId == 0 ? field["m_RD"] : atlases.Resolve(field, atlasPathId);
        var frame = SpriteFrame.Read(field, render, atlasPathId != 0);
        var alpha = render["alphaTexture"];
        if (HasReference(alpha))
            throw new BundleException("unity-bundle-sprite-alpha");
        var pathId = LocalPathId(render["texture"], "unity-bundle-sprite-texture-reference");
        var bytes = frame.Width * frame.Height * 4;
        if (!inspectOnly && bytes > outputLimit)
            throw new BundleException("unity-bundle-output-limit");

        if (cachedTexture == null || pathId != cachedPathId)
        {
            cachedTexture = Texture2D.Open(readTexture(pathId), member, resources);
            cachedPathId = pathId;
        }
        var texture = cachedTexture.Rows;
        frame.CheckBounds(texture.Width, texture.Height);
        var packed = atlasPathId == 0 ? null : new PackedSprite(atlasPathId.ToString(CultureInfo.InvariantCulture),
            frame.CropWidth, frame.CropHeight, frame.OffsetX, frame.OffsetY, frame.Rotation);
        var name = field["m_Name"].AsString;
        var metadata = cachedTexture.Metadata;
        return new Product(name.Length > 160 ? name[..160] : name, "rgba", [], Width: frame.Width, Height: frame.Height,
            TextureEncoding: metadata.TextureEncoding, TextureStorage: metadata.TextureStorage,
            TextureColorSpace: metadata.TextureColorSpace,
            Sprite: new SpriteSource(pathId.ToString(CultureInfo.InvariantCulture), frame.X, frame.Y, packed),
            Streamed: inspectOnly ? null : new StreamedProduct(bytes, target => frame.Write(texture, target)));
    }

    private static long LocalPathId(AssetTypeValueField reference, string issue)
    {
        var fileId = reference["m_FileID"];
        var pathId = reference["m_PathID"];
        if (fileId.IsDummy || pathId.IsDummy || fileId.AsInt != 0 || pathId.AsLong == 0)
            throw new BundleException(issue);
        return pathId.AsLong;
    }

    private static bool HasReference(AssetTypeValueField field) =>
        !field.IsDummy && (field["m_FileID"].AsInt != 0 || field["m_PathID"].AsLong != 0);
}
