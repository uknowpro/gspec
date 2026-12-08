using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public static class MaterialUnitySmoke
{
    private const string Pack = "Assets/GSpecSmoke/pack/";
    private const int Size = 96;

    [Serializable] private class MaterialDescriptor { public Bake bake; }
    [Serializable] private class Bake { public string file, fallback; public int timeMs; }

    public static void Run()
    {
        var path = Pack + "prismatic_breach.material.json";
        var descriptor = JsonUtility.FromJson<MaterialDescriptor>(File.ReadAllText(path));
        var material = GSpecSpriteMaterialImporter.Load(path);
        material.SetFloat("_MaterialTime", descriptor.bake.timeMs / 1000f);
        var renderer = ScriptableObject.CreateInstance<UniversalRendererData>();
        var pipeline = UniversalRenderPipelineAsset.Create(renderer);
        pipeline.supportsCameraOpaqueTexture = true;
        GraphicsSettings.defaultRenderPipeline = pipeline;
        QualitySettings.renderPipeline = pipeline;
        var camera = new GameObject("GSpec probe camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(0, 0, -3);
        camera.orthographic = true;
        camera.orthographicSize = 0.5f;
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.backgroundColor = Color.black;
        camera.allowHDR = camera.allowMSAA = false;
        var background = AssetDatabase.LoadAssetAtPath<Texture2D>(Pack + "bulkhead.png");
        var backdrop = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
        backdrop.SetTexture("_BaseMap", background);
        Quad("Backdrop", 0.5f, backdrop);
        Quad("Prismatic breach", 0, material);

        var target = new RenderTexture(Size, Size, 24, RenderTextureFormat.ARGB32);
        var request = new UniversalRenderPipeline.SingleCameraRequest { destination = target };
        RenderPipeline.SubmitRenderRequest(camera, request);
        var frame = new Texture2D(Size, Size, TextureFormat.RGBA32, false);
        RenderTexture.active = target;
        frame.ReadPixels(new Rect(0, 0, Size, Size), 0, 0);
        frame.Apply();
        RenderTexture.active = null;
        var shaderErrors = ShaderUtil.GetShaderMessages(material.shader).Where(item => item.severity.ToString() == "Error").ToArray();
        if (shaderErrors.Length != 0) throw new InvalidOperationException(string.Join("\n", shaderErrors.Select(item => item.message)));

        var render = frame.GetPixels32();
        var bake = ReadPNG(descriptor.bake.file);
        var fallback = ReadPNG(descriptor.bake.fallback);
        var mean = render.Zip(bake, Distance).Average();
        if (fallback[0].a != 0 || mean > 0.16 || render.Select(pixel => pixel.r).Distinct().Count() < 32)
            throw new InvalidOperationException("Material frame differs from the bake. Mean RGB distance: " + mean.ToString("F4"));
        File.WriteAllBytes("unity.png", frame.EncodeToPNG());
        Debug.Log("GSpec Unity material matched the PNG bake. Mean RGB distance: " + mean.ToString("F4"));
    }

    private static void Quad(string name, float depth, Material material)
    {
        var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
        quad.name = name;
        quad.transform.position = new Vector3(0, 0, depth);
        quad.GetComponent<Renderer>().sharedMaterial = material;
    }

    private static Color32[] ReadPNG(string name)
    {
        var texture = new Texture2D(2, 2, TextureFormat.RGBA32, false);
        if (!texture.LoadImage(File.ReadAllBytes(Pack + name)) || texture.width != Size || texture.height != Size)
            throw new InvalidDataException("Invalid material PNG " + name);
        return texture.GetPixels32();
    }

    private static float Distance(Color32 a, Color32 b) =>
        (Math.Abs(a.r - b.r) + Math.Abs(a.g - b.g) + Math.Abs(a.b - b.b)) / 765f;
}
