using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class GSpecFramesImporter
{
    [Serializable] private class Manifest
    {
        public int version;
        public int fps;
        public int width, height;
        public Pivot pivot;
        public bool loop;
        public bool variableFrameRate;
        public string playback;
        public Frame[] frames;
        public Marker[] markers;
    }

    [Serializable] private class Pivot { public float x; public float y; }
    [Serializable] private class Marker { public string name; public float timeMs; }

    [Serializable] private class Frame
    {
        public string file;
        public int x, y, width, height, offsetX, offsetY;
        public float timeMs, durationMs;
    }

    [MenuItem("Assets/GSpec/Import Frame Manifest", true)]
    private static bool CanImport() => AssetDatabase.GetAssetPath(Selection.activeObject)
        .EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase);

    [MenuItem("Assets/GSpec/Import Frame Manifest")]
    private static void ImportSelected()
    {
        try { Selection.activeObject = Import(AssetDatabase.GetAssetPath(Selection.activeObject)); }
        catch (Exception error) { Debug.LogError(error.Message); }
    }

    public static AnimationClip Import(string input)
    {
        if (string.IsNullOrEmpty(input) || !input.StartsWith("Assets/", StringComparison.Ordinal) ||
            !input.EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .frames.json file inside Assets.");
        var folder = Path.GetDirectoryName(input).Replace('\\', '/');
        var manifest = JsonUtility.FromJson<Manifest>(File.ReadAllText(input));
        if (manifest == null || manifest.version < 1 || manifest.version > 2 || manifest.fps <= 0 || manifest.pivot == null ||
            manifest.frames == null || manifest.frames.Length == 0)
            throw new InvalidDataException("Invalid GSpec frame manifest.");

        var textures = new Dictionary<string, Texture2D>();
        var sprites = new List<Sprite>();
        var keys = new List<ObjectReferenceKeyframe>();
        var animation = new AnimationClip { frameRate = manifest.variableFrameRate ? 1000 : manifest.fps };
        var name = Path.GetFileNameWithoutExtension(Path.GetFileNameWithoutExtension(input));
        var output = AssetDatabase.GenerateUniqueAssetPath($"{folder}/{name}.anim");
        var assetCreated = false;
        try
        {
            float end = 0;
            foreach (var frame in manifest.frames)
            {
                if (frame == null || string.IsNullOrEmpty(frame.file) || frame.file != Path.GetFileName(frame.file) ||
                    frame.file.Contains("\\") || !frame.file.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ||
                    frame.x < 0 || frame.y < 0 || frame.width <= 0 || frame.height <= 0 ||
                    frame.timeMs < 0 || frame.durationMs <= 0 || frame.timeMs + 0.01f < end)
                    throw new InvalidDataException("Invalid GSpec frame rectangle or timing.");

                if (!textures.TryGetValue(frame.file, out var atlas))
                {
                    atlas = new Texture2D(2, 2, TextureFormat.RGBA32, false) {
                        name = Path.GetFileNameWithoutExtension(frame.file), filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp
                    };
                    textures.Add(frame.file, atlas);
                    if (!atlas.LoadImage(File.ReadAllBytes($"{folder}/{frame.file}")))
                        throw new InvalidDataException($"Could not read {frame.file}.");
                }
                if (frame.x + (long)frame.width > atlas.width || frame.y + (long)frame.height > atlas.height)
                    throw new InvalidDataException("GSpec frame exceeds its atlas page.");
                if (manifest.version == 2 && (frame.offsetX < 0 || frame.offsetY < 0 ||
                    frame.offsetX + (long)frame.width > manifest.width || frame.offsetY + (long)frame.height > manifest.height))
                    throw new InvalidDataException("GSpec trimmed frame exceeds its source cell.");

                var region = new Rect(frame.x, atlas.height - frame.y - frame.height, frame.width, frame.height);
                var pivot = new Vector2((manifest.pivot.x - frame.offsetX) / frame.width,
                    1 - (manifest.pivot.y - frame.offsetY) / frame.height);
                var sprite = Sprite.Create(atlas, region, pivot, 100, 0, SpriteMeshType.FullRect);
                sprite.name = $"Frame {sprites.Count + 1:D4}";
                sprites.Add(sprite);
                keys.Add(new ObjectReferenceKeyframe { time = frame.timeMs / 1000, value = sprite });
                end = frame.timeMs + frame.durationMs;
            }
            animation.name = name;
            var finalSample = end / 1000 - 1 / animation.frameRate;
            if (keys.Count > 0 && finalSample > keys[keys.Count - 1].time)
                keys.Add(new ObjectReferenceKeyframe { time = finalSample, value = keys[keys.Count - 1].value });
            if (manifest.loop || manifest.playback == "loop")
            {
                var settings = AnimationUtility.GetAnimationClipSettings(animation);
                settings.loopTime = true;
                AnimationUtility.SetAnimationClipSettings(animation, settings);
            }
            AssetDatabase.CreateAsset(animation, output);
            assetCreated = true;
            foreach (var atlas in textures.Values) AssetDatabase.AddObjectToAsset(atlas, animation);
            foreach (var sprite in sprites) AssetDatabase.AddObjectToAsset(sprite, animation);
            var binding = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
            AnimationUtility.SetObjectReferenceCurve(animation, binding, keys.ToArray());
            var markerEvents = new List<AnimationEvent>();
            foreach (var marker in manifest.markers ?? Array.Empty<Marker>())
            {
                if (marker == null || string.IsNullOrEmpty(marker.name) || marker.timeMs < 0 || marker.timeMs >= end) continue;
                markerEvents.Add(new AnimationEvent {
                    time = marker.timeMs / 1000, functionName = "OnGSpecMarker", stringParameter = marker.name,
                    messageOptions = SendMessageOptions.DontRequireReceiver
                });
            }
            AnimationUtility.SetAnimationEvents(animation, markerEvents.ToArray());
            EditorUtility.SetDirty(animation);
            AssetDatabase.SaveAssets();
            return animation;
        }
        catch
        {
            if (assetCreated) AssetDatabase.DeleteAsset(output);
            else
            {
                foreach (var sprite in sprites) UnityEngine.Object.DestroyImmediate(sprite);
                foreach (var texture in textures.Values) UnityEngine.Object.DestroyImmediate(texture);
                UnityEngine.Object.DestroyImmediate(animation);
            }
            throw;
        }
    }
}
