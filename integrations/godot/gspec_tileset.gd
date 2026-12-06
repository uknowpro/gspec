class_name GSpecTileset
extends RefCounted
## Read a .tileset.json export copied into a Godot project.

const OFFSETS := [Vector2i.UP, Vector2i.RIGHT, Vector2i.DOWN, Vector2i.LEFT,
	Vector2i(1, -1), Vector2i(1, 1), Vector2i(-1, 1), Vector2i(-1, -1)]
const CORNERS := [3, 6, 12, 9]
const NEIGHBORS := [TileSet.CELL_NEIGHBOR_TOP_SIDE, TileSet.CELL_NEIGHBOR_RIGHT_SIDE,
	TileSet.CELL_NEIGHBOR_BOTTOM_SIDE, TileSet.CELL_NEIGHBOR_LEFT_SIDE,
	TileSet.CELL_NEIGHBOR_TOP_RIGHT_CORNER, TileSet.CELL_NEIGHBOR_BOTTOM_RIGHT_CORNER,
	TileSet.CELL_NEIGHBOR_BOTTOM_LEFT_CORNER, TileSet.CELL_NEIGHBOR_TOP_LEFT_CORNER]

var data: Dictionary
var tileset: TileSet
var tiles := {}
var entries := {}
var terrains := {}

static func load_file(path: String) -> GSpecTileset:
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not parsed is Dictionary or parsed.get("version") != 1 or parsed.get("kind") != "gspec-tileset":
		push_error("Invalid GSpec tileset: " + path)
		return null
	var atlas_name: String = parsed.get("image", "")
	if atlas_name.is_empty() or atlas_name.get_file() != atlas_name:
		push_error("Invalid GSpec tileset image path: " + path)
		return null
	var texture := ResourceLoader.load(path.get_base_dir().path_join(atlas_name)) as Texture2D
	if texture == null:
		return null
	var instance := GSpecTileset.new()
	instance.data = parsed
	instance._build(texture)
	return instance

func _build(texture: Texture2D) -> void:
	var size := int(data.size)
	var padding := int(data.padding)
	tileset = TileSet.new()
	tileset.tile_size = Vector2i(size, size)
	tileset.add_physics_layer()
	tileset.add_custom_data_layer()
	tileset.set_custom_data_layer_name(0, "material")
	tileset.set_custom_data_layer_type(0, TYPE_STRING)
	tileset.add_custom_data_layer()
	tileset.set_custom_data_layer_name(1, "sound")
	tileset.set_custom_data_layer_type(1, TYPE_STRING)
	tileset.add_custom_data_layer()
	tileset.set_custom_data_layer_name(2, "collision")
	tileset.set_custom_data_layer_type(2, TYPE_STRING)
	for tile: Dictionary in data.tiles:
		tiles[tile.name] = tile
		var group: String = tile.get("connect", "")
		if not group.is_empty() and not terrains.has(group):
			terrains[group] = terrains.size()
	if not terrains.is_empty():
		tileset.add_terrain_set()
		tileset.set_terrain_set_mode(0, TileSet.TERRAIN_MODE_MATCH_CORNERS_AND_SIDES)
		for group: String in terrains:
			tileset.add_terrain(0)
			tileset.set_terrain_name(0, terrains[group], group)
			tileset.set_terrain_color(0, terrains[group], Color.from_hsv(float(terrains[group]) * 0.618, 0.68, 0.83))
	var atlas := TileSetAtlasSource.new()
	atlas.texture = texture
	atlas.texture_region_size = Vector2i(size, size)
	atlas.margins = Vector2i(padding, padding)
	atlas.separation = Vector2i(2 * padding, 2 * padding)
	tileset.add_source(atlas, 0)
	for entry: Dictionary in data.entries:
		var coordinate := Vector2i(entry.column, entry.row)
		var tile: Dictionary = tiles[entry.tile]
		atlas.create_tile(coordinate)
		if int(entry.frames) > 1:
			atlas.set_tile_animation_columns(coordinate, int(entry.frames))
			atlas.set_tile_animation_frames_count(coordinate, int(entry.frames))
			atlas.set_tile_animation_speed(coordinate, float(tile.fps))
		var properties := atlas.get_tile_data(coordinate, 0)
		properties.set_custom_data("material", tile.material)
		properties.set_custom_data("sound", tile.get("sound", ""))
		properties.set_custom_data("collision", tile.collision)
		var group: String = tile.get("connect", "")
		if terrains.has(group):
			properties.terrain_set = 0
			properties.terrain = terrains[group]
			for i in NEIGHBORS.size():
				properties.set_terrain_peering_bit(NEIGHBORS[i], terrains[group] if int(entry.mask) & (1 << i) else -1)
			properties.probability = maxf(0.0001, (100.0 - tile.chance) if int(entry.variant) == 0 else float(tile.chance) / (tile.variants - 1.0))
		if tile.collision != "pass":
			var polygon := PackedVector2Array()
			var half := size * 0.5
			for i in range(0, tile.polygon.size(), 2):
				polygon.append(Vector2(tile.polygon[i] - half, tile.polygon[i + 1] - half))
			if polygon.is_empty():
				var bottom := -half + size * 0.25 if tile.collision == "platform" else half
				polygon = PackedVector2Array([Vector2(-half, -half), Vector2(half, -half), Vector2(half, bottom), Vector2(-half, bottom)])
			properties.set_collision_polygons_count(0, 1)
			properties.set_collision_polygon_points(0, 0, polygon)
			properties.set_collision_polygon_one_way(0, 0, tile.collision == "platform")
		entries[_key(entry.tile, entry.mask, entry.variant)] = coordinate

func paint_layout(layer: TileMapLayer, view: String) -> bool:
	for layout: Dictionary in data.layouts:
		if layout.view != view:
			continue
		layer.clear()
		layer.tile_set = tileset
		layer.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		for y in int(layout.height):
			for x in int(layout.width):
				set_cell(layer, Vector2i(x, y), layout.cells, int(layout.width), int(layout.height))
		return true
	return false

func set_cell(layer: TileMapLayer, point: Vector2i, cells: Array, width: int, height: int) -> void:
	var name := _at(cells, width, height, point)
	if not tiles.has(name):
		layer.erase_cell(point)
		return
	var tile: Dictionary = tiles[name]
	var group: String = tile.get("connect", "")
	var mask := 0
	if not group.is_empty():
		for i in OFFSETS.size():
			var neighbor: Dictionary = tiles.get(_at(cells, width, height, point + OFFSETS[i]), {})
			if neighbor.get("connect") == group:
				mask |= 1 << i
		for i in CORNERS.size():
			if mask & int(CORNERS[i]) != int(CORNERS[i]):
				mask &= ~(16 << i)
	var random := _hash(int(data.seed), point)
	var variant := 0
	if int(tile.variants) > 1 and random % 100 < int(tile.chance):
		variant = (random >> 8) % (int(tile.variants) - 1) + 1
	layer.set_cell(point, 0, entries[_key(name, mask, variant)])

func _at(cells: Array, width: int, height: int, point: Vector2i) -> String:
	if point.x < 0 or point.x >= width or point.y < 0 or point.y >= height:
		return ""
	return cells[point.y * width + point.x]

func _hash(seed: int, point: Vector2i) -> int:
	var value := (seed ^ (point.x * 1597334677) ^ (point.y * 3812015801)) & 0xffffffff
	value = ((value ^ (value >> 16)) * 0x7feb352d) & 0xffffffff
	value = ((value ^ (value >> 15)) * 0x846ca68b) & 0xffffffff
	return (value ^ (value >> 16)) & 0xffffffff

func _key(name: String, mask: int, variant: int) -> String:
	return "%s/%s/%s" % [name, mask, variant]
