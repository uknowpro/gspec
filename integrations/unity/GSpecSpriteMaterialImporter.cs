using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;

public static class GSpecSpriteMaterialImporter
{
    [Serializable] private class TextureLink { public string slot, file, descriptor; }
    [Serializable] private class PalettePair { public int from, to; }
    [Serializable] private class Spec
    {
        public int version;
        public string kind, name, tint, outlineColor, edgeColor, flashColor, emissionColor, outlinePosition, wrap;
        public float outlineWidth, outlineFeather, paletteTolerance, brightness, hue, saturation;
        public float dissolve, dissolveAngle, edgeWidth, edgeGlow, flash, blink, shine;
        public float scrollX, scrollY, wave, waveRate, depth, emissionGain, refraction;
        public TextureLink[] textures;
        public PalettePair[] palette;
    }

    public static Material Load(string descriptorPath, bool readScene = true)
    {
        if (descriptorPath == null || !descriptorPath.StartsWith("Assets/", StringComparison.Ordinal) ||
            !descriptorPath.EndsWith(".material.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .material.json inside Assets.");
        var row = JsonUtility.FromJson<Spec>(File.ReadAllText(descriptorPath));
        if (row == null || row.version != 1 || row.kind != "gspec-sprite-material" || row.textures == null ||
            !row.textures.Any(link => link.slot == "sprite") || (row.palette?.Length ?? 0) > 16)
            throw new InvalidDataException("Invalid GSpec sprite material.");
        var shader = Shader.Find("GSpec/Sprite Material");
        if (shader == null) throw new FileNotFoundException("Place GSpecSpriteMaterial.shader in Assets.");
        var folder = Path.GetDirectoryName(descriptorPath).Replace('\\', '/');
        var material = new Material(shader) { name = row.name };
        try
        {
            foreach (var link in row.textures)
            {
                var property = link.slot switch {
                    "sprite" => "_MainTex", "normalMap" => "_NormalTex", "emissionMap" => "_EmissionTex", "noise" => "_NoiseTex", _ => null };
                if (property == null) continue;
                if (string.IsNullOrEmpty(link.file) || link.file.Contains("\\") || link.file.Contains(":") ||
                    link.file.Split('/').Any(part => part == "." || part == ".." || part.Length == 0)) throw new InvalidDataException("Invalid material texture path.");
                var path = folder + "/" + link.file;
                if (!(AssetImporter.GetAtPath(path) is TextureImporter importer)) throw new FileNotFoundException("Missing material image " + path);
                bool linear = link.slot == "normalMap" || link.slot == "noise";
                if (importer.filterMode != FilterMode.Point || importer.textureCompression != TextureImporterCompression.Uncompressed ||
                    importer.sRGBTexture == linear || importer.npotScale != TextureImporterNPOTScale.None ||
                    (linear && importer.textureType != TextureImporterType.Default))
                {
                    if (linear) importer.textureType = TextureImporterType.Default;
                    importer.filterMode = FilterMode.Point;
                    importer.npotScale = TextureImporterNPOTScale.None;
                    importer.textureCompression = TextureImporterCompression.Uncompressed;
                    importer.sRGBTexture = !linear;
                    importer.SaveAndReimport();
                }
                material.SetTexture(property, AssetDatabase.LoadAssetAtPath<Texture2D>(path));
            }
            SetColor(material, "_Tint", row.tint);
            SetColor(material, "_OutlineColor", row.outlineColor);
            SetColor(material, "_EdgeColor", row.edgeColor);
            SetColor(material, "_FlashColor", row.flashColor);
            SetColor(material, "_EmissionColor", row.emissionColor);
            material.SetVector("_OutlineParams", new Vector4(row.outlineWidth, row.outlineFeather,
                row.outlinePosition == "inside" ? 1 : row.outlinePosition == "both" ? 2 : 0, row.wrap == "repeat" ? 1 : 0));
            material.SetVector("_DissolvePrefs", new Vector4(row.dissolve / 100, row.dissolveAngle * Mathf.Deg2Rad, row.edgeWidth / 100, row.edgeGlow / 100));
            material.SetVector("_ColorPrefs", new Vector4(1 + row.brightness / 100, 1 + row.saturation / 100, row.hue * Mathf.Deg2Rad, row.paletteTolerance / 100));
            material.SetVector("_MotionPrefs", new Vector4(row.scrollX, row.scrollY, row.wave, row.waveRate));
            material.SetVector("_FeedbackPrefs", new Vector4(row.flash / 100, row.blink, row.shine / 100, row.depth / 100));
            material.SetVector("_SurfacePrefs", new Vector4(row.emissionGain / 100, row.refraction,
                row.textures.Any(link => link.slot == "noise") ? 1 : 0, row.textures.Any(link => link.slot == "normalMap") ? 1 : 0));
            var count = row.palette?.Length ?? 0;
            material.SetVector("_MaterialFlags", new Vector4(row.textures.Any(link => link.slot == "emissionMap") ? 1 : 0, count, readScene ? 1 : 0, 0));
            var source = new Vector4[16];
            var target = new Vector4[16];
            for (var i = 0; i < count; i++) { source[i] = ColorVector(row.palette[i].from); target[i] = ColorVector(row.palette[i].to); }
            material.SetVectorArray("_PaletteSource", source);
            material.SetVectorArray("_PaletteTarget", target);
            return material;
        }
        catch { UnityEngine.Object.DestroyImmediate(material); throw; }
    }

    private static Vector4 ColorVector(int hex) => new Vector4((hex >> 16 & 255) / 255f, (hex >> 8 & 255) / 255f, (hex & 255) / 255f, 1);

    private static void SetColor(Material material, string property, string value)
    {
        if (ColorUtility.TryParseHtmlString(value, out var color)) material.SetColor(property, color);
    }
}
