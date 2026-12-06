using System;
using UnityEngine;
using UnityEngine.Tilemaps;

public sealed class GSpecTerrainTile : TileBase
{
    [Serializable]
    public sealed class Cell
    {
        public int mask, variant;
        public Sprite[] frames;
    }

    private static readonly Vector3Int[] Neighbors =
    {
        Vector3Int.up, Vector3Int.right, Vector3Int.down, Vector3Int.left,
        Vector3Int.up + Vector3Int.right, Vector3Int.down + Vector3Int.right,
        Vector3Int.down + Vector3Int.left, Vector3Int.up + Vector3Int.left
    };
    private static readonly int[] AdjacentSides = { 3, 6, 12, 9 };

    public string terrain, materialTag, soundKey, collision;
    public int fps, variants, chance;
    public uint seed;
    public Cell[] cells;
    public Vector2[] physicsShape;

    public override void RefreshTile(Vector3Int position, ITilemap map)
    {
        map.RefreshTile(position);
        foreach (var offset in Neighbors) map.RefreshTile(position + offset);
    }

    public override void GetTileData(Vector3Int position, ITilemap map, ref TileData data)
    {
        var cell = Select(position, map);
        if (cell == null || cell.frames.Length == 0) return;
        data.sprite = cell.frames[0];
        data.color = Color.white;
        data.transform = Matrix4x4.identity;
        data.flags = TileFlags.LockTransform | TileFlags.LockColor;
        data.colliderType = collision == "solid" || collision == "wall" ? Tile.ColliderType.Sprite : Tile.ColliderType.None;
    }

    public override bool GetTileAnimationData(Vector3Int position, ITilemap map, ref TileAnimationData data)
    {
        var cell = Select(position, map);
        if (cell == null || cell.frames.Length < 2) return false;
        data.animatedSprites = cell.frames;
        data.animationSpeed = fps;
        return true;
    }

    private Cell Select(Vector3Int position, ITilemap map)
    {
        var mask = 0;
        if (!string.IsNullOrEmpty(terrain))
        {
            for (var i = 0; i < Neighbors.Length; i++)
                if (map.GetTile(position + Neighbors[i]) is GSpecTerrainTile other && other.terrain == terrain) mask |= 1 << i;
            for (var i = 0; i < AdjacentSides.Length; i++)
                if ((mask & AdjacentSides[i]) != AdjacentSides[i]) mask &= ~(16 << i);
        }
        var random = Hash(seed, position.x, -position.y);
        var variant = variants > 1 && random % 100 < chance ? (int)((random >> 8) % (variants - 1)) + 1 : 0;
        return Array.Find(cells, cell => cell.mask == mask && cell.variant == variant);
    }

    private static uint Hash(uint seed, int x, int y)
    {
        unchecked
        {
            var value = seed ^ ((uint)x * 1597334677u) ^ ((uint)y * 3812015801u);
            value = (value ^ (value >> 16)) * 0x7feb352du;
            value = (value ^ (value >> 15)) * 0x846ca68bu;
            return value ^ (value >> 16);
        }
    }

    public void AddOneWayPlatform(Transform parent, Vector3 center)
    {
        if (collision != "platform") return;
        var platform = new GameObject(name + " one-way platform");
        platform.transform.SetParent(parent, false);
        platform.transform.position = center;
        var shape = platform.AddComponent<PolygonCollider2D>();
        shape.points = physicsShape;
        shape.usedByEffector = true;
        platform.AddComponent<PlatformEffector2D>().useOneWay = true;
    }
}
