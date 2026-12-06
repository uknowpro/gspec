class_name GSpecLivePlan
extends RefCounted


static func plan_effect(payload_json: String, options: Dictionary = {}, native_planner: Callable = Callable()) -> Dictionary:
	var request := JSON.stringify(options)
	var response: Variant
	if native_planner.is_valid():
		response = native_planner.call(payload_json, request)
	elif OS.has_feature("web"):
		var bridge := JavaScriptBridge.get_interface("GSpecRuntime")
		if bridge == null:
			return {"error": "Load the GSpec runtime module before planning."}
		response = bridge.planEngineJSON(payload_json, request)
	else:
		return {"error": "Assign a native JavaScript host callable or use the web bridge."}
	if not response is String:
		return {"error": "Expected a JSON response from the GSpec planner."}
	var data: Variant = JSON.parse_string(response)
	if not data is Dictionary or (not data.has("error") and int(data.get("version", 0)) != 1):
		return {"error": "Invalid GSpec plan."}
	return data


static func events_between(plan: Dictionary, previous_ms: float, current_ms: float) -> Array[Dictionary]:
	var selected: Array[Dictionary] = []
	for row: Dictionary in plan.get("events", []):
		var start := float(row["timeMs"])
		if start > current_ms:
			break
		if start > previous_ms:
			selected.push_back(row)
	return selected


static func apply_spatial_sound(cue: Dictionary, player: AudioStreamPlayer2D, low_pass: AudioEffectLowPassFilter = null, take_weight: float = 1.0, units_per_pixel: float = 1.0) -> void:
	var spatial: Dictionary = cue.get("spatial", {})
	if spatial.is_empty() or not is_instance_valid(player):
		return
	player.volume_db = linear_to_db(maxf(0.00001, float(cue.get("gain", 1.0)) * take_weight))
	player.attenuation = 0.0
	player.panning_strength = clampf(float(spatial.get("panStrength", 0.0)), 0.0, 1.0)
	var distance_limit := maxf(float(spatial.get("far", 0.0)), float(spatial.get("distance", 0.0)))
	if distance_limit > 0.0:
		player.max_distance = maxf(1.0, distance_limit * maxf(units_per_pixel, 0.00001) + 1.0)
	if is_instance_valid(low_pass):
		low_pass.cutoff_hz = clampf(float(spatial.get("lowPassHz", 20000.0)), 1.0, 20500.0)
