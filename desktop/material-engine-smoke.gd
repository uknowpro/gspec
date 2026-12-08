extends SceneTree

const GSpec = preload("res://gspec_material.gd")


func _initialize() -> void:
	call_deferred("_check")


func _check() -> void:
	var descriptor: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://pack/prismatic_breach.material.json"))
	var material := GSpec.load_material("res://pack/prismatic_breach.material.json")
	if material == null or material.shader.get_shader_uniform_list().size() < 15:
		printerr("GSpec material shader did not load.")
		quit(1)
		return
	var scene := SubViewport.new()
	scene.size = Vector2i(96, 96)
	scene.transparent_bg = false
	scene.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(scene)
	var background := Sprite2D.new()
	background.texture = load("res://pack/bulkhead.png")
	background.centered = false
	scene.add_child(background)
	var lens := Sprite2D.new()
	lens.texture = load("res://pack/ion_core.png")
	lens.centered = false
	lens.material = material
	lens.z_index = 1
	scene.add_child(lens)
	material.set_shader_parameter("material_time", float(descriptor.bake.timeMs) / 1000.0)
	for index in range(4):
		await RenderingServer.frame_post_draw
	var frame := scene.get_texture().get_image()
	var baked := (load("res://pack/" + String(descriptor.bake.file)) as Texture2D).get_image()
	var fallback := (load("res://pack/" + String(descriptor.bake.fallback)) as Texture2D).get_image()
	if frame == null or frame.get_size() != baked.get_size():
		printerr("The rendered scene is missing or has the wrong dimensions.")
		quit(1)
		return
	var backdrop := background.texture.get_image()
	var changed := 0
	var difference := 0.0
	for y in range(frame.get_height()):
		for x in range(frame.get_width()):
			var live := frame.get_pixel(x, y)
			difference += _distance(live, baked.get_pixel(x, y))
			if _distance(live, backdrop.get_pixel(x, y)) > 0.14:
				changed += 1
	var mean := difference / float(frame.get_width() * frame.get_height())
	if changed < 1600 or mean > 0.13 or fallback.get_pixel(0, 0).a != 0.0:
		printerr("Material frame differs from the bake. Changed pixels: ", changed, " Mean RGB distance: ", mean)
		quit(1)
		return
	GSpec.set_lighting_direction(material, float(descriptor.lightAngle) + 90.0, float(descriptor.spriteAngle))
	for index in range(2):
		await RenderingServer.frame_post_draw
	var moved := scene.get_texture().get_image()
	var light_change := 0
	for y in range(20, 75):
		for x in range(20, 75):
			if _distance(frame.get_pixel(x, y), moved.get_pixel(x, y)) > 0.016:
				light_change += 1
	if light_change < 120:
		printerr("Moving the light did not relight the material: ", light_change)
		quit(1)
		return
	frame.save_png("res://godot.png")
	print("Godot material matched the PNG bake. Changed pixels: ", changed, ". Mean RGB distance: ", mean)
	quit()


func _distance(a: Color, b: Color) -> float:
	return (absf(a.r - b.r) + absf(a.g - b.g) + absf(a.b - b.b)) / 3.0
