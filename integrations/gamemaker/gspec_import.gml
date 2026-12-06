/// Load GSpec Included Files from a directory with a trailing slash.
function gspec_load(_folder) {
    var _manifest = file_text_open_read(_folder + "gspec.gamemaker.json");
    var _data = json_parse(file_text_read_string(_manifest));
    file_text_close(_manifest);
    for (var _clip = 0; _clip < array_length(_data.clips); _clip++) {
        var _item = _data.clips[_clip];
        for (var _frame = 0; _frame < array_length(_item.frames); _frame++) {
            var _cel = _item.frames[_frame];
            _cel.handle = sprite_add(_folder + _cel.file, 1, false, false,
                round(_item.origin[0]), round(_item.origin[1]));
        }
    }
    return _data;
}

/// Frame selection uses elapsed milliseconds and authored exposure lengths.
function gspec_frame(_clip, _elapsed_ms) {
    var _last = _clip.frames[array_length(_clip.frames) - 1];
    var _duration = _last.timeMs + _last.durationMs;
    var _time = max(0, _elapsed_ms);
    if (_clip.loop && _duration > 0) _time = _time mod _duration;
    for (var _frame = array_length(_clip.frames) - 1; _frame >= 0; _frame--) {
        var _cel = _clip.frames[_frame];
        if (_time >= _cel.timeMs) return _cel.handle;
    }
    return _clip.frames[0].handle;
}

function gspec_unload(_archive) {
    for (var _i = 0; _i < array_length(_archive.clips); _i++) {
        var _clip = _archive.clips[_i];
        for (var _frame = 0; _frame < array_length(_clip.frames); _frame++) {
            var _handle = _clip.frames[_frame].handle;
            if (sprite_exists(_handle)) sprite_delete(_handle);
        }
    }
}
