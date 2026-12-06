using System;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class GSpecImageImporter
{
    [Serializable] private class Manifest
    {
        public int version, width, height;
        public string kind, file, mode, filter, compression;
        public float pixelsPerUnit;
        public bool repeatX, repeatY;
        public Pivot pivot;
        public Border border;
    }

    [Serializable] private class Pivot { public float x, y; }
    [Serializable] private class Border { public int left, top, right, bottom; }

    [MenuItem("Assets/GSpec/Configure Generated Image", true)]
    private static bool CanImport() => AssetDatabase.GetAssetPath(Selection.activeObject)
        .EndsWith(".image.json", StringComparison.OrdinalIgnoreCase);

    [MenuItem("Assets/GSpec/Configure Generated Image")]
    private static void ImportSelected()
    {
        try { Selection.activeObject = Import(AssetDatabase.GetAssetPath(Selection.activeObject)); }
        catch (Exception error) { Debug.LogError(error.Message); }
    }

    public static UnityEngine.Object Import(string descriptorPath, GSpecImportProfile profile = null)
    {
        if (string.IsNullOrEmpty(descriptorPath) || !descriptorPath.StartsWith("Assets/", StringComparison.Ordinal) ||
            !descriptorPath.EndsWith(".image.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .image.json descriptor inside Assets.");

        var descriptor = JsonUtility.FromJson<Manifest>(File.ReadAllText(descriptorPath));
        if (descriptor == null || descriptor.version != 1 || descriptor.width < 1 || descriptor.width > 512 ||
            descriptor.height < 1 || descriptor.height > 512 || (descriptor.kind != "texture" && descriptor.kind != "sprite" && descriptor.kind != "palette" && descriptor.kind != "mask") ||
            string.IsNullOrEmpty(descriptor.file) || Path.GetFileName(descriptor.file) != descriptor.file ||
            !descriptor.file.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Invalid GSpec image descriptor.");

        var path = Path.Combine(Path.GetDirectoryName(descriptorPath), descriptor.file).Replace('\\', '/');
        if (!(AssetImporter.GetAtPath(path) is TextureImporter importer))
            throw new FileNotFoundException("Place the descriptor next to its PNG inside Assets.", path);
        importer.GetSourceTextureWidthAndHeight(out int width, out int height);
        if (width != descriptor.width || height != descriptor.height) throw new InvalidDataException("PNG size differs from its descriptor.");

        bool isSprite = descriptor.kind == "sprite";
        var pivot = descriptor.pivot;
        var border = descriptor.border;
        if (isSprite && (pivot == null || !(pivot.x >= 0 && pivot.x <= width && pivot.y >= 0 && pivot.y <= height) ||
            border == null || border.left < 0 || border.top < 0 || border.right < 0 || border.bottom < 0 ||
            (long)border.left + border.right >= width || (long)border.top + border.bottom >= height))
            throw new InvalidDataException("Invalid GSpec sprite pivot or border.");

        bool isMask = descriptor.kind == "mask";
        var useProfile = profile != null && profile.overrideImageSettings;
        importer.textureType = isSprite ? TextureImporterType.Sprite
            : isMask && descriptor.mode == "normal" ? TextureImporterType.NormalMap : TextureImporterType.Default;
        importer.filterMode = useProfile ? profile.imageFilter : descriptor.filter == "point" ? FilterMode.Point
            : descriptor.filter == "trilinear" ? FilterMode.Trilinear
            : descriptor.filter == "linear" || descriptor.kind == "texture" || isMask ? FilterMode.Bilinear : FilterMode.Point;
        importer.mipmapEnabled = importer.filterMode == FilterMode.Trilinear;
        importer.npotScale = TextureImporterNPOTScale.None;
        importer.textureCompression = useProfile ? Compression(profile.imageCompression) : descriptor.compression == "normal"
            ? TextureImporterCompression.Compressed : descriptor.compression == "high" ? TextureImporterCompression.CompressedHQ
            : TextureImporterCompression.Uncompressed;
        importer.wrapModeU = descriptor.repeatX ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
        importer.wrapModeV = descriptor.repeatY ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
        importer.sRGBTexture = descriptor.mode != "channels" && !isMask;
        importer.alphaIsTransparency = isSprite;
        if (isSprite)
        {
            var settings = new TextureImporterSettings();
            importer.ReadTextureSettings(settings);
            settings.spriteMode = (int)SpriteImportMode.Single;
            settings.spriteAlignment = (int)SpriteAlignment.Custom;
            settings.spriteMeshType = SpriteMeshType.FullRect;
            settings.spritePivot = new Vector2(pivot.x / width, 1f - pivot.y / height);
            settings.spriteBorder = new Vector4(border.left, border.bottom, border.right, border.top);
            settings.spritePixelsPerUnit = useProfile ? Mathf.Max(1, profile.pixelsPerUnit)
                : descriptor.pixelsPerUnit > 0 ? descriptor.pixelsPerUnit : 100;
            importer.SetTextureSettings(settings);
        }
        importer.SaveAndReimport();
        return isSprite ? (UnityEngine.Object)AssetDatabase.LoadAssetAtPath<Sprite>(path) : AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    }

    private static TextureImporterCompression Compression(GSpecImportProfile.ImageCompression setting)
    {
        switch (setting)
        {
            case GSpecImportProfile.ImageCompression.Normal: return TextureImporterCompression.Compressed;
            case GSpecImportProfile.ImageCompression.High: return TextureImporterCompression.CompressedHQ;
            default: return TextureImporterCompression.Uncompressed;
        }
    }
}
