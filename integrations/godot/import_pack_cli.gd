extends SceneTree

func _initialize() -> void:
	var arguments := OS.get_cmdline_user_args()
	if arguments.is_empty() or arguments.size() > 2:
		printerr("Usage: godot --headless --path PROJECT --script res://import_pack_cli.gd -- res://export.pack.json [res://generated]")
		quit(2)
		return
	var output := arguments[1] if arguments.size() == 2 else ""
	var report := GSpecPackImport.import_pack(arguments[0], output)
	print(JSON.stringify(report, "  "))
	var failures := report.has("error")
	for item: Dictionary in report.get("items", []):
		failures = failures or item["mode"] == "error"
	quit(1 if failures else 0)
