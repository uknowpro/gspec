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
