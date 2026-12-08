class_name GSpecMaterial
extends RefCounted

const Source = preload("gspec_sprite_material.gdshader")


static func _color(value: int) -> Vector4:
	return Vector4(float((value >> 16) & 255) / 255.0, float((value >> 8) & 255) / 255.0, float(value & 255) / 255.0, 1.0)


static func set_lighting_direction(material: ShaderMaterial, light_angle: float, sprite_angle: float) -> void:
	var angle := deg_to_rad(light_angle - sprite_angle)
	material.set_shader_parameter("light_vector", Vector2(cos(angle), sin(angle)) * 0.5104)


static func load_material(path: String, read_scene: bool = true) -> ShaderMaterial:
	var spec: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not spec is Dictionary or spec.get("version") != 1 or spec.get("kind") != "gspec-sprite-material":
		return null
	var material := ShaderMaterial.new()
	material.shader = Source
	var textures := {}
	var slots := {"sprite": "sprite_tex", "noise": "noise_tex", "normalMap": "normal_tex", "emissionMap": "emission_tex",
		"effectMask": "effect_mask", "distortionMap": "distortion_tex"}
	for row: Dictionary in spec.get("textures", []):
		var slot := String(row.get("slot", ""))
		if not slots.has(slot):
			continue
		var file := String(row.get("file", ""))
		if file.is_empty() or "\\" in file or ":" in file:
			return null
		for segment in file.split("/"):
			if segment in ["", ".", ".."]:
				return null
		var texture := load(path.get_base_dir().path_join(file)) as Texture2D
		if texture == null:
			return null
		textures[slot] = texture
		material.set_shader_parameter(slots[slot], texture)
	if not textures.has("sprite"):
		return null
	material.set_shader_parameter("pixel_size", Vector2.ONE / textures.sprite.get_size())
	for pair in [["tint", "tint"], ["outlineColor", "outline_color"], ["edgeColor", "edge_color"], ["flashColor", "flash_color"], ["emissionColor", "emission_color"]]:
		material.set_shader_parameter(pair[1], Color.from_string(String(spec.get(pair[0], "#FFFFFF")), Color.WHITE))
	var position := ["outside", "inside", "both"].find(spec.get("outlinePosition"))
	material.set_shader_parameter("outline_params", Vector4(spec.get("outlineWidth", 0), spec.get("outlineFeather", 0), maxi(0, position), 1 if spec.get("wrap") == "repeat" else 0))
	material.set_shader_parameter("dissolve_prefs", Vector4(spec.get("dissolve", 0) / 100.0, deg_to_rad(spec.get("dissolveAngle", 0)), spec.get("edgeWidth", 0) / 100.0, spec.get("edgeGlow", 0) / 100.0))
	material.set_shader_parameter("color_prefs", Vector4(1.0 + spec.get("brightness", 0) / 100.0, 1.0 + spec.get("saturation", 0) / 100.0, deg_to_rad(spec.get("hue", 0)), spec.get("paletteTolerance", 0) / 100.0))
	material.set_shader_parameter("motion_prefs", Vector4(spec.get("scrollX", 0), spec.get("scrollY", 0), spec.get("wave", 0), spec.get("waveRate", 1)))
	material.set_shader_parameter("feedback_prefs", Vector4(spec.get("flash", 0) / 100.0, spec.get("blink", 0), spec.get("shine", 0) / 100.0, spec.get("depth", 0) / 100.0))
	material.set_shader_parameter("surface_prefs", Vector4(spec.get("emissionGain", 0) / 100.0, spec.get("refraction", 0), 1 if textures.has("noise") else 0, 1 if textures.has("normalMap") else 0))
	set_lighting_direction(material, float(spec.get("lightAngle", -55.375)), float(spec.get("spriteAngle", 0)))
	var regions := ["all", "interior", "edge", "padding"]
	var mask_flags := int(textures.has("effectMask")) + 2 * int(textures.has("distortionMap"))
	material.set_shader_parameter("mask_prefs", Vector4(maxi(0, regions.find(spec.get("waveRegion"))),
		maxi(0, regions.find(spec.get("glowRegion"))), maxi(0, regions.find(spec.get("dissolveRegion"))), mask_flags))
	material.set_shader_parameter("phase_prefs", Vector4(deg_to_rad(spec.get("wavePhase", 0)), deg_to_rad(spec.get("glowPhase", 0)),
		spec.get("dissolvePhase", 0) / 360.0, spec.get("glowRate", 0)))
	material.set_shader_parameter("composition_prefs", Vector4(spec.get("refractionFeather", 0), clampi(int(spec.get("refractionPasses", 1)), 1, 4),
		spec.get("edgeRepair", 0) / 100.0, int(spec.get("glowBlend") == "screen")))
	var palette: Array = spec.get("palette", [])
	if palette.size() > 16:
		return null
	var input := PackedVector4Array()
	var output := PackedVector4Array()
	input.resize(16)
	output.resize(16)
	for index in range(palette.size()):
		input[index] = _color(int(palette[index].get("from", 0)))
		output[index] = _color(int(palette[index].get("to", 0)))
	material.set_shader_parameter("palette_source", input)
	material.set_shader_parameter("palette_target", output)
	material.set_shader_parameter("material_flags", Vector4(1 if textures.has("emissionMap") else 0, palette.size(), 1 if read_scene else 0, 0))
	return material
