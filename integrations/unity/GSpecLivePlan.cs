using System;
using UnityEngine;
#if UNITY_WEBGL && !UNITY_EDITOR
using System.Runtime.InteropServices;
#endif

public static class GSpecLivePlan
{
    [Serializable] public sealed class Cue
    {
        public string name, visual, audio, color, asset, step, instance, audioGroup, sample, instrument;
        public float timeMs, audioAtMs, durationMs, x, y, fromX, fromY, gain, size, tune, pitch;
        public long seed;
        public SpatialSound spatial;
        public SampleBlend sampleBlend;
        public SampleLoop sampleLoop;
    }

    [Serializable] public sealed class SpatialSound
    {
        public float near, far, pan, panStrength, width, distance, obstruction, lowPassHz, send;
        public string room;
    }

    [Serializable] public sealed class SampleBlend
    {
        public string near, far;
        public float mix;
    }

    [Serializable] public sealed class SampleLoop
    {
        public int start, end, crossfade;
        public float elapsedMs, releaseMs, rate;
        public bool resume, paused;
    }

    [Serializable] public sealed class Marker
    {
        public string name;
        public float timeMs;
    }

    [Serializable] public sealed class Beat
    {
        public int bar, beat;
        public float timeMs;
    }

    [Serializable] public sealed class MusicSection
    {
        public float start, end;
        public string state;
    }

    [Serializable] public sealed class MusicScore
    {
        public float bpm;
        public int[] meter;
        public int sectionBars;
        public Beat[] grid;
        public MusicSection[] sections;
        public string[] tracks;
    }

    [Serializable] public sealed class ActorState
    {
        public string name, motion;
        public float @lock;
    }

    [Serializable] public sealed class ActorTransition
    {
        public string from, to, when;
        public float minSpeed, buffer, blendTime, enterAt;
        public int priority;
        public TimeWindow[] windows;
    }

    [Serializable] public sealed class TimeWindow
    {
        public float start, end;
    }

    [Serializable] public sealed class ActorClip
    {
        public string name, sprite, equipmentSlot, viewSet;
        public string[] partJoints;
        public float playbackRate;
    }

    [Serializable] public sealed class ActorPart
    {
        public string name, sprite, equipment;
        public float x, y, angle, scale;
        public int layer;
        public bool flip;
    }

    [Serializable] public sealed class Actor
    {
        public string facing, initial;
        public int facings;
        public ActorClip[] clips;
        public ActorState[] states;
        public ActorTransition[] transitions;
        public ActorPart[] parts;
    }

    [Serializable] public sealed class SoundHistory
    {
        public string pool;
        public string[] takes;
    }

    [Serializable] public sealed class Plan
    {
        public int version, width, height;
        public float durationMs;
        public bool loop;
        public string error;
        public Cue[] events;
        public Marker[] markers;
        public SoundHistory[] soundHistory;
        public MusicScore music;
        public Actor actor;
    }

#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] private static extern string GSpec_Plan(string payload, string options);
#endif

    public static Plan PlanEffect(string payloadJson, string optionsJson = "{}", Func<string, string, string> nativePlanner = null)
    {
        string response;
        if (nativePlanner != null) response = nativePlanner(payloadJson, optionsJson);
#if UNITY_WEBGL && !UNITY_EDITOR
        else response = GSpec_Plan(payloadJson, optionsJson);
#else
        else throw new InvalidOperationException("Assign a native JavaScript host delegate or use the web bridge.");
#endif
        var result = JsonUtility.FromJson<Plan>(response);
        if (result == null || !string.IsNullOrEmpty(result.error) || result.version != 1 || result.events == null)
            throw new ArgumentException(result?.error ?? "Invalid GSpec plan.");
        return result;
    }

    public static void Dispatch(Plan plan, ref int cursor, float milliseconds, Action<Cue> onCue)
    {
        while (cursor < plan.events.Length && plan.events[cursor].timeMs <= milliseconds)
            onCue(plan.events[cursor++]);
    }

    public static void ApplySpatialSound(Cue cue, AudioSource source, AudioLowPassFilter lowPass = null, float takeWeight = 1f)
    {
        if (cue?.spatial == null || source == null) return;
        var settings = cue.spatial;
        source.volume = Mathf.Clamp01(cue.gain * takeWeight);
        source.spatialBlend = 0f;
        source.panStereo = Mathf.Clamp(settings.pan / 100f, -1f, 1f);
        source.reverbZoneMix = Mathf.Clamp01(settings.send);
        if (lowPass != null)
        {
            lowPass.cutoffFrequency = Mathf.Clamp(settings.lowPassHz, 10f, 22000f);
            lowPass.enabled = settings.lowPassHz < 20000f;
        }
    }
}
