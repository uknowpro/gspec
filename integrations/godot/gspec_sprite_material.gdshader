shader_type canvas_item;
render_mode unshaded;

uniform sampler2D sprite_tex : source_color, filter_nearest, repeat_disable;
uniform sampler2D normal_tex : filter_nearest, repeat_disable;
uniform sampler2D emission_tex : filter_nearest, repeat_disable;
uniform sampler2D noise_tex : filter_nearest, repeat_enable;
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
uniform vec4 palette_source[16];
uniform vec4 palette_target[16];
uniform float material_time = -1.0;

vec2 clipped_uv(vec2 uv) { return outline_params.w > 0.0 ? fract(uv) : clamp(uv, vec2(0.0), vec2(1.0)); }

float dissolve_field(vec2 uv) {
	float angle = dissolve_prefs.y;
	float n = surface_prefs.z > 0.0 ? texture(noise_tex, fract(uv)).r :
		0.5 + sin(uv.x * 37.0 + cos(uv.y * 21.0)) * cos(uv.y * 41.0 + uv.x * 11.0) * 0.5;
	return clamp(0.45 * n + 0.55 * (0.5 + dot(uv - 0.5, vec2(cos(angle), sin(angle)))), 0.0, 1.0);
}

vec4 sprite_pixel(vec2 uv) {
	if (outline_params.w == 0.0 && (uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0)) return vec4(0.0);
	vec4 pixel = texture(sprite_tex, clipped_uv(uv));
	if (dissolve_prefs.x > 0.0 && (dissolve_prefs.x >= 1.0 || dissolve_field(uv) < dissolve_prefs.x)) pixel.a = 0.0;
	return pixel;
}

void fragment() {
	const vec2 directions[8] = { vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1), vec2(.707, .707), vec2(-.707, .707), vec2(.707, -.707), vec2(-.707, -.707) };
	float t = material_time < 0.0 ? TIME : material_time;
	float phase = t * motion_prefs.w * TAU;
	vec2 fluctuation = vec2(sin(UV.y * TAU * 3.0 + phase), cos(UV.x * TAU * 2.0 + phase));
	vec2 uv = UV + (motion_prefs.xy * t + fluctuation * vec2(1.0, .3) * motion_prefs.z) * pixel_size;
	vec4 pixel = sprite_pixel(uv);
	vec3 color = pixel.rgb;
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
		float shade = clamp(.57 + normal.x * .29 - normal.y * .42 + sqrt(max(0.0, 1.0 - dot(normal, normal))) * .25, 0.0, 1.0);
		color *= mix(1.0, shade, feedback_prefs.w);
	}
	float flash = feedback_prefs.x * (feedback_prefs.y > 0.0 ? step(0.0, sin(t * feedback_prefs.y * TAU)) : 1.0);
	color = mix(color * color_prefs.x * tint.rgb, flash_color.rgb, flash);
	color += clamp(1.0 - abs(fract((uv.x + uv.y + t * 1.75) / 2.0) * 2.0 - 1.0) * 11.0, 0.0, 1.0) * feedback_prefs.z;
	if (material_flags.x > 0.0) color += emission_color.rgb * surface_prefs.x * texture(emission_tex, clipped_uv(uv)).a;
	if (dissolve_prefs.x > 0.0 && dissolve_prefs.z > 0.0) {
		float distance = dissolve_field(uv) - dissolve_prefs.x;
		color += edge_color.rgb * dissolve_prefs.w * step(0.0, distance) * clamp(1.0 - distance / dissolve_prefs.z, 0.0, 1.0);
	}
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
		vec2 offset = fluctuation * surface_prefs.y * pixel.a * SCREEN_PIXEL_SIZE;
		color = mix(texture(scene_tex, SCREEN_UV + offset).rgb, color, pixel.a * .72);
		pixel.a = 1.0;
	}
	COLOR = vec4(clamp(color, vec3(0.0), vec3(1.0)), pixel.a);
}
