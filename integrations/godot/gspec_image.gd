extends RefCounted


static func load_asset(descriptor_path: String) -> Variant:
	var data = JSON.parse_string(FileAccess.get_file_as_string(descriptor_path))
	if not (data is Dictionary) or data.get("version") != 1:
		return null
	var file = data.get("file", "")
	if not (file is String) or not file.ends_with(".png") or file.get_file() != file or "\\" in file or ":" in file:
		return null
	var texture := load(descriptor_path.get_base_dir().path_join(file)) as Texture2D
	if not texture or texture.get_width() != data.get("width") or texture.get_height() != data.get("height"):
		return null
	if data.get("kind") in ["texture", "palette", "mask"]:
		return texture
	if data.get("kind") != "sprite":
		return null
	var border = data.get("border")
	var pivot = data.get("pivot")
	if not (border is Dictionary and pivot is Dictionary) or not border.has_all(["left", "top", "right", "bottom"]) or not pivot.has_all(["x", "y"]):
		return null
	for side in ["left", "top", "right", "bottom"]:
		if not (border[side] is float or border[side] is int) or border[side] < 0 or border[side] != floor(border[side]):
			return null
	if border.left + border.right >= texture.get_width() or border.top + border.bottom >= texture.get_height():
		return null
	if border.left + border.top + border.right + border.bottom > 0:
		var panel := NinePatchRect.new()
		panel.texture = texture
		panel.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		panel.patch_margin_left = int(border.left)
		panel.patch_margin_top = int(border.top)
		panel.patch_margin_right = int(border.right)
		panel.patch_margin_bottom = int(border.bottom)
		panel.size = texture.get_size()
		return panel
	if not (pivot.x is float or pivot.x is int) or not (pivot.y is float or pivot.y is int):
		return null
	if pivot.x < 0 or pivot.y < 0 or pivot.x > texture.get_width() or pivot.y > texture.get_height():
		return null
	var sprite := Sprite2D.new()
	sprite.texture = texture
	sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	sprite.centered = false
	sprite.offset = -Vector2(pivot.x, pivot.y)
	return sprite
