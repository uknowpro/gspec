using System;
using UnityEngine;
#if UNITY_WEBGL && !UNITY_EDITOR
using System.Runtime.InteropServices;
#endif

public static class GSpecLivePlan
{
    [Serializable] public sealed class Cue
    {
        public string name, visual, audio, color, asset, step, instance;
        public float timeMs, audioAtMs, durationMs, x, y, fromX, fromY, gain, size, tune;
        public long seed;
    }

    [Serializable] public sealed class Marker
    {
        public string name;
        public float timeMs;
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
}
