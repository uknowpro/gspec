using System;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class GSpecPlaybackImporter
{
    [Serializable] private class Manifest { public string audio; }

    [MenuItem("Assets/GSpec/Import Playback Prefab", true)]
    private static bool CanImport() => AssetDatabase.GetAssetPath(Selection.activeObject)
        .EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase);

    [MenuItem("Assets/GSpec/Import Playback Prefab")]
    private static void ImportSelected()
    {
        try { Selection.activeObject = Import(AssetDatabase.GetAssetPath(Selection.activeObject)); }
        catch (Exception error) { Debug.LogError(error.Message); }
    }

    public static GameObject Import(string input)
    {
        var text = AssetDatabase.LoadAssetAtPath<TextAsset>(input);
        if (text == null || !input.EndsWith(".frames.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .frames.json file inside Assets.");
        var folder = Path.GetDirectoryName(input).Replace('\\', '/');
        var manifest = JsonUtility.FromJson<Manifest>(text.text);
        if (manifest == null) throw new InvalidDataException("Invalid GSpec frame manifest.");

        AudioClip audio = null;
        if (!string.IsNullOrEmpty(manifest.audio))
        {
            if (manifest.audio != Path.GetFileName(manifest.audio) || manifest.audio.Contains("\\") ||
                !manifest.audio.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Invalid WAV filename in the manifest.");
            audio = AssetDatabase.LoadAssetAtPath<AudioClip>($"{folder}/{manifest.audio}");
            if (audio == null) throw new InvalidDataException($"Could not import {manifest.audio}.");
        }

        var clip = GSpecFramesImporter.Import(input);
        var target = new GameObject(clip.name);
        try
        {
            var curve = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
            var frames = AnimationUtility.GetObjectReferenceCurve(clip, curve);
            var player = target.AddComponent<GSpecPlayback>();
            player.manifest = text;
            player.sprites = Array.ConvertAll(frames, key => (Sprite)key.value);
            target.GetComponent<SpriteRenderer>().sprite = player.sprites[0];
            if (audio != null)
            {
                player.audioSource = target.AddComponent<AudioSource>();
                player.audioSource.playOnAwake = false;
                player.audioSource.clip = audio;
            }
            var output = AssetDatabase.GenerateUniqueAssetPath($"{folder}/{clip.name}.prefab");
            var prefab = PrefabUtility.SaveAsPrefabAsset(target, output);
            if (prefab == null) throw new IOException("Could not save the GSpec playback prefab.");
            return prefab;
        }
        catch
        {
            AssetDatabase.DeleteAsset(AssetDatabase.GetAssetPath(clip));
            throw;
        }
        finally { UnityEngine.Object.DestroyImmediate(target); }
    }
}
