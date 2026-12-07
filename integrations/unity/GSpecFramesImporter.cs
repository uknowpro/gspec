using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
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

    public static AnimationClip Import(string input, string stableOutput = null, bool ui = false, float pixelsPerUnit = 100)
    {
        var componentType = typeof(SpriteRenderer);
        if (ui)
        {
            componentType = null;
            foreach (var assembly in AppDomain.CurrentDomain.GetAssemblies())
            {
                componentType = assembly.GetType("UnityEngine.UI.Image");
                if (componentType != null) break;
            }
            if (componentType == null)
                throw new InvalidOperationException("Install Unity UI to import a UI animation.");
        }
        if (string.IsNullOrEmpty(input) || !input.StartsWith("Assets/", StringComparison.Ordinal) ||
            !input.EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .frames.json file inside Assets.");
        var folder = Path.GetDirectoryName(input).Replace('\\', '/');
        var manifest = JsonUtility.FromJson<Manifest>(File.ReadAllText(input));
        if (manifest == null || manifest.version < 1 || manifest.version > 2 || manifest.fps <= 0 || manifest.pivot == null ||
            manifest.frames == null || manifest.frames.Length == 0)
            throw new InvalidDataException("Invalid GSpec frame manifest.");

        var textures = new Dictionary<string, Texture2D>();
        var newAssets = new List<UnityEngine.Object>();
        var keys = new List<ObjectReferenceKeyframe>();
        var animation = new AnimationClip { frameRate = manifest.variableFrameRate ? 1000 : manifest.fps };
        var name = Path.GetFileNameWithoutExtension(Path.GetFileNameWithoutExtension(input));
        var output = stableOutput ?? AssetDatabase.GenerateUniqueAssetPath($"{folder}/{name}.anim");
        var imported = AssetDatabase.LoadAssetAtPath<AnimationClip>(output);
        var reusable = imported != null ? AssetDatabase.LoadAllAssetsAtPath(output)
            .GroupBy(item => item.name).ToDictionary(group => group.Key, group => group.First()) : new Dictionary<string, UnityEngine.Object>();
        var backup = imported != null ? UnityEngine.Object.Instantiate(imported) : null;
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
                    var bytes = File.ReadAllBytes($"{folder}/{frame.file}");
                    var key = "Atlas-" + Digest(bytes);
                    atlas = reusable.TryGetValue(key, out var stored) ? stored as Texture2D : null;
                    if (atlas == null)
                    {
                        atlas = new Texture2D(2, 2, TextureFormat.RGBA32, false) {
                            name = key, filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp
                        };
                        newAssets.Add(atlas);
                        reusable[key] = atlas;
                        if (!atlas.LoadImage(bytes)) throw new InvalidDataException($"Could not read {frame.file}.");
                    }
                    textures.Add(frame.file, atlas);
                }
                if (frame.x + (long)frame.width > atlas.width || frame.y + (long)frame.height > atlas.height)
                    throw new InvalidDataException("GSpec frame exceeds its atlas page.");
                if (manifest.version == 2 && (frame.offsetX < 0 || frame.offsetY < 0 ||
                    frame.offsetX + (long)frame.width > manifest.width || frame.offsetY + (long)frame.height > manifest.height))
                    throw new InvalidDataException("GSpec trimmed frame exceeds its source cell.");

                var region = new Rect(frame.x, atlas.height - frame.y - frame.height, frame.width, frame.height);
                var pivot = new Vector2((manifest.pivot.x - frame.offsetX) / frame.width,
                    1 - (manifest.pivot.y - frame.offsetY) / frame.height);
                var signature = string.Format(CultureInfo.InvariantCulture, "{0}:{1:R},{2:R},{3:R},{4:R}:{5:R},{6:R}:{7:R}",
                    atlas.name, region.x, region.y, region.width, region.height, pivot.x, pivot.y, pixelsPerUnit);
                var id = "Frame-" + Digest(Encoding.UTF8.GetBytes(signature));
                var sprite = reusable.TryGetValue(id, out var existing) ? existing as Sprite : null;
                if (sprite == null)
                {
                    sprite = Sprite.Create(atlas, region, pivot, pixelsPerUnit, 0, SpriteMeshType.FullRect);
                    sprite.name = id;
                    newAssets.Add(sprite);
                    reusable[id] = sprite;
                }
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
            if (imported == null)
            {
                AssetDatabase.CreateAsset(animation, output);
                assetCreated = true;
            }
            var parent = imported != null ? imported : animation;
            foreach (var item in newAssets) AssetDatabase.AddObjectToAsset(item, parent);
            var binding = EditorCurveBinding.PPtrCurve("", componentType, "m_Sprite");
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
            if (imported != null) EditorUtility.CopySerialized(animation, imported);
            EditorUtility.SetDirty(parent);
            AssetDatabase.SaveAssets();
            return parent;
        }
        catch
        {
            if (assetCreated) AssetDatabase.DeleteAsset(output);
            else
            {
                if (imported != null) EditorUtility.CopySerialized(backup, imported);
                for (int i = newAssets.Count - 1; i >= 0; i--) UnityEngine.Object.DestroyImmediate(newAssets[i], true);
            }
            throw;
        }
        finally
        {
            if (imported != null || !assetCreated) UnityEngine.Object.DestroyImmediate(animation);
            if (backup != null) UnityEngine.Object.DestroyImmediate(backup);
        }
    }

    private static string Digest(byte[] bytes)
    {
        using (var hash = SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }
}
