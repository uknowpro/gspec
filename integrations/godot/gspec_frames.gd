class_name GSpecFrames
extends RefCounted


static func load_frames(manifest_path: String, sprite: AnimatedSprite2D) -> Error:
	var file := FileAccess.open(manifest_path, FileAccess.READ)
	if file == null:
		return FileAccess.get_open_error()
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	if not parsed is Dictionary or int(parsed.get("version", 0)) not in [1, 2]:
		return ERR_FILE_UNRECOGNIZED
	var manifest: Dictionary = parsed
	var version := int(manifest.get("version"))
	var rows: Variant = manifest.get("frames")
	var pivot: Variant = manifest.get("pivot")
	var fps := float(manifest.get("fps", 0.0))
	if not rows is Array or rows.is_empty() or not pivot is Dictionary or fps <= 0:
		return ERR_INVALID_DATA

	var frames := SpriteFrames.new()
	var animation_name := StringName(manifest.get("name", "effect"))
	if animation_name != &"default":
		frames.rename_animation(&"default", animation_name)
	frames.set_animation_speed(animation_name, fps)
	frames.set_animation_loop(animation_name, bool(manifest.get("loop", false)) or manifest.get("playback") == "loop")
	var pages := {}
	for row: Variant in rows:
		if not row is Dictionary:
			return ERR_INVALID_DATA
		var name := String(row.get("file", ""))
		if name.is_empty() or name != name.get_file() or "\\" in name or not name.ends_with(".png"):
			return ERR_INVALID_DATA
		if not pages.has(name):
			var png := manifest_path.get_base_dir().path_join(name)
			var texture: Texture2D
			if png.begins_with("res://") and ResourceLoader.exists(png, "Texture2D"):
				texture = ResourceLoader.load(png, "Texture2D", ResourceLoader.CACHE_MODE_IGNORE) as Texture2D
			if texture == null:
				var source := FileAccess.open(png, FileAccess.READ)
				if source == null:
					return FileAccess.get_open_error()
				var image := Image.new()
				var status := image.load_png_from_buffer(source.get_buffer(source.get_length()))
				if status != OK:
					return status
				texture = ImageTexture.create_from_image(image)
			pages[name] = texture
		var atlas: Texture2D = pages[name]
		var region := Rect2(float(row.get("x", -1)), float(row.get("y", -1)),
			float(row.get("width", 0)), float(row.get("height", 0)))
		var duration := float(row.get("durationMs", 0.0)) / 1000.0
		if region.size.x <= 0 or region.size.y <= 0 or duration <= 0 or not Rect2(Vector2.ZERO, atlas.get_size()).encloses(region):
			return ERR_INVALID_DATA
		var cel := AtlasTexture.new()
		cel.atlas = atlas
		cel.region = region
		cel.filter_clip = true
		if version == 2:
			var source_size := Vector2(float(manifest.get("width", 0)), float(manifest.get("height", 0)))
			var offset := Vector2(float(row.get("offsetX", -1)), float(row.get("offsetY", -1)))
			if not Rect2(Vector2.ZERO, source_size).encloses(Rect2(offset, region.size)):
				return ERR_INVALID_DATA
			cel.margin = Rect2(offset, source_size - region.size)
		frames.add_frame(animation_name, cel, duration * fps)

	sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	sprite.centered = false
	sprite.offset = -Vector2(float(pivot.get("x", 0)), float(pivot.get("y", 0)))
	sprite.sprite_frames = frames
	sprite.animation = animation_name
	sprite.set_meta(&"gspec_markers", manifest.get("markers", []))
	sprite.set_meta(&"gspec_manifest", manifest)
	return OK
