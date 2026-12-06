class_name GSpecUI
extends RefCounted


static func _asset_path(folder: String, relative: String) -> String:
	if relative.is_empty() or "\\" in relative or ":" in relative:
		return ""
	for part in relative.split("/"):
		if part in ["", ".", ".."]:
			return ""
	return folder.path_join(relative)


static func _texture(folder: String, images: Dictionary, name: String) -> Texture2D:
	if not images.has(name):
		return null
	var path := _asset_path(folder, String(images[name].get("file", "")))
	return load(path) as Texture2D if not path.is_empty() and ResourceLoader.exists(path) else null


static func create(manifest_path: String, widget_name: String) -> Control:
	var manifest: Variant = JSON.parse_string(FileAccess.get_file_as_string(manifest_path))
	if not manifest is Dictionary or manifest.get("version") != 1 or manifest.get("kind") != "gspec-ui":
		return null
	var images := {}
	for image: Dictionary in manifest.get("images", []):
		images[String(image.get("name", ""))] = image
	for widget: Dictionary in manifest.get("widgets", []):
		if widget.get("name") != widget_name:
			continue
		return _widget(manifest_path.get_base_dir(), images, widget)
	return null


static func _widget(folder: String, images: Dictionary, widget: Dictionary) -> Control:
	var control: Control
	match widget.get("kind"):
		"button":
			var states: Dictionary = widget.get("states", {})
			var button := TextureButton.new()
			button.texture_normal = _texture(folder, images, String(states.get("normal", "")))
			button.texture_hover = _texture(folder, images, String(states.get("hover", "")))
			button.texture_pressed = _texture(folder, images, String(states.get("pressed", "")))
			button.texture_disabled = _texture(folder, images, String(states.get("disabled", "")))
			button.texture_focused = _texture(folder, images, String(states.get("focus", "")))
			var audio := _asset_path(folder, String(widget.get("audioFile", "")))
			if not audio.is_empty() and ResourceLoader.exists(audio, "AudioStream"):
				var player := AudioStreamPlayer.new()
				player.stream = load(audio) as AudioStream
				button.add_child(player)
				button.pressed.connect(player.play)
			control = button
		"panel":
			var sprite := String(widget.get("sprite", ""))
			var panel := NinePatchRect.new()
			var border: Dictionary = images.get(sprite, {}).get("border", {})
			panel.texture = _texture(folder, images, sprite)
			panel.patch_margin_left = int(border.get("left", 0))
			panel.patch_margin_top = int(border.get("top", 0))
			panel.patch_margin_right = int(border.get("right", 0))
			panel.patch_margin_bottom = int(border.get("bottom", 0))
			control = panel
		"gauge":
			var gauge := TextureProgressBar.new()
			gauge.texture_under = _texture(folder, images, String(widget.get("track", "")))
			gauge.texture_progress = _texture(folder, images, String(widget.get("fill", "")))
			gauge.fill_mode = TextureProgressBar.FILL_CLOCKWISE if widget.get("shape") == "ring" else TextureProgressBar.FILL_LEFT_TO_RIGHT
			gauge.radial_initial_angle = 270.0
			gauge.value = float(widget.get("progress", 0))
			control = gauge
		"icon":
			var icon := TextureRect.new()
			icon.texture = _texture(folder, images, String(widget.get("sprite", "")))
			control = icon
	if is_instance_valid(control):
		control.name = StringName(widget.get("name", "Widget"))
		control.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	return control
