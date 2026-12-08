using System;
using System.Collections.Generic;
using UnityEngine;

// Capture one sustained beam. World points are converted from Unity coordinates to GSpec pixels.
public sealed class GSpecBeamRecording : MonoBehaviour
{
    [Serializable] public struct Point { public float x, y; }
    [Serializable] public struct Key { public float x, y, at; }
    [Serializable] public sealed class Tracks { public Key[] receiver; }
    [Serializable] public sealed class Obstacle { public float x, y, width, height; public Key[] track; }
    [Serializable] public sealed class HostEvent
    {
        public Point origin, target, impact;
        public Tracks anchorTracks;
        public Obstacle[] beamObstacles;
    }
    [Serializable] public sealed class Cast { public string id, player; public double startMs; public HostEvent @event; }
    [Serializable] public sealed class Units { public string distance = "px", time = "ms", y = "down"; }
    [Serializable] public sealed class Recording { public int version = 1; public Units units = new Units(); public Cast[] casts; }

    public Transform caster, target;
    public BoxCollider2D movingCover;
    [Min(1)] public float pixelsPerUnit = 100;
    [Min(16)] public float sampleIntervalMs = 50;
    private readonly List<Key> targetKeys = new List<Key>(), coverKeys = new List<Key>();
    private double started;
    private Point origin, initialTarget;
    private Vector2 size;
    private bool recording;

    public void Begin()
    {
        if (caster == null || target == null || movingCover == null) throw new InvalidOperationException("Assign the caster, target and moving cover.");
        targetKeys.Clear();
        coverKeys.Clear();
        started = Time.unscaledTimeAsDouble;
        origin = Pixel(caster.position);
        initialTarget = Pixel(target.position);
        size = movingCover.bounds.size * pixelsPerUnit;
        recording = true;
        Sample(0);
    }

    private void LateUpdate()
    {
        if (!recording || targetKeys.Count >= 128) return;
        var at = (float)((Time.unscaledTimeAsDouble - started) * 1000);
        if (at - targetKeys[targetKeys.Count - 1].at >= sampleIntervalMs) Sample(at);
    }

    public string Finish(string castId, string playerId, Vector2 contactWorld)
    {
        if (!recording) throw new InvalidOperationException("Call Begin before Finish.");
        recording = false;
        var cover = coverKeys[0];
        return JsonUtility.ToJson(new Recording { casts = new[] {
            new Cast { id = castId, player = playerId, startMs = started * 1000,
                @event = new HostEvent { origin = origin, target = initialTarget, impact = Pixel(contactWorld),
                    anchorTracks = new Tracks { receiver = targetKeys.ToArray() },
                    beamObstacles = new[] { new Obstacle { x = cover.x, y = cover.y, width = size.x, height = size.y, track = coverKeys.ToArray() } } }
            } } }, true);
    }

    private Point Pixel(Vector2 world) => new Point { x = world.x * pixelsPerUnit, y = -world.y * pixelsPerUnit };
    private void Sample(float at)
    {
        var receiver = Pixel(target.position);
        var bounds = movingCover.bounds;
        var cover = Pixel(new Vector2(bounds.min.x, bounds.max.y));
        targetKeys.Add(new Key { at = at, x = receiver.x, y = receiver.y });
        coverKeys.Add(new Key { at = at, x = cover.x, y = cover.y });
    }
}
