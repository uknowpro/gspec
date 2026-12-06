@tool
class_name GSpecPackImport
extends RefCounted

static func import_pack(path: String, output: String = "") -> Dictionary:
	var descriptor: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not descriptor is Dictionary or descriptor.get("version") != 1 or descriptor.get("kind") != "gspec-pack":
		return {"error": "Expected a GSpec pack descriptor."}
	var folder := output if not output.is_empty() else path.get_base_dir().path_join("GSpecGenerated")
	if not folder.begins_with("res://") or not _relative(folder.trim_prefix("res://")):
		return {"error": "Place generated assets inside the Godot project."}
	var status := DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(folder))
	if status != OK:
		return {"error": error_string(status)}
	var root := GSpecPackPlayer.new()
	root.name = "GSpecPreview"
	var items: Array[Dictionary] = []
	var used := {}
	var preferred: StringName
	for group: Dictionary in descriptor.get("inventory", []):
		for name: String in group.get("files", []):
			if used.has(name) or not _relative(name):
				continue
			used[name] = true
			var file := path.get_base_dir().path_join(name)
			var item := _import_item(file, group, folder, root)
			if not item.is_empty():
				items.push_back(item)
				if item.get("mode") == "playback" and (preferred.is_empty() or group.get("type") == "sequence"):
					preferred = item["playback"]
	root.autoplay = preferred
	var packed := PackedScene.new()
	status = packed.pack(root)
	root.free()
	if status != OK:
		return {"error": error_string(status)}
	var preview := folder.path_join("Preview.tscn")
	status = save_stable(packed, preview)
	if status != OK:
		return {"error": error_string(status)}
	var report := {"version": 1, "source": path, "preview": preview, "engine": Engine.get_version_info()["string"], "items": items}
	var log := FileAccess.open(folder.path_join("import-report.json"), FileAccess.WRITE)
	if log == null:
		return {"error": "Could not write the Godot import report."}
	log.store_string(JSON.stringify(report, "  "))
	return report

static func save_stable(resource: Resource, path: String) -> Error:
	var uid := ResourceSaver.get_resource_id_for_path(path)
	if uid == ResourceUID.INVALID_ID and FileAccess.file_exists(path):
		uid = ResourceLoader.get_resource_uid(path)
	var result := ResourceSaver.save(resource, path)
	if result != OK:
		return result
	if uid == ResourceUID.INVALID_ID:
		uid = ResourceUID.create_id()
	result = ResourceSaver.set_uid(path, uid)
	if result == OK:
		if ResourceUID.has_id(uid):
			ResourceUID.set_id(uid, path)
		else:
			ResourceUID.add_id(uid, path)
	return result

static func _relative(path: String) -> bool:
	if path.is_empty() or path.is_absolute_path() or "\\" in path or ":" in path:
		return false
	for part: String in path.split("/"):
		if part.is_empty() or part == "." or part == "..":
			return false
	return true

static func _import_item(file: String, group: Dictionary, folder: String, root: GSpecPackPlayer) -> Dictionary:
	var stem := file.get_file().get_basename().get_basename()
	if file.ends_with(".frames.json"):
		return _playback(file, group, folder, root)
	if file.ends_with(".ui.json"):
		return _ui(file, folder, root)
	if file.ends_with(".material.json"):
		var path := folder.path_join(stem + "-Material.tres")
		var material := GSpecMaterial.load_material(file)
		return _result(file, "shader-material", path, save_stable(material, path) if material != null else ERR_INVALID_DATA)
	if file.ends_with(".tileset.json"):
		var path := folder.path_join(stem + "-TileSet.tres")
		var product := GSpecTileset.load_file(file)
		return _result(file, "tile-set", path, save_stable(product.tileset, path) if product != null else ERR_INVALID_DATA)
	if file.ends_with(".wav"):
		var stream := ResourceLoader.load(file, "AudioStream") as AudioStream
		if stream == null:
			return _result(file, "audio", file, ERR_CANT_OPEN)
		return _result(file, "audio", file, OK)
	if file.ends_with(".environment.json"):
		return {"source": file, "mode": "baked-environment", "note": "Use the scene PNG or attach the exported environment layers."}
	if file.ends_with(".gamekit.json"):
		return {"source": file, "mode": "data", "note": "Meshes import natively. The game supplies prefab event behavior."}
	if file.ends_with(".vfx.json") or file.ends_with(".director.json") or file.ends_with(".actor.json") or file.ends_with(".score.json"):
		return {"source": file, "mode": "data", "note": "The baked export covers playback. Use the live planner for parameterized timing or scene changes."}
	if file.ends_with(".codec.json"):
		return {"source": file, "mode": "skip", "note": "The original PNG or WAV is available."}
	return {}

static func _playback(file: String, group: Dictionary, folder: String, root: GSpecPackPlayer) -> Dictionary:
	var player := GSpecPlayback.new()
	var sprite := AnimatedSprite2D.new()
	player.add_child(sprite)
	sprite.name = "Sprite"
	player.sprite = sprite
	var audio := AudioStreamPlayer2D.new()
	player.add_child(audio)
	audio.name = "Audio"
	player.audio_player = audio
	var status := player.load_effect(file)
	if status != OK:
		player.free()
		return _result(file, "playback", "", status)
	var name := String(group.get("name", file.get_file().get_basename().get_basename()))
	if not _relative(name) or name.get_file() != name:
		player.free()
		return _result(file, "playback", "", ERR_INVALID_DATA)
	var frames_path := folder.path_join(name + "-Frames.tres")
	status = save_stable(sprite.sprite_frames, frames_path)
	if status != OK:
		player.free()
		return _result(file, "playback", frames_path, status)
	sprite.sprite_frames = ResourceLoader.load(frames_path, "SpriteFrames", ResourceLoader.CACHE_MODE_REPLACE) as SpriteFrames
	if sprite.sprite_frames == null:
		player.free()
		return _result(file, "playback", frames_path, ERR_CANT_OPEN)
	player.name = name
	root.add_child(player)
	player.owner = root
	sprite.owner = root
	audio.owner = root
	root.players[name] = root.get_path_to(player)
	root.start_events["play_" + name] = name
	if not root.stop_events.has(&"stop"):
		root.stop_events.push_back(&"stop")
	var result := _result(file, "playback", frames_path, OK)
	result["playback"] = name
	result["note"] = "Baked texture and audio playback with markers. An optional live planner handles dynamic events."
	return result

static func _ui(file: String, folder: String, root: GSpecPackPlayer) -> Dictionary:
	var descriptor: Variant = JSON.parse_string(FileAccess.get_file_as_string(file))
	if not descriptor is Dictionary or not descriptor.get("widgets") is Array:
		return _result(file, "ui", "", ERR_INVALID_DATA)
	var panel := Control.new()
	panel.name = file.get_file().get_basename().get_basename()
	for entry: Dictionary in descriptor["widgets"]:
		var widget := GSpecUI.create(file, entry["name"])
		if widget == null:
			panel.free()
			return _result(file, "ui", "", ERR_INVALID_DATA)
		widget.name = entry["name"]
		widget.position = Vector2(12 + (panel.get_child_count() % 4) * 108, 12 + int(panel.get_child_count() / 4.0) * 52)
		panel.add_child(widget)
		_set_owner(widget, panel)
	var view := PackedScene.new()
	var status := view.pack(panel)
	panel.free()
	if status != OK:
		return _result(file, "ui", "", status)
	var path := folder.path_join(file.get_file().get_basename().get_basename() + "-UI.tscn")
	status = save_stable(view, path)
	if status == OK:
		var saved := ResourceLoader.load(path, "PackedScene", ResourceLoader.CACHE_MODE_REPLACE) as PackedScene
		if saved == null:
			return _result(file, "ui", path, ERR_CANT_OPEN)
		var layer := CanvasLayer.new()
		layer.name = path.get_file().get_basename()
		root.add_child(layer)
		layer.owner = root
		var instance := saved.instantiate()
		layer.add_child(instance)
		instance.owner = root
	return _result(file, "ui", path, status)

static func _set_owner(node: Node, owner: Node) -> void:
	node.owner = owner
	for child in node.get_children():
		_set_owner(child, owner)

static func _result(source: String, mode: String, path: String, status: Error) -> Dictionary:
	if status != OK:
		return {"source": source, "mode": "error", "note": error_string(status)}
	return {"source": source, "mode": mode, "asset": path}
