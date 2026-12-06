using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Events;
using UnityEngine;
using UnityEngine.UI;

public static class GSpecUIImporter
{
    [Serializable] private class Skin { public int version; public string kind; public Art[] images; public Widget[] widgets; }
    [Serializable] private class Art { public string name, descriptor; }
    [Serializable] private class States { public string normal, hover, pressed, disabled, focus; }
    [Serializable] private class Widget
    {
        public string name, kind, sprite, track, fill, shape, audioFile;
        public float progress;
        public States states;
    }

    public static GameObject Create(string manifestPath, string widgetName)
    {
        if (manifestPath == null || !manifestPath.StartsWith("Assets/", StringComparison.Ordinal) ||
            !manifestPath.EndsWith(".ui.json", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Select a GSpec .ui.json within Assets.");
        var skin = JsonUtility.FromJson<Skin>(File.ReadAllText(manifestPath));
        var widget = skin?.widgets?.FirstOrDefault(row => row.name == widgetName);
        if (skin == null || skin.version != 1 || skin.kind != "gspec-ui" || skin.images == null || widget == null)
            throw new InvalidDataException("Invalid GSpec UI widget.");
        var folder = Path.GetDirectoryName(manifestPath).Replace('\\', '/');
        string Resolve(string relative)
        {
            if (string.IsNullOrEmpty(relative) || relative.Contains("\\") || relative.Contains(":") ||
                relative.Split('/').Any(part => part.Length == 0 || part == "." || part == ".."))
                throw new InvalidDataException("Expected a relative UI asset path.");
            return folder + "/" + relative;
        }
        Sprite SpriteFor(string name)
        {
            var image = skin.images.FirstOrDefault(row => row.name == name);
            if (image == null) throw new InvalidDataException("Missing UI sprite " + name);
            return GSpecImageImporter.Import(Resolve(image.descriptor)) as Sprite
                ?? throw new InvalidDataException("Expected a GSpec sprite for " + name);
        }
        void SetImage(Image image, Sprite sprite)
        {
            image.sprite = sprite;
            image.type = sprite.border != Vector4.zero ? Image.Type.Sliced : Image.Type.Simple;
        }

        var root = new GameObject(widget.name, typeof(RectTransform));
        try
        {
            var image = root.AddComponent<Image>();
            if (widget.kind == "button")
            {
                SetImage(image, SpriteFor(widget.states.normal));
                var button = root.AddComponent<Button>();
                button.targetGraphic = image;
                button.transition = Selectable.Transition.SpriteSwap;
                button.spriteState = new SpriteState { highlightedSprite = SpriteFor(widget.states.hover),
                    pressedSprite = SpriteFor(widget.states.pressed), disabledSprite = SpriteFor(widget.states.disabled),
                    selectedSprite = SpriteFor(widget.states.focus) };
                if (!string.IsNullOrEmpty(widget.audioFile))
                {
                    var sound = root.AddComponent<AudioSource>();
                    sound.playOnAwake = false;
                    sound.clip = AssetDatabase.LoadAssetAtPath<AudioClip>(Resolve(widget.audioFile));
                    if (sound.clip == null) throw new FileNotFoundException("Missing UI sound " + widget.audioFile);
                    UnityEventTools.AddPersistentListener(button.onClick, sound.Play);
                }
            }
            else if (widget.kind == "gauge")
            {
                SetImage(image, SpriteFor(widget.track));
                var fill = new GameObject("Fill", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
                fill.transform.SetParent(root.transform, false);
                fill.rectTransform.anchorMin = Vector2.zero;
                fill.rectTransform.anchorMax = Vector2.one;
                fill.rectTransform.offsetMin = fill.rectTransform.offsetMax = Vector2.zero;
                fill.raycastTarget = false;
                fill.sprite = SpriteFor(widget.fill);
                fill.type = Image.Type.Filled;
                fill.fillMethod = widget.shape == "ring" ? Image.FillMethod.Radial360 : Image.FillMethod.Horizontal;
                fill.fillOrigin = widget.shape == "ring" ? (int)Image.Origin360.Top : (int)Image.OriginHorizontal.Left;
                fill.fillAmount = Mathf.Clamp01(widget.progress / 100f);
            }
            else SetImage(image, SpriteFor(widget.sprite));
            image.SetNativeSize();
            return root;
        }
        catch
        {
            UnityEngine.Object.DestroyImmediate(root);
            throw;
        }
    }
}
