class_name GSpecPlayback
extends Node2D

signal marker_reached(name: StringName, milliseconds: float)
signal finished

@export var sprite: AnimatedSprite2D
@export var audio_player: AudioStreamPlayer2D
@export var timing: Dictionary = {}

var _manifest: Dictionary = {}
var _rows: Array = []
var _markers: Array = []
var _elapsed := 0.0
var _duration := 0.0
var _frame := 0
var _marker := 0
var _revision := 0


func _ready() -> void:
	set_process(false)
	if not timing.is_empty():
		_configure_timing(timing)


func load_effect(manifest_path: String) -> Error:
	if not is_instance_valid(sprite):
		return ERR_UNCONFIGURED
	stop()
	var status := GSpecFrames.load_frames(manifest_path, sprite)
	if status != OK:
		return status
	timing = sprite.get_meta(&"gspec_manifest")
	_configure_timing(timing)
	var wav := String(_manifest.get("audio", ""))
	if is_instance_valid(audio_player):
		audio_player.stream = null
	if wav.is_empty():
		return OK
	if wav != wav.get_file() or "\\" in wav or not wav.ends_with(".wav"):
		return ERR_INVALID_DATA
	var wav_path := manifest_path.get_base_dir().path_join(wav)
	var stream: AudioStream
	if ResourceLoader.exists(wav_path, "AudioStream"):
		stream = ResourceLoader.load(wav_path, "AudioStream") as AudioStream
	elif FileAccess.file_exists(wav_path):
		stream = AudioStreamWAV.load_from_file(wav_path)
	if stream == null:
		return ERR_FILE_CANT_OPEN
	if not is_instance_valid(audio_player):
		audio_player = AudioStreamPlayer2D.new()
		add_child(audio_player)
	audio_player.stream = stream
	return OK


func _configure_timing(data: Dictionary) -> void:
	_manifest = data
	_rows = _manifest.get("frames", [])
	_markers = _manifest.get("markers", [])
	if _rows.is_empty():
		return
	var last: Dictionary = _rows.back()
	_duration = float(last["timeMs"]) + float(last["durationMs"])


func play() -> void:
	if _rows.is_empty():
		return
	stop()
	_elapsed = 0
	_frame = 0
	_marker = 0
	sprite.frame = 0
	if is_instance_valid(audio_player) and audio_player.stream:
		audio_player.play()
	set_process(true)
	_advance(0)


func stop() -> void:
	_revision += 1
	set_process(false)
	if is_instance_valid(sprite):
		sprite.pause()
	if is_instance_valid(audio_player):
		audio_player.stop()


func frame_point(point_kind: String, point_name: String) -> Variant:
	if _rows.is_empty():
		return null
	var key := "motionPivots" if point_kind == "motion" else "attachments"
	var point: Variant = _rows[_frame].get(key, {}).get(point_name)
	if point is Dictionary:
		return Vector2(float(point["x"]), float(point["y"]))
	return null


func _process(delta: float) -> void:
	_advance(delta * 1000.0)


func _advance(milliseconds: float) -> void:
	_elapsed = minf(_elapsed + milliseconds, _duration)
	while _frame + 1 < _rows.size() and float(_rows[_frame + 1]["timeMs"]) <= _elapsed:
		_frame += 1
	sprite.frame = _frame
	var revision := _revision
	while _marker < _markers.size() and float(_markers[_marker]["timeMs"]) <= _elapsed:
		var mark: Dictionary = _markers[_marker]
		_marker += 1
		marker_reached.emit(StringName(mark["name"]), float(mark["timeMs"]))
		if revision != _revision:
			return
	if _elapsed >= _duration:
		set_process(false)
		finished.emit()
