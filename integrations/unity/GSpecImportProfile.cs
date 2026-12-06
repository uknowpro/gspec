using UnityEngine;

[CreateAssetMenu(fileName = "GSpecImportProfile", menuName = "GSpec/Import Profile")]
public sealed class GSpecImportProfile : ScriptableObject
{
    [Min(1)] public float pixelsPerUnit = 100;
    public bool overrideImageSettings;
    public FilterMode imageFilter = FilterMode.Point;
    public ImageCompression imageCompression = ImageCompression.Lossless;
    public Color tint = Color.white;
    [Range(0, 1)] public float volume = 1;
    [Range(.25f, 4)] public float playbackSpeed = 1;
    public bool nativeParticles = true;
    public bool cameraShake = true;
    public bool markerLighting = true;

    public enum ImageCompression { Lossless, Normal, High }
}
