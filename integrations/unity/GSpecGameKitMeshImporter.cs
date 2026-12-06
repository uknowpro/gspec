#if UNITY_EDITOR
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class GSpecGameKitMeshImporter
{
    [Serializable] private sealed class Descriptor { public int version; public string kind; public Entry[] meshes; }
    [Serializable] private sealed class Entry { public string name, geometry, image; }

    public static GameObject Instantiate(string descriptorPath, string meshName, Material template)
    {
        var data = JsonUtility.FromJson<Descriptor>(File.ReadAllText(descriptorPath));
        if (data == null || data.version != 1 || data.kind != "gspec-gamekit" || data.meshes == null)
            throw new InvalidDataException("Expected a GSpec game kit descriptor.");
        var mesh = data.meshes.SingleOrDefault(entry => entry.name == meshName);
        if (mesh == null) throw new ArgumentException("Unknown GSpec mesh: " + meshName);
        var model = AssetDatabase.LoadAssetAtPath<GameObject>(AssetPath(descriptorPath, mesh.geometry));
        var texture = AssetDatabase.LoadAssetAtPath<Texture2D>(AssetPath(descriptorPath, mesh.image));
        if (model == null || texture == null) throw new FileNotFoundException("Copy the mesh and its image next to the GSpec kit.");
        if (template == null) throw new ArgumentNullException(nameof(template));

        var material = new Material(template) { name = meshName, mainTexture = texture };
        var folder = Path.GetDirectoryName(descriptorPath).Replace('\\', '/');
        var materialPath = AssetDatabase.GenerateUniqueAssetPath(folder + "/" + meshName + ".mat");
        AssetDatabase.CreateAsset(material, materialPath);
        var instance = (GameObject)PrefabUtility.InstantiatePrefab(model);
        foreach (var renderer in instance.GetComponentsInChildren<MeshRenderer>()) renderer.sharedMaterial = material;
        instance.name = meshName;
        Undo.RegisterCreatedObjectUndo(instance, "Instantiate GSpec Mesh");
        EditorSceneManager.MarkSceneDirty(instance.scene);
        return instance;
    }

    private static string AssetPath(string descriptor, string relative)
    {
        if (string.IsNullOrEmpty(relative) || Path.IsPathRooted(relative) ||
            relative.Split('/', '\\').Any(part => part == ".." || part == "."))
            throw new InvalidDataException("Use mesh and image paths relative to the GSpec kit.");
        return Path.GetDirectoryName(descriptor).Replace('\\', '/') + "/" + relative;
    }
}
#endif
