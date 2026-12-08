#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

public static class GSpecImport
{
    [Serializable] private sealed class Inventory { public string[] files; }
    [Serializable] private sealed class Pack { public int version; public string kind; public Inventory[] inventory; }
    [Serializable] private sealed class MaterialSpec { public Bake bake; public float refraction; }
    [Serializable] private sealed class Bake { public string file, fallback, blend; }
    [Serializable] private sealed class AudioSpec { public string wav; }
    [Serializable] private sealed class Skin { public Widget[] widgets; }
    [Serializable] private sealed class Widget { public string name; }

    [Serializable] public sealed class Item
    {
        public string source, asset, mode, note;
    }
    [Serializable] public sealed class Report
    {
        public string source, pipeline, editorVersion, profile, previewScene;
        public Item[] items;
    }

    private static readonly string[] CoreSuffixes =
        { ".image.json", ".frames.json", ".wav", ".sound.json", ".pack.json", ".material.json", ".ui.json" };

    [MenuItem("Assets/GSpec/Import Export", true)]
    private static bool CanImport() => Selection.objects.Any(item => IsSupported(AssetDatabase.GetAssetPath(item)));

    [MenuItem("Assets/GSpec/Import Export")]
    private static void ImportSelected()
    {
        foreach (var item in Selection.objects)
        {
            var path = AssetDatabase.GetAssetPath(item);
            if (!IsSupported(path)) continue;
            try { Debug.Log("GSpec import: " + JsonUtility.ToJson(Import(path), true)); }
            catch (Exception error) { Debug.LogError("GSpec import: " + error.Message); }
        }
    }

    public static Report Import(string source, GSpecImportProfile profile = null)
    {
        if (string.IsNullOrEmpty(source) || !source.StartsWith("Assets/", StringComparison.Ordinal) || !IsSupported(source))
            throw new ArgumentException("Select a GSpec export within Assets.");
        var generated = GeneratedFolder(source);
        if (profile == null)
        {
            var path = generated + "/ImportProfile.asset";
            profile = AssetDatabase.LoadAssetAtPath<GSpecImportProfile>(path);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<GSpecImportProfile>();
                AssetDatabase.CreateAsset(profile, path);
            }
        }
        var pipeline = DescribePipeline();
        var items = new List<Item>();
        var prefabs = new List<GameObject>();
        var paths = ManifestPaths(source);
        foreach (var path in paths)
        {
            if (items.Any(item => item.source == path)) continue;
            try { ImportItem(path, profile, pipeline, items, prefabs); }
            catch (Exception failure) { items.Add(new Item { source = path, mode = "error", note = failure.Message }); }
        }
        var report = new Report {
            source = source, editorVersion = UnityEngine.Application.unityVersion, pipeline = pipeline,
            profile = AssetDatabase.GetAssetPath(profile), items = items.ToArray()
        };
        if (prefabs.Count > 0) report.previewScene = BuildPreview(generated + "/" + BaseName(source) + "-Preview.unity", prefabs);
        var reportPath = generated + "/" + BaseName(source) + ".gspec-import.json";
        File.WriteAllText(reportPath, JsonUtility.ToJson(report, true));
        AssetDatabase.ImportAsset(reportPath);
        AssetDatabase.SaveAssets();
        return report;
    }

    public static string DescribePipeline()
    {
        var asset = GraphicsSettings.currentRenderPipeline;
        if (asset == null) return "Built-in";
        if (!asset.GetType().Name.Contains("Universal")) return asset.GetType().Name;
        var data = new SerializedObject(asset).FindProperty("m_RendererDataList");
        if (data != null && data.isArray)
        {
            var index = new SerializedObject(asset).FindProperty("m_DefaultRendererIndex")?.intValue ?? 0;
            var renderer = index >= 0 && index < data.arraySize ? data.GetArrayElementAtIndex(index).objectReferenceValue : null;
            if (renderer != null && renderer.GetType().Name == "Renderer2DData") return "URP 2D";
        }
        return "URP Forward";
    }

    private static bool IsSupported(string file) => CoreSuffixes.Any(file.EndsWith);

    private static string[] ManifestPaths(string source)
    {
        if (!source.EndsWith(".pack.json", StringComparison.Ordinal)) return new[] { source };
        var pack = Decode<Pack>(source);
        if (pack.version != 1 || pack.kind != "gspec-pack" || pack.inventory == null)
            throw new InvalidDataException("Invalid GSpec pack inventory.");
        return pack.inventory.SelectMany(entry => entry.files ?? Array.Empty<string>())
            .Where(file => IsSupported(file) || file.EndsWith(".tileset.json") || file.EndsWith(".environment.json") || file.EndsWith(".gamekit.json"))
            .Select(file => Resolve(source, file)).Distinct()
            .OrderBy(file => file.EndsWith(".image.json") ? 0 : file.EndsWith(".frames.json") ? 1 : 2)
            .ToArray();
    }

    private static void ImportItem(string path, GSpecImportProfile profile, string pipeline, List<Item> items, List<GameObject> prefabs)
    {
        string generated = GeneratedFolder(path) + "/" + BaseName(path);
        if (path.EndsWith(".image.json"))
        {
            var asset = GSpecImageImporter.Import(path, profile);
            items.Add(Result(path, asset, "native-image"));
            if (asset is Sprite sprite)
            {
                prefabs.Add(SpritePrefab(generated + "-World.prefab", sprite, profile, false));
                var ui = SpritePrefab(generated + "-UI.prefab", sprite, profile, true);
                items.Add(Result(path, ui, "ui-image", sprite.border.sqrMagnitude > 0 ? "Sliced Image" : "Simple Image"));
                items.Add(Result(path, prefabs.Last(), "sprite-renderer", "World units use the sprite pixels per unit."));
            }
        }
        else if (path.EndsWith(".frames.json"))
        {
            var prefab = GSpecPlaybackImporter.Import(path, generated + ".prefab", profile);
            GSpecFramesImporter.Import(path, generated + "-UI.anim", true, profile.pixelsPerUnit);
            prefabs.Add(prefab);
            items.Add(Result(path, prefab, "animated-prefab",
                pipeline == "URP 2D" ? "Native particle and marker shake rig. Point light requires a forward renderer." : "Native particle, marker shake and point-light rig."));
        }
        else if (path.EndsWith(".wav") || path.EndsWith(".sound.json"))
        {
            var audio = path.EndsWith(".wav") ? path : Resolve(path, Decode<AudioSpec>(path).wav);
            var clip = AssetDatabase.LoadAssetAtPath<AudioClip>(audio);
            if (clip == null) throw new FileNotFoundException("Copy the exported WAV into the project.", audio);
            items.Add(Result(path, clip, "audio"));
        }
        else if (path.EndsWith(".ui.json"))
        {
            foreach (var widget in Decode<Skin>(path).widgets ?? Array.Empty<Widget>())
            {
                var value = GSpecUIImporter.Create(path, widget.name);
                try
                {
                    value.name = widget.name;
                    var prefab = PrefabUtility.SaveAsPrefabAsset(value, generated + "-" + widget.name + ".prefab");
                    items.Add(Result(path, prefab, "ui-widget"));
                }
                finally { UnityEngine.Object.DestroyImmediate(value); }
            }
        }
        else if (path.EndsWith(".material.json"))
        {
            var descriptor = Decode<MaterialSpec>(path);
            if (pipeline == "URP Forward")
            {
                var item = GSpecSpriteMaterialImporter.Load(path, true);
                var assetPath = generated + ".mat";
                var old = AssetDatabase.LoadAssetAtPath<Material>(assetPath);
                if (old == null) AssetDatabase.CreateAsset(item, assetPath);
                else
                {
                    EditorUtility.CopySerialized(item, old);
                    EditorUtility.SetDirty(old);
                    UnityEngine.Object.DestroyImmediate(item);
                    item = old;
                }
                items.Add(Result(path, item, "urp-material", descriptor.refraction > 0 ? "Enable Camera Opaque Texture for scene refraction." : null));
            }
            else
            {
                var image = Resolve(path, descriptor.bake.fallback ?? descriptor.bake.file);
                items.Add(Result(path, AssetDatabase.LoadAssetAtPath<Texture2D>(image), "baked-material", "Use " + (descriptor.bake.blend ?? "normal") + " alpha blending."));
            }
        }
        else items.Add(new Item { source = path, mode = "descriptor", note = "Use the dedicated importer for this game asset." });
    }

    private static GameObject SpritePrefab(string destination, Sprite sprite, GSpecImportProfile profile, bool ui)
    {
        var current = AssetDatabase.LoadAssetAtPath<GameObject>(destination);
        var target = current != null ? PrefabUtility.LoadPrefabContents(destination)
            : ui ? new GameObject(sprite.name, typeof(RectTransform)) : new GameObject(sprite.name);
        try
        {
            if (ui)
            {
                var image = target.GetComponent<Image>();
                if (image == null) image = target.AddComponent<Image>();
                image.sprite = sprite;
                image.color = profile.tint;
                image.type = sprite.border.sqrMagnitude > 0 ? Image.Type.Sliced : Image.Type.Simple;
                image.SetNativeSize();
            }
            else
            {
                var image = target.GetComponent<SpriteRenderer>();
                if (image == null) image = target.AddComponent<SpriteRenderer>();
                image.sprite = sprite;
                image.color = profile.tint;
            }
            return PrefabUtility.SaveAsPrefabAsset(target, destination);
        }
        finally
        {
            if (current != null) PrefabUtility.UnloadPrefabContents(target);
            else UnityEngine.Object.DestroyImmediate(target);
        }
    }

    private static string BuildPreview(string destination, List<GameObject> prefabs)
    {
        var scene = EditorSceneManager.NewPreviewScene();
        try
        {
            var root = new GameObject("GSpec Preview");
            SceneManager.MoveGameObjectToScene(root, scene);
            var cameraObject = new GameObject("Preview Camera");
            SceneManager.MoveGameObjectToScene(cameraObject, scene);
            cameraObject.transform.SetParent(root.transform, false);
            var camera = cameraObject.AddComponent<Camera>();
            camera.orthographic = true;
            camera.orthographicSize = Mathf.Max(2.5f, Mathf.Ceil(prefabs.Count / 4f) * 1.2f);
            camera.transform.position = new Vector3(0, 0, -10);
            camera.backgroundColor = new Color(.07f, .10f, .15f);
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.tag = "MainCamera";
            var players = new List<GSpecPlayback>();
            for (var i = 0; i < prefabs.Count; i++)
            {
                if (prefabs[i] == null) continue;
                var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefabs[i], scene);
                instance.transform.SetParent(root.transform, false);
                instance.transform.position = new Vector3((i % 4 - 1.5f) * 2.5f, (Mathf.Ceil(prefabs.Count / 4f) * .5f - .5f - i / 4) * 2.2f, 0);
                var player = instance.GetComponent<GSpecPlayback>();
                if (player == null) continue;
                players.Add(player);
                var relay = instance.GetComponent<GSpecMarkerRelay>();
                if (relay != null && relay.shakeRig != null) relay.shakeRig = camera.transform;
            }
            var trigger = root.AddComponent<GSpecPreviewTrigger>();
            trigger.players = players.ToArray();
            var kitPath = Path.ChangeExtension(destination, ".prefab");
            if (PrefabUtility.SaveAsPrefabAsset(root, kitPath) == null) throw new IOException("Could not save the generated preview.");
            WritePreviewScene(destination, AssetDatabase.AssetPathToGUID(kitPath));
            return destination;
        }
        finally
        {
            EditorSceneManager.ClosePreviewScene(scene);
        }
    }

    private static void WritePreviewScene(string destination, string guid)
    {
        // The test scene is a single instance of a generated prefab. Building it this way leaves open scenes untouched.
        var scene = string.Join("\n", new[] {
            "%YAML 1.1", "%TAG !u! tag:unity3d.com,2011:", "--- !u!1001 &1001000", "PrefabInstance:",
            "  m_ObjectHideFlags: 0", "  serializedVersion: 2", "  m_Modification:", "    serializedVersion: 3",
            "    m_TransformParent: {fileID: 0}", "    m_Modifications: []", "    m_RemovedComponents: []",
            "    m_RemovedGameObjects: []", "    m_AddedGameObjects: []", "    m_AddedComponents: []",
            "  m_SourcePrefab: {fileID: 100100000, guid: " + guid + ", type: 3}", ""
        });
#if UNITY_6000_0_OR_NEWER
        scene += "--- !u!1660057539 &9223372036854775807\nSceneRoots:\n  m_ObjectHideFlags: 0\n  m_Roots:\n  - {fileID: 1001000}\n";
#endif
        File.WriteAllText(destination, scene);
        AssetDatabase.ImportAsset(destination, ImportAssetOptions.ForceUpdate);
    }

    private static string BaseName(string file)
    {
        var leaf = Path.GetFileName(file);
        return Path.GetFileNameWithoutExtension(leaf.EndsWith(".json") ? Path.GetFileNameWithoutExtension(leaf) : leaf);
    }

    private static string GeneratedFolder(string path)
    {
        var basePath = Path.GetDirectoryName(path).Replace('\\', '/');
        var generated = basePath + "/GSpecGenerated";
        if (!AssetDatabase.IsValidFolder(generated)) AssetDatabase.CreateFolder(basePath, "GSpecGenerated");
        return generated;
    }

    private static T Decode<T>(string asset) => JsonUtility.FromJson<T>(File.ReadAllText(asset));

    private static string Resolve(string descriptor, string relative)
    {
        if (string.IsNullOrEmpty(relative) || Path.IsPathRooted(relative) || relative.Split('/', '\\').Any(part => part == ".." || part == "."))
            throw new InvalidDataException("Use an asset path relative to its GSpec descriptor.");
        return Path.GetDirectoryName(descriptor).Replace('\\', '/') + "/" + relative;
    }

    private static Item Result(string source, UnityEngine.Object item, string mode, string note = null)
    {
        if (item == null) throw new InvalidDataException("A GSpec output could not be imported: " + source);
        return new Item { source = source, asset = AssetDatabase.GetAssetPath(item), mode = mode, note = note };
    }
}
#endif
