shader_type canvas_item;
render_mode unshaded;

uniform sampler2D sprite_tex : source_color, filter_nearest, repeat_disable;
uniform sampler2D normal_tex : filter_nearest, repeat_disable;
uniform sampler2D emission_tex : filter_nearest, repeat_disable;
uniform sampler2D noise_tex : filter_nearest, repeat_enable;
uniform sampler2D effect_mask : filter_nearest, repeat_disable;
uniform sampler2D distortion_tex : filter_nearest, repeat_disable;
uniform sampler2D scene_tex : hint_screen_texture, filter_nearest;
uniform vec2 pixel_size = vec2(0.01);
uniform vec4 tint : source_color = vec4(1.0);
uniform vec4 outline_color : source_color = vec4(0.05, 0.13, 0.21, 1.0);
uniform vec4 edge_color : source_color = vec4(0.96, 0.74, 0.42, 1.0);
uniform vec4 flash_color : source_color = vec4(1.0);
uniform vec4 emission_color : source_color = vec4(0.49, 0.93, 0.83, 1.0);
uniform vec4 outline_params;
uniform vec4 dissolve_prefs = vec4(0.0, 0.0, 0.04, 0.95);
uniform vec4 color_prefs = vec4(1.0, 1.0, 0.0, 0.0);
uniform vec4 motion_prefs = vec4(0.0, 0.0, 0.0, 1.0);
uniform vec4 feedback_prefs;
uniform vec4 surface_prefs;
uniform vec4 material_flags;
uniform vec4 mask_prefs;
uniform vec4 phase_prefs;
uniform vec4 composition_prefs = vec4(0.0, 1.0, 0.0, 0.0);
uniform vec2 light_vector = vec2(.29, -.42);
uniform vec4 palette_source[16];
uniform vec4 palette_target[16];
uniform float material_time = -1.0;

vec2 clipped_uv(vec2 uv) { return outline_params.w > 0.0 ? fract(uv) : clamp(uv, vec2(0.0), vec2(1.0)); }

const vec2 directions[8] = { vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1), vec2(.707, .707), vec2(-.707, .707), vec2(.707, -.707), vec2(-.707, -.707) };

vec4 uncut_pixel(vec2 uv) {
	if (outline_params.w == 0.0 && (uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0)) return vec4(0.0);
	return texture(sprite_tex, clipped_uv(uv));
}

float region(vec2 uv, float kind) {
	if (kind == 0.0) return 1.0;
	float low = uncut_pixel(uv).a;
	float high = low;
	for (int i = 0; i < 8; i++) {
		float alpha = uncut_pixel(uv + directions[i] * pixel_size).a;
		low = min(low, alpha);
		high = max(high, alpha);
	}
	return kind == 1.0 ? low : kind == 2.0 ? high - low : 1.0 - high;
}

float mask_value(vec2 uv) {
	if (mod(mask_prefs.w, 2.0) < 0.5) return 1.0;
	if (uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return 0.0;
	return texture(effect_mask, uv).a;
}

float cut_at(vec2 uv) { return dissolve_prefs.x * mask_value(uv) * region(uv, mask_prefs.z); }

float dissolve_field(vec2 uv) {
	float angle = dissolve_prefs.y;
	float n = surface_prefs.z > 0.0 ? texture(noise_tex, fract(uv + vec2(phase_prefs.z, 0.0))).r :
		0.5 + sin((uv.x + phase_prefs.z) * 37.0 + cos(uv.y * 21.0)) * cos(uv.y * 41.0 + uv.x * 11.0) * 0.5;
	return clamp(0.45 * n + 0.55 * (0.5 + dot(uv - 0.5, vec2(cos(angle), sin(angle)))), 0.0, 1.0);
}

vec4 sprite_pixel(vec2 uv) {
	vec4 pixel = uncut_pixel(uv);
	float cut = cut_at(uv);
	if (cut > 0.0 && (cut >= 1.0 || dissolve_field(uv) < cut)) pixel.a = 0.0;
	return pixel;
}

void fragment() {
	float t = material_time < 0.0 ? TIME : material_time;
	float phase = t * motion_prefs.w * TAU + phase_prefs.x;
	vec2 fluctuation = vec2(sin(UV.y * TAU * 3.0 + phase), cos(UV.x * TAU * 2.0 + phase));
	float wave = motion_prefs.z * mask_value(UV) * region(UV, mask_prefs.x);
	vec2 uv = UV + (motion_prefs.xy * t + fluctuation * vec2(1.0, .3) * wave) * pixel_size;
	vec4 pixel = sprite_pixel(uv);
	vec3 color = pixel.rgb;
	if (composition_prefs.z > 0.0 && pixel.a > 0.0 && pixel.a < .62) {
		vec4 best = uncut_pixel(uv);
		for (int i = 0; i < 8; i++) {
			vec4 near = uncut_pixel(uv + directions[i] * pixel_size);
			if (near.a > best.a) best = near;
		}
		color = mix(color, best.rgb, composition_prefs.z * (1.0 - pixel.a));
	}
	for (int i = 0; i < int(material_flags.y); i++) {
		vec3 distance = abs(color - palette_source[i].rgb);
		if (max(distance.r, max(distance.g, distance.b)) <= color_prefs.w + .001) { color = palette_target[i].rgb; break; }
	}
	color = mix(vec3(dot(color, vec3(.21, .72, .07))), color, color_prefs.y);
	float c = (1.0 - cos(color_prefs.z)) / 3.0;
	float s = sin(color_prefs.z) / sqrt(3.0);
	color = color * (1.0 - 2.0 * c) + color.gbr * (c - s) + color.brg * (c + s);
	if (surface_prefs.w > 0.0) {
		vec2 normal = texture(normal_tex, clipped_uv(uv)).rg * 2.0 - 1.0;
		float shade = clamp(.57 + dot(normal, light_vector) + sqrt(max(0.0, 1.0 - dot(normal, normal))) * .25, 0.0, 1.0);
		color *= mix(1.0, shade, feedback_prefs.w);
	}
	float flash = feedback_prefs.x * (feedback_prefs.y > 0.0 ? step(0.0, sin(t * feedback_prefs.y * TAU)) : 1.0);
	color = mix(color * color_prefs.x * tint.rgb, flash_color.rgb, flash);
	color += clamp(1.0 - abs(fract((uv.x + uv.y + t * 1.75) / 2.0) * 2.0 - 1.0) * 11.0, 0.0, 1.0) * feedback_prefs.z;
	float glow = material_flags.x > 0.0 ? texture(emission_tex, clipped_uv(uv)).a : mod(mask_prefs.w, 2.0);
	float glow_pulse = phase_prefs.w > 0.0 ? .5 + .5 * cos(phase_prefs.y + t * phase_prefs.w * TAU) : 1.0;
	vec3 halo = emission_color.rgb * surface_prefs.x * glow * mask_value(uv) * region(uv, mask_prefs.y) * glow_pulse;
	float cut = cut_at(uv);
	if (cut > 0.0 && dissolve_prefs.z > 0.0) {
		float distance = dissolve_field(uv) - cut;
		halo += edge_color.rgb * dissolve_prefs.w * step(0.0, distance) * clamp(1.0 - distance / dissolve_prefs.z, 0.0, 1.0);
	}
	color = composition_prefs.w > 0.0 ? clamp(color, vec3(0.0), vec3(1.0)) + (1.0 - clamp(color, vec3(0.0), vec3(1.0))) * clamp(halo, vec3(0.0), vec3(1.0)) : color + halo;
	if (outline_params.x > 0.0) {
		float a_min = 1.0;
		float a_max = 0.0;
		for (int i = 0; i < 8; i++) {
			vec2 delta = directions[i] * pixel_size;
			float outer = sprite_pixel(uv + delta * outline_params.x).a;
			float inner = outline_params.y > 0.0 ? sprite_pixel(uv + delta * max(0.0, outline_params.x - outline_params.y)).a : outer;
			float alpha = .55 * outer + .45 * inner;
			a_min = min(a_min, alpha);
			a_max = max(a_max, alpha);
		}
		float stroke = max(0.0, (outline_params.z != 0.0 ? pixel.a - a_min : 0.0) + (outline_params.z != 1.0 ? a_max - pixel.a : 0.0));
		pixel.a = max(pixel.a, stroke);
		color = mix(color, outline_color.rgb, stroke / max(.00001, pixel.a));
	}
	if (material_flags.z > 0.0 && surface_prefs.y > 0.0) {
		vec2 edge = min(UV, 1.0 - UV) / pixel_size - vec2(.5);
		float fade = composition_prefs.x > 0.0 ? smoothstep(0.0, composition_prefs.x, min(edge.x, edge.y)) : 1.0;
		float weight = surface_prefs.y * pixel.a * fade * (mask_prefs.w >= 2.0 ? texture(distortion_tex, UV).a : 1.0);
		vec2 uv_offset = vec2(0.0);
		for (int step_index = 0; step_index < int(composition_prefs.y); step_index++) {
			vec2 pos = UV + uv_offset * pixel_size;
			uv_offset += vec2(sin(pos.y * TAU * 3.0 + phase), cos(pos.x * TAU * 2.0 + phase)) * weight;
		}
		color = mix(texture(scene_tex, SCREEN_UV + uv_offset * SCREEN_PIXEL_SIZE).rgb, color, pixel.a * .72);
		pixel.a = 1.0;
	}
	COLOR = vec4(clamp(color, vec3(0.0), vec3(1.0)), pixel.a);
}
