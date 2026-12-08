extends Node2D

signal gspec_crossing(kind: String, time_ms: float, point: Vector2)

@onready var zone: Area2D = $Zone
@onready var actor: CharacterBody2D = $Actor
var elapsed_ms := 0.0
var last_contact := Vector2.ZERO
var pulse := 0.0
var transitions: Array[Dictionary] = []
var checking := false

func _ready() -> void:
	checking = "--verify" in OS.get_cmdline_user_args()
	zone.body_entered.connect(_crossed.bind("enter"))
	zone.body_exited.connect(_crossed.bind("exit"))
	gspec_crossing.connect(_light_contact)

func _physics_process(delta: float) -> void:
	elapsed_ms += delta * 1000.0
	actor.velocity = Vector2(108, 0)
	actor.move_and_slide()
	pulse = maxf(0.0, pulse - delta * 2.2)
	queue_redraw()
	if checking and elapsed_ms > 1980.0:
		var local := Vector2(6, -9)
		var world := zone.to_global(local)
		var screen := zone.get_global_transform_with_canvas() * local
		var restored := zone.get_canvas_transform().affine_inverse() * screen
		var good: bool = transitions.size() == 2 and transitions[0].kind == "enter" and transitions[1].kind == "exit"
		good = good and world.distance_to(restored) < 0.001 and transitions[0].at < transitions[1].at
		print(JSON.stringify({"coordinates": {"local": [local.x, local.y], "world": [world.x, world.y],
			"camera": [screen.x, screen.y], "roundTripError": world.distance_to(restored)}, "crossings": transitions}))
		get_tree().quit(0 if good else 1)
	elif not checking and actor.position.x > 295.0:
		actor.position.x = 65.0

func _crossed(body: Node2D, kind: String) -> void:
	if body != actor:
		return
	var point := actor.global_position
	transitions.push_back({"kind": kind, "at": elapsed_ms, "x": point.x, "y": point.y})
	if transitions.size() > 16:
		transitions.pop_front()
	gspec_crossing.emit(kind, elapsed_ms, point)

func _light_contact(_kind: String, _time_ms: float, point: Vector2) -> void:
	last_contact = to_local(point)
	pulse = 1.0

func _draw() -> void:
	if zone == null or actor == null:
		return
	draw_rect(Rect2(zone.position - Vector2(60, 44), Vector2(120, 88)), Color("#28436a"))
	draw_rect(Rect2(zone.position - Vector2(60, 44), Vector2(120, 88)), Color("#9adbf0"), false, 2.0)
	draw_circle(actor.position, 5.0, Color("#e2b68a"))
	if pulse > 0.0:
		draw_arc(last_contact, 4.0 + 18.0 * (1.0 - pulse), 0, TAU, 24, Color(0.6, 0.92, 1.0, pulse), 2.0)
