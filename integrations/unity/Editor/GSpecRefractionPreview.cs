using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

public static class GSpecRefractionPreview
{
    // Sibling PNGs are rendered by GSpec export. Reuse the selected camera option
    // when making a build, since URP can override the pipeline setting per camera.
    [MenuItem("Assets/GSpec/Preview Refraction Output", false, 2000)]
    private static void Open()
    {
        var path = AssetDatabase.GetAssetPath(Selection.activeObject);
        if (string.IsNullOrEmpty(path) || !path.EndsWith(".material.json"))
            throw new InvalidDataException("Select the exported GSpec material descriptor.");
        var pipeline = GraphicsSettings.currentRenderPipeline;
        var name = pipeline == null ? "Built-in" : pipeline.GetType().Name;
        var opaque = pipeline != null && pipeline.GetType().Name == "UniversalRenderPipelineAsset" &&
            pipeline.GetType().GetProperty("supportsCameraOpaqueTexture")?.GetValue(pipeline) is true;
        var stem = path.Substring(0, path.Length - ".material.json".Length);
        var fallback = AssetDatabase.LoadAssetAtPath<Texture2D>(stem + ".png");
        var window = EditorWindow.GetWindow<PreviewWindow>(true, "GSpec Refraction");
        window.Configure(name, opaque, path, fallback);
    }

    private sealed class PreviewWindow : EditorWindow
    {
        private string pipeline;
        private bool opaque;
        private string descriptor;
        private Texture2D bitmap;
        public void Configure(string displayName, bool capture, string path, Texture2D image)
        {
            pipeline = displayName;
            opaque = capture;
            descriptor = path;
            bitmap = image;
        }
        private void OnGUI()
        {
            EditorGUILayout.LabelField(pipeline, EditorStyles.boldLabel);
            EditorGUILayout.HelpBox(opaque ? "URP Opaque Texture is enabled at pipeline level. Check per-camera overrides."
                : "This configuration uses the baked texture. Export a PNG beside the material descriptor.", MessageType.Info);
            EditorGUILayout.LabelField(descriptor);
            bitmap = (Texture2D)EditorGUILayout.ObjectField("Baked output", bitmap, typeof(Texture2D), false);
            if (bitmap != null) EditorGUI.DrawPreviewTexture(GUILayoutUtility.GetAspectRect((float)bitmap.width / bitmap.height),
                bitmap, null, ScaleMode.ScaleToFit);
        }
    }
}
