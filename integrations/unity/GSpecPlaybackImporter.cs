using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

public static class GSpecPlaybackImporter
{
    [Serializable] private class Manifest { public string audio; public Marker[] markers; public Frame[] frames; }
    [Serializable] private class Frame { public float timeMs; }
    [Serializable] private class Marker { public string name; }

    [MenuItem("Assets/GSpec/Import Playback Prefab", true)]
    private static bool CanImport() => AssetDatabase.GetAssetPath(Selection.activeObject)
        .EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase);

    [MenuItem("Assets/GSpec/Import Playback Prefab")]
    private static void ImportSelected()
    {
        try { Selection.activeObject = Import(AssetDatabase.GetAssetPath(Selection.activeObject)); }
        catch (Exception error) { Debug.LogError(error.Message); }
    }

    public static GameObject Import(string input, string stableOutput = null, GSpecImportProfile profile = null)
    {
        var text = AssetDatabase.LoadAssetAtPath<TextAsset>(input);
        if (text == null || !input.EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .frames.json file inside Assets.");
        var folder = Path.GetDirectoryName(input).Replace('\\', '/');
        var manifest = JsonUtility.FromJson<Manifest>(text.text);
        if (manifest == null || manifest.frames == null || manifest.frames.Length == 0)
            throw new InvalidDataException("Invalid GSpec frame manifest.");

        AudioClip audio = null;
        if (!string.IsNullOrEmpty(manifest.audio))
        {
            if (manifest.audio != Path.GetFileName(manifest.audio) || manifest.audio.Contains("\\") ||
                !manifest.audio.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Invalid WAV filename in the manifest.");
            audio = AssetDatabase.LoadAssetAtPath<AudioClip>($"{folder}/{manifest.audio}");
            if (audio == null) throw new InvalidDataException($"Could not import {manifest.audio}.");
        }

        var pixels = profile != null ? Mathf.Max(1, profile.pixelsPerUnit) : 100;
        var clip = GSpecFramesImporter.Import(input, stableOutput != null ? Path.ChangeExtension(stableOutput, ".anim") : null, false, pixels);
        var output = stableOutput ?? AssetDatabase.GenerateUniqueAssetPath($"{folder}/{clip.name}.prefab");
        var openPrefab = stableOutput != null && AssetDatabase.LoadAssetAtPath<GameObject>(output) != null;
        var target = openPrefab ? PrefabUtility.LoadPrefabContents(output) : new GameObject(clip.name);
        try
        {
            var curve = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
            var keys = AnimationUtility.GetObjectReferenceCurve(clip, curve);
            if (keys == null || keys.Length == 0) throw new InvalidDataException("GSpec frame animation has no sprite keys.");
            var player = target.GetComponent<GSpecPlayback>();
            if (player == null) player = target.AddComponent<GSpecPlayback>();
            player.manifest = text;
            var spriteIndex = 0;
            player.sprites = Array.ConvertAll(manifest.frames, frame => {
                while (spriteIndex + 1 < keys.Length && keys[spriteIndex + 1].time <= frame.timeMs / 1000 + .00001f)
                    spriteIndex++;
                return (Sprite)keys[spriteIndex].value;
            });
            var renderer = target.GetComponent<SpriteRenderer>();
            renderer.sprite = player.sprites[0];
            if (profile != null)
            {
                renderer.color = profile.tint;
                player.playbackSpeed = profile.playbackSpeed;
            }
            if (audio != null || player.audioSource != null)
            {
                if (player.audioSource == null) player.audioSource = target.AddComponent<AudioSource>();
                player.audioSource.playOnAwake = false;
                player.audioSource.clip = audio;
                if (profile != null) player.audioSource.volume = profile.volume;
            }
            if (stableOutput != null && profile != null) ConfigureMarkers(target, player, manifest, profile);
            var prefab = PrefabUtility.SaveAsPrefabAsset(target, output);
            if (prefab == null) throw new IOException("Could not save the GSpec playback prefab.");
            return prefab;
        }
        catch
        {
            if (stableOutput == null) AssetDatabase.DeleteAsset(AssetDatabase.GetAssetPath(clip));
            throw;
        }
        finally
        {
            if (openPrefab) PrefabUtility.UnloadPrefabContents(target);
            else UnityEngine.Object.DestroyImmediate(target);
        }
    }

    private static void ConfigureMarkers(GameObject target, GSpecPlayback playback, Manifest manifest, GSpecImportProfile profile)
    {
        var relay = target.GetComponent<GSpecMarkerRelay>();
        if (relay == null) relay = target.AddComponent<GSpecMarkerRelay>();
        relay.playback = playback;
        relay.sound = playback.audioSource;
        var existing = relay.routes ?? Array.Empty<GSpecMarkerRelay.Route>();
        playback.emitStartMarker = manifest.markers == null || manifest.markers.Length == 0;
        var names = playback.emitStartMarker ? new[] { "start" } : manifest.markers.Select(item => item.name).Distinct();
        relay.routes = existing.Concat(names.Where(name => !existing.Any(route => route.marker == name))
            .Select(name => new GSpecMarkerRelay.Route { marker = name })).ToArray();
        var rig = EnsureChild(target.transform, "GSpec Marker Rig");
        relay.shakeRig = profile.cameraShake ? target.transform : null;
        if (profile.nativeParticles)
        {
            var emitter = EnsureChild(rig, "Marker Particles").gameObject;
            relay.particles = emitter.GetComponent<ParticleSystem>();
            if (relay.particles == null) relay.particles = emitter.AddComponent<ParticleSystem>();
            var settings = relay.particles.main;
            settings.loop = false;
            settings.playOnAwake = false;
            settings.startLifetime = .22f;
            settings.startSpeed = 1.5f;
            settings.startSize = .04f;
            settings.startColor = profile.tint;
            var emission = relay.particles.emission;
            emission.enabled = false;
            var renderer = emitter.GetComponent<ParticleSystemRenderer>();
            var pipeline = GraphicsSettings.currentRenderPipeline;
            var material = pipeline == null ? null : pipeline.defaultParticleMaterial;
            if (material != null) renderer.sharedMaterial = material;
        }
        else relay.particles = null;
        if (profile.markerLighting)
        {
            var source = EnsureChild(rig, "Marker Light").gameObject;
            relay.markerLight = source.GetComponent<Light>();
            if (relay.markerLight == null) relay.markerLight = source.AddComponent<Light>();
            relay.markerLight.type = LightType.Point;
            relay.markerLight.range = 2.5f;
            relay.markerLight.color = profile.tint;
            relay.markerLight.intensity = 0;
        }
        else relay.markerLight = null;
    }

    private static Transform EnsureChild(Transform parent, string name)
    {
        var child = parent.Find(name);
        if (child != null) return child;
        child = new GameObject(name).transform;
        child.SetParent(parent, false);
        return child;
    }
}
