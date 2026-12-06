#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Tilemaps;

public static class GSpecTilesetImporter
{
    [Serializable] public sealed class Layout { public string view; public int width, height; public string[] cells; }
    [Serializable] private sealed class Tile { public string name, connect, material, sound, collision; public float[] polygon; public int fps, variants, chance; }
    [Serializable] private sealed class Entry { public string tile; public int mask, variant, column, row, frames; }
    [Serializable] private sealed class Spec
    {
        public string name, kind, image;
        public int version, size, padding, stride;
        public long seed;
        public Tile[] tiles;
        public Entry[] entries;
        public Layout[] layouts;
    }

    public static IReadOnlyDictionary<string, GSpecTerrainTile> Import(string jsonPath, out Layout[] layouts)
    {
        var spec = JsonUtility.FromJson<Spec>(File.ReadAllText(jsonPath));
        if (spec == null || spec.version != 1 || spec.kind != "gspec-tileset" || spec.size < 1 ||
            string.IsNullOrEmpty(spec.image) || Path.GetFileName(spec.image) != spec.image)
            throw new InvalidDataException("Expected a GSpec tileset descriptor.");
        layouts = spec.layouts;
        var directory = Path.GetDirectoryName(jsonPath).Replace('\\', '/');
        var imagePath = directory + "/" + spec.image;
        var importer = AssetImporter.GetAtPath(imagePath) as TextureImporter;
        if (importer == null) throw new InvalidDataException("Missing tile image: " + imagePath);
        if (importer.filterMode != FilterMode.Point || importer.textureCompression != TextureImporterCompression.Uncompressed ||
            importer.mipmapEnabled || importer.maxTextureSize < 4096 || importer.npotScale != TextureImporterNPOTScale.None)
        {
            importer.filterMode = FilterMode.Point;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.mipmapEnabled = false;
            importer.maxTextureSize = 4096;
            importer.npotScale = TextureImporterNPOTScale.None;
            importer.SaveAndReimport();
        }
        var texture = AssetDatabase.LoadAssetAtPath<Texture2D>(imagePath);
        var result = new Dictionary<string, GSpecTerrainTile>(StringComparer.Ordinal);
        var groups = spec.entries.ToLookup(entry => entry.tile, StringComparer.Ordinal);
        foreach (var tile in spec.tiles)
        {
            var product = ScriptableObject.CreateInstance<GSpecTerrainTile>();
            product.name = tile.name;
            product.terrain = tile.connect;
            product.materialTag = tile.material;
            product.soundKey = tile.sound;
            product.collision = tile.collision;
            product.fps = tile.fps;
            product.variants = tile.variants;
            product.chance = tile.chance;
            product.seed = (uint)spec.seed;
            product.physicsShape = Shape(tile, spec.size);
            product.cells = groups[tile.name].Select(entry => new GSpecTerrainTile.Cell
            {
                mask = entry.mask, variant = entry.variant,
                frames = Enumerable.Range(0, entry.frames).Select(i => Frame(spec, texture, tile, entry, i, product.physicsShape)).ToArray()
            }).ToArray();
            result.Add(tile.name, product);
        }
        return result;
    }

    public static void Paint(Tilemap map, Layout layout, IReadOnlyDictionary<string, GSpecTerrainTile> tiles, Transform platformParent = null)
    {
        map.ClearAllTiles();
        map.animationFrameRate = 1;
        for (var y = 0; y < layout.height; y++)
        for (var x = 0; x < layout.width; x++)
        {
            if (!tiles.TryGetValue(layout.cells[y * layout.width + x], out var tile)) continue;
            var position = new Vector3Int(x, -y, 0);
            map.SetTile(position, tile);
            if (platformParent != null) tile.AddOneWayPlatform(platformParent, map.GetCellCenterWorld(position));
        }
        map.RefreshAllTiles();
    }

    [MenuItem("Assets/GSpec/Create Tilemap Tiles")]
    private static void SaveTiles()
    {
        var descriptor = AssetDatabase.GetAssetPath(Selection.activeObject);
        if (!descriptor.EndsWith(".tileset.json", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Select a .tileset.json file in the Project window.");
        var tiles = Import(descriptor, out _);
        var directory = Path.GetDirectoryName(descriptor).Replace('\\', '/');
        var name = Path.GetFileNameWithoutExtension(descriptor).Replace(".tileset", "");
        foreach (var tile in tiles.Values)
        {
            var path = AssetDatabase.GenerateUniqueAssetPath(directory + "/" + name + "-" + tile.name + ".asset");
            AssetDatabase.CreateAsset(tile, path);
            foreach (var sprite in tile.cells.SelectMany(cell => cell.frames)) AssetDatabase.AddObjectToAsset(sprite, tile);
        }
        AssetDatabase.SaveAssets();
    }

    private static Vector2[] Shape(Tile tile, int size)
    {
        if (tile.polygon.Length != 0)
        {
            var points = new Vector2[tile.polygon.Length / 2];
            for (var i = 0; i < points.Length; i++)
                points[i] = new Vector2(tile.polygon[i * 2] / size - .5f, .5f - tile.polygon[i * 2 + 1] / size);
            return points;
        }
        var bottom = tile.collision == "platform" ? .25f : -.5f;
        return new[] { new Vector2(-.5f, .5f), new Vector2(.5f, .5f), new Vector2(.5f, bottom), new Vector2(-.5f, bottom) };
    }

    private static Sprite Frame(Spec spec, Texture2D texture, Tile tile, Entry entry, int index, Vector2[] shape)
    {
        var x = (entry.column + index) * spec.stride + spec.padding;
        var y = texture.height - entry.row * spec.stride - spec.padding - spec.size;
        var sprite = Sprite.Create(texture, new Rect(x, y, spec.size, spec.size), new Vector2(.5f, .5f), spec.size,
            0, SpriteMeshType.FullRect);
        sprite.name = tile.name + "-" + entry.mask + "-" + entry.variant + "-" + index;
        if (tile.collision == "solid" || tile.collision == "wall") sprite.OverridePhysicsShape(new[] { shape });
        return sprite;
    }
}
#endif
