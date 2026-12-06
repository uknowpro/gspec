using System;
using UnityEngine;
using UnityEngine.Events;

public sealed class GSpecMarkerRelay : MonoBehaviour
{
    [Serializable]
    public sealed class Route
    {
        public string marker;
        public AudioClip sound;
        public GameObject nextEffect;
        public int particles = 12;
        public float shake = .07f;
        public float light = 1.35f;
        public float duration = .16f;
        public UnityEvent onHit;
    }

    public GSpecPlayback playback;
    public AudioSource sound;
    public ParticleSystem particles;
    public Light markerLight;
    public Transform shakeRig;
    public Route[] routes = Array.Empty<Route>();
    public event Action<string> Dispatched;

    private Vector3 lastShake;
    private float shakeStrength;
    private float lightStrength;
    private float remaining;
    private float extent;
    private int markerCount;

    private void OnEnable()
    {
        if (playback != null) playback.MarkerReached += OnPlaybackMarker;
    }

    private void OnDisable()
    {
        if (playback != null) playback.MarkerReached -= OnPlaybackMarker;
        ClearShake();
        if (markerLight != null) markerLight.intensity = 0;
        remaining = 0;
    }

    private void OnPlaybackMarker(string marker, float time) => OnGSpecMarker(marker);

    public void OnGSpecMarker(string marker)
    {
        foreach (var route in routes)
        {
            if (route.marker != marker) continue;
            if (sound != null && route.sound != null) sound.PlayOneShot(route.sound);
            if (particles != null && route.particles > 0) particles.Emit(route.particles);
            if (route.nextEffect != null)
            {
                var effect = Instantiate(route.nextEffect, transform.position, transform.rotation);
                var nextPlayback = effect.GetComponentInChildren<GSpecPlayback>();
                if (nextPlayback != null)
                {
                    nextPlayback.Finished += () => Destroy(effect);
                    nextPlayback.Play();
                }
            }
            shakeStrength = Mathf.Max(0, route.shake);
            lightStrength = Mathf.Max(0, route.light);
            markerCount++;
            extent = remaining = Mathf.Max(.01f, route.duration);
            if (markerLight != null) markerLight.intensity = lightStrength;
            route.onHit?.Invoke();
        }
        Dispatched?.Invoke(marker);
    }

    private void ClearShake()
    {
        if (shakeRig != null) shakeRig.localPosition -= lastShake;
        lastShake = Vector3.zero;
    }

    private void LateUpdate()
    {
        ClearShake();
        if (remaining <= 0) return;
        remaining = Mathf.Max(0, remaining - Time.unscaledDeltaTime);
        var ratio = remaining / extent;
        if (markerLight != null) markerLight.intensity = lightStrength * ratio;
        if (shakeRig == null || shakeStrength == 0) return;
        var phase = (extent - remaining) * 96 + markerCount * 17;
        lastShake = new Vector3(Mathf.Sin(phase), Mathf.Cos(phase * 1.23f), 0) * (shakeStrength * ratio);
        shakeRig.localPosition += lastShake;
    }
}
