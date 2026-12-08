/// Load GSpec Included Files from a directory with a trailing slash.
function gspec_load(_folder) {
    var _manifest = file_text_open_read(_folder + "gspec.gamemaker.json");
    var _data = json_parse(file_text_read_string(_manifest));
    file_text_close(_manifest);
    for (var _clip = 0; _clip < array_length(_data.clips); _clip++) {
        var _item = _data.clips[_clip];
        if (!variable_struct_exists(_item, "markers")) _item.markers = [];
        var _last = _item.frames[array_length(_item.frames) - 1];
        _item.durationMs = _last.timeMs + _last.durationMs;
        for (var _frame = 0; _frame < array_length(_item.frames); _frame++) {
            var _cel = _item.frames[_frame];
            if (!variable_struct_exists(_cel, "offsetX")) _cel.offsetX = 0;
            if (!variable_struct_exists(_cel, "offsetY")) _cel.offsetY = 0;
            _cel.handle = sprite_add(_folder + _cel.file, 1, false, false,
                round(_item.origin[0]), round(_item.origin[1]));
        }
    }
    return _data;
}

/// Frame selection uses elapsed milliseconds and authored exposure lengths.
function gspec_frame(_clip, _elapsed_ms) {
    return gspec_cel(_clip, _elapsed_ms).handle;
}

function gspec_cel(_clip, _elapsed_ms) {
    var _last = _clip.frames[array_length(_clip.frames) - 1];
    var _duration = _last.timeMs + _last.durationMs;
    var _time = max(0, _elapsed_ms);
    if (_clip.loop && _duration > 0) _time = _time mod _duration;
    for (var _frame = array_length(_clip.frames) - 1; _frame >= 0; _frame--) {
        var _cel = _clip.frames[_frame];
        if (_time >= _cel.timeMs) return _cel;
    }
    return _clip.frames[0];
}

function gspec_draw(_clip, _elapsed_ms, _x, _y) {
    var _cel = gspec_cel(_clip, _elapsed_ms);
    draw_sprite(_cel.handle, 0, _x - _clip.origin[0] + round(_clip.origin[0]) + _cel.offsetX,
        _y - _clip.origin[1] + round(_clip.origin[1]) + _cel.offsetY);
}

function gspec_player(_clip, _sound) {
    return { clip: _clip, sound: _sound, voice: -1, elapsed: -1, marker: 0, scale: 1, playing: true };
}

function gspec_cancel(_player) {
    if (_player.voice != -1) audio_stop_sound(_player.voice);
    _player.voice = -1;
    _player.playing = false;
}

function gspec_rate(_player, _rate) {
    _player.scale = clamp(_rate, 0.5, 2);
    if (_player.voice != -1) audio_sound_pitch(_player.voice, _player.scale);
}

function gspec_step(_player, _delta, _on_marker) {
    if (!_player.playing) return;
    if (_player.elapsed < 0 && _player.sound != -1) {
        _player.voice = audio_play_sound(_player.sound, 1, false);
        audio_sound_pitch(_player.voice, _player.scale);
    }
    var _markers = _player.clip.markers;
    var _end = _player.clip.durationMs;
    _player.elapsed = min(_end, max(0, _player.elapsed) + _delta / 1000 * _player.scale);
    while (_player.marker < array_length(_markers) && _markers[_player.marker].timeMs <= _player.elapsed) {
        var _mark = _markers[_player.marker];
        _player.marker++;
        _on_marker(_mark);
        if (!_player.playing) return;
    }
    if (_player.elapsed >= _end) gspec_cancel(_player);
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
