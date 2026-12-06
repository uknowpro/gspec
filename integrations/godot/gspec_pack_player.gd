class_name GSpecPackPlayer
extends Node2D

signal started(name: StringName)
signal stopped(name: StringName)
signal marker_reached(sequence: StringName, marker: StringName, milliseconds: float)
signal game_event(name: StringName)

@export var players: Dictionary = {}
@export var start_events: Dictionary = {}
@export var stop_events: Array[StringName] = []
@export var autoplay: StringName
var current: StringName
var _active: GSpecPlayback

func _ready() -> void:
	game_event.connect(handle_game_event)
	for name: String in players:
		var node := get_node_or_null(players[name]) as GSpecPlayback
		if node == null:
			continue
		node.visible = false
		node.marker_reached.connect(_forward_marker.bind(StringName(name)))
		node.finished.connect(_finished.bind(StringName(name)))
	if not autoplay.is_empty():
		play(autoplay)

func play(sequence: StringName) -> bool:
	var target := get_node_or_null(players.get(String(sequence), NodePath())) as GSpecPlayback
	if target == null:
		return false
	stop()
	_active = target
	current = sequence
	target.visible = true
	started.emit(current)
	if _active == target:
		target.play()
	return true

func stop() -> void:
	if _active == null:
		return
	var previous := current
	_active.stop()
	_active.visible = false
	_active = null
	current = &""
	stopped.emit(previous)

func handle_game_event(event: StringName) -> void:
	if stop_events.has(event):
		stop()
	var target: String = start_events.get(String(event), "")
	if not target.is_empty():
		play(StringName(target))

func _forward_marker(marker: StringName, milliseconds: float, sequence: StringName) -> void:
	if sequence == current:
		marker_reached.emit(sequence, marker, milliseconds)

func _finished(sequence: StringName) -> void:
	if sequence == current:
		stop()
