using System;
using UnityEngine;

[RequireComponent(typeof(SpriteRenderer))]
public sealed class GSpecPlayback : MonoBehaviour
{
    [Serializable] private class FramePoint { public string name, kind; public float x, y; }
    [Serializable] private class Frame { public float timeMs, durationMs; public FramePoint[] points; }
    [Serializable] private class Marker { public string name; public float timeMs; }
    [Serializable] private class FrameManifest { public int version; public Frame[] frames; public Marker[] markers; }

    public TextAsset manifest;
    public Sprite[] sprites;
    public AudioSource audioSource;
    [Range(.25f, 4)] public float playbackSpeed = 1;
    public bool emitStartMarker;

    public event Action<string, float> MarkerReached;
    public event Action Finished;

    private FrameManifest data;
    private double start;
    private double lengthMs;
    private int frameIndex;
    private int markerIndex;
    private bool playing;
    private int revision;
    private SpriteRenderer target;

    public void Play(float delay = 0.05f)
    {
        if (manifest == null || sprites == null) throw new InvalidOperationException("Assign a GSpec manifest and the imported sprites.");
        var loaded = JsonUtility.FromJson<FrameManifest>(manifest.text);
        if (loaded == null || loaded.version < 1 || loaded.version > 2 || loaded.frames == null ||
            loaded.frames.Length == 0 || loaded.frames.Length != sprites.Length)
            throw new ArgumentException("Invalid GSpec frame manifest.");
        Stop();
        target = GetComponent<SpriteRenderer>();
        data = loaded;
        if (data.markers == null) data.markers = Array.Empty<Marker>();
        if (data.markers.Length == 0 && emitStartMarker) data.markers = new[] { new Marker { name = "start" } };
        Array.Sort(data.markers, (first, next) => first.timeMs.CompareTo(next.timeMs));
        var last = data.frames[data.frames.Length - 1];
        lengthMs = last.timeMs + last.durationMs;
        frameIndex = markerIndex = 0;
        target.sprite = sprites[0];
        start = AudioSettings.dspTime + Math.Max(0.02, delay);
        if (audioSource != null && audioSource.clip != null)
        {
            audioSource.pitch = Mathf.Clamp(playbackSpeed, .25f, 4);
            audioSource.PlayScheduled(start);
        }
        playing = true;
    }

    public void Stop()
    {
        revision++;
        playing = false;
        if (audioSource != null) audioSource.Stop();
    }

    public bool TryGetPoint(string kind, string pointName, out Vector2 point)
    {
        point = default;
        var points = data?.frames[frameIndex].points;
        if (points == null) return false;
        foreach (var candidate in points)
        {
            if (candidate.kind != kind || candidate.name != pointName) continue;
            point = new Vector2(candidate.x, candidate.y);
            return true;
        }
        return false;
    }

    private void Update()
    {
        if (!playing) return;
        var milliseconds = (AudioSettings.dspTime - start) * 1000 * Mathf.Clamp(playbackSpeed, .25f, 4);
        if (milliseconds < 0) return;
        Advance(milliseconds);
    }

    private void Advance(double milliseconds)
    {
        while (frameIndex + 1 < data.frames.Length && data.frames[frameIndex + 1].timeMs <= milliseconds) frameIndex++;
        if (target.sprite != sprites[frameIndex]) target.sprite = sprites[frameIndex];
        var current = revision;
        while (markerIndex < data.markers.Length && data.markers[markerIndex].timeMs <= milliseconds)
        {
            var marker = data.markers[markerIndex++];
            MarkerReached?.Invoke(marker.name, marker.timeMs);
            if (current != revision) return;
        }
        if (milliseconds < lengthMs) return;
        playing = false;
        Finished?.Invoke();
    }

    private void OnDisable() => Stop();
}
