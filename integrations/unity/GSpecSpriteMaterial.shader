Shader "GSpec/Sprite Material"
{
    Properties
    {
        [PerRendererData] _MainTex("Sprite", 2D) = "white" {}
        _NormalTex("Normal", 2D) = "gray" {}
        _EmissionTex("Emission", 2D) = "black" {}
        _NoiseTex("Dissolve Noise", 2D) = "gray" {}
        _Tint("Tint", Color) = (1, 1, 1, 1)
        _OutlineColor("Outline", Color) = (0.05, 0.13, 0.21, 1)
        _EdgeColor("Dissolve Edge", Color) = (0.96, 0.74, 0.42, 1)
        _FlashColor("Flash", Color) = (1, 1, 1, 1)
        _EmissionColor("Emission", Color) = (0.49, 0.93, 0.83, 1)
        _OutlineParams("Size, Feather, Position, Wrap", Vector) = (0, 0, 0, 0)
        _DissolvePrefs("Threshold, Angle, Width, Glow", Vector) = (0, 0, 0.04, 0.95)
        _ColorPrefs("Brightness, Saturation, Hue, Tolerance", Vector) = (1, 1, 0, 0)
        _MotionPrefs("Scroll X, Scroll Y, Wave, Rate", Vector) = (0, 0, 0, 1)
        _FeedbackPrefs("Flash, Blink, Shine, Depth", Vector) = (0, 0, 0, 0)
        _SurfacePrefs("Emission, Refraction, Use Noise, Use Normal", Vector) = (0, 0, 0, 0)
        _MaterialFlags("Use Emission, Palette Count, Read Scene", Vector) = (0, 0, 0, 0)
        _MaterialTime("Preview Time", Float) = -1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent" }
        Blend SrcAlpha OneMinusSrcAlpha, One OneMinusSrcAlpha
        Cull Off
        ZWrite Off
        Pass
        {
            Name "GSpecSprite"
            Tags { "LightMode"="SRPDefaultUnlit" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"

            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
            TEXTURE2D(_NormalTex); SAMPLER(sampler_NormalTex);
            TEXTURE2D(_EmissionTex); SAMPLER(sampler_EmissionTex);
            TEXTURE2D(_NoiseTex); SAMPLER(sampler_NoiseTex);
            float4 _MainTex_TexelSize;
            CBUFFER_START(UnityPerMaterial)
              float4 _Tint, _OutlineColor, _EdgeColor, _FlashColor, _EmissionColor;
              float4 _OutlineParams, _DissolvePrefs, _ColorPrefs, _MotionPrefs, _FeedbackPrefs, _SurfacePrefs, _MaterialFlags;
              float4 _PaletteSource[16], _PaletteTarget[16];
              float _MaterialTime;
            CBUFFER_END

            struct Input { float4 vertex : POSITION; float2 uv : TEXCOORD0; };
            struct Frag { float4 position : SV_POSITION; float2 uv : TEXCOORD0; };
            Frag vert(Input input)
            {
                Frag result;
                result.position = TransformObjectToHClip(input.vertex.xyz);
                result.uv = float2(input.uv.x, 1 - input.uv.y);
                return result;
            }

            float2 texCoord(float2 uv) { return float2(uv.x, 1 - uv.y); }
            float2 clippedUv(float2 uv) { return _OutlineParams.w > 0 ? frac(uv) : saturate(uv); }
            float dissolveField(float2 uv)
            {
                float angle = _DissolvePrefs.y;
                float n = _SurfacePrefs.z > 0 ? SAMPLE_TEXTURE2D(_NoiseTex, sampler_NoiseTex, texCoord(frac(uv))).r :
                    0.5 + sin(uv.x * 37 + cos(uv.y * 21)) * cos(uv.y * 41 + uv.x * 11) * 0.5;
                return saturate(0.45 * n + 0.55 * (0.5 + dot(uv - 0.5, float2(cos(angle), sin(angle)))));
            }

            float4 sprite(float2 uv)
            {
                if (_OutlineParams.w == 0 && (any(uv < 0) || any(uv >= 1))) return 0;
                float4 pixel = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, texCoord(clippedUv(uv)));
                if (_DissolvePrefs.x > 0 && (_DissolvePrefs.x >= 1 || dissolveField(uv) < _DissolvePrefs.x)) pixel.a = 0;
                return pixel;
            }

            float3 srgb(float3 value)
            {
                #ifdef UNITY_COLORSPACE_GAMMA
                  return value;
                #else
                  return LinearToSRGB(value);
                #endif
            }
            float3 outputColor(float3 value)
            {
                #ifdef UNITY_COLORSPACE_GAMMA
                  return value;
                #else
                  return SRGBToLinear(value);
                #endif
            }

            half4 frag(Frag input) : SV_Target
            {
                const float tau = 6.283185307;
                const float2 directions[8] = {float2(1,0), float2(-1,0), float2(0,1), float2(0,-1),
                    float2(.707,.707), float2(-.707,.707), float2(.707,-.707), float2(-.707,-.707)};
                float t = _MaterialTime < 0 ? _Time.y : _MaterialTime;
                float phase = t * _MotionPrefs.w * tau;
                float2 fluctuation = float2(sin(input.uv.y * tau * 3 + phase), cos(input.uv.x * tau * 2 + phase));
                float2 uv = input.uv + (_MotionPrefs.xy * t + fluctuation * float2(1, .3) * _MotionPrefs.z) * _MainTex_TexelSize.xy;
                float4 pixel = sprite(uv);
                float3 color = srgb(pixel.rgb);
                for (int i = 0; i < (int)_MaterialFlags.y; i++)
                {
                    float3 distance = abs(color - _PaletteSource[i].rgb);
                    if (max(distance.r, max(distance.g, distance.b)) <= _ColorPrefs.w + .001) { color = _PaletteTarget[i].rgb; break; }
                }
                float lum = dot(color, float3(.21,.72,.07));
                color = lerp(lum, color, _ColorPrefs.y);
                float c = (1 - cos(_ColorPrefs.z)) / 3, s = sin(_ColorPrefs.z) / sqrt(3);
                color = color * (1 - 2 * c) + color.gbr * (c - s) + color.brg * (c + s);
                if (_SurfacePrefs.w > 0)
                {
                    float2 n = SAMPLE_TEXTURE2D(_NormalTex, sampler_NormalTex, texCoord(clippedUv(uv))).rg * 2 - 1;
                    float shade = saturate(.57 + n.x * .29 - n.y * .42 + sqrt(max(0, 1 - dot(n,n))) * .25);
                    color *= lerp(1, shade, _FeedbackPrefs.w);
                }
                float flash = _FeedbackPrefs.x * (_FeedbackPrefs.y > 0 ? step(0, sin(t * _FeedbackPrefs.y * tau)) : 1);
                color = lerp(color * _ColorPrefs.x * srgb(_Tint.rgb), srgb(_FlashColor.rgb), flash);
                color += saturate(1 - abs(frac((uv.x + uv.y + t * 1.75) / 2) * 2 - 1) * 11) * _FeedbackPrefs.z;
                if (_MaterialFlags.x > 0) color += srgb(_EmissionColor.rgb) * _SurfacePrefs.x * SAMPLE_TEXTURE2D(_EmissionTex, sampler_EmissionTex, texCoord(clippedUv(uv))).a;
                if (_DissolvePrefs.x > 0 && _DissolvePrefs.z > 0)
                {
                    float distance = dissolveField(uv) - _DissolvePrefs.x;
                    color += srgb(_EdgeColor.rgb) * _DissolvePrefs.w * step(0, distance) * saturate(1 - distance / _DissolvePrefs.z);
                }
                if (_OutlineParams.x > 0)
                {
                    float aMin = 1, aMax = 0;
                    for (int i = 0; i < 8; i++)
                    {
                        float2 delta = directions[i] * _MainTex_TexelSize.xy;
                        float outer = sprite(uv + delta * _OutlineParams.x).a;
                        float inner = _OutlineParams.y > 0 ? sprite(uv + delta * max(0, _OutlineParams.x - _OutlineParams.y)).a : outer;
                        float alpha = .55 * outer + .45 * inner;
                        aMin = min(aMin, alpha); aMax = max(aMax, alpha);
                    }
                    float stroke = max(0, (_OutlineParams.z != 0 ? pixel.a - aMin : 0) + (_OutlineParams.z != 1 ? aMax - pixel.a : 0));
                    pixel.a = max(pixel.a, stroke);
                    color = lerp(color, srgb(_OutlineColor.rgb), stroke / max(.00001, pixel.a));
                }
                if (_MaterialFlags.z > 0 && _SurfacePrefs.y > 0)
                {
                    float2 scene = GetNormalizedScreenSpaceUV(input.position);
                    float2 offset = fluctuation * float2(1,-1) * _SurfacePrefs.y * pixel.a / _ScaledScreenParams.xy;
                    color = lerp(srgb(SampleSceneColor(scene + offset)), color, pixel.a * .72);
                    pixel.a = 1;
                }
                return half4(outputColor(saturate(color)), pixel.a);
            }
            ENDHLSL
        }
    }
}
