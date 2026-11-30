using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

/// <summary>
/// Builds the demo landscape procedurally: a gentle valley around the camera surrounded by ridged-noise mountains,
/// textured by height, slope and large-scale noise (lush grass, dry grass, bare dirt, rock, snow). Menu: Skyward > Build Demo Terrain. Safe to run again:
/// it regenerates the same terrain asset in place.
/// </summary>
public static class DemoSceneBuilder
{
    const string OutputFolder = "Assets/Skyward/Terrain";
    const string TerrainName = "Skyward Demo Terrain";

    const int HeightmapResolution = 513;
    const int AlphamapResolution = 512;
    // The sky is the subject: a wide plain with a low ring of mountains 2.5-5 km away, which rise only ~5-10 degrees
    // above the horizon. They give scale and catch the haze without hiding the clouds.
    const float TerrainSize = 10000f;      // meters, centered on the origin
    const float MaxHeight = 600f;          // meters
    const int Seed = 7;

    [MenuItem("Skyward/Build Demo Terrain")]
    static void Build()
    {
        if (!AssetDatabase.IsValidFolder(OutputFolder))
            AssetDatabase.CreateFolder("Assets/Skyward", "Terrain");

        TerrainData data = LoadOrCreateTerrainData();
        data.heightmapResolution = HeightmapResolution;
        data.alphamapResolution = AlphamapResolution;
        data.size = new Vector3(TerrainSize, MaxHeight, TerrainSize);

        data.SetHeights(0, 0, GenerateHeights());
        // Without a mask map, URP's Terrain Lit shader reads smoothness from the albedo alpha, so each texture's
        // alpha holds a rough, non-metallic smoothness value
        data.terrainLayers = new[]
        {
            // Different tile sizes per layer, so their repeats don't line up into one visible grid
            LoadOrCreateLayer("Grass", new Color(0.26f, 0.40f, 0.15f), 0.12f, 0.05f, 30f),
            LoadOrCreateLayer("DryGrass", new Color(0.50f, 0.48f, 0.25f), 0.14f, 0.05f, 37f),
            LoadOrCreateLayer("Dirt", new Color(0.38f, 0.31f, 0.22f), 0.16f, 0.08f, 23f),
            LoadOrCreateLayer("Rock", new Color(0.42f, 0.40f, 0.38f), 0.18f, 0.15f, 30f),
            LoadOrCreateLayer("Snow", new Color(0.92f, 0.94f, 0.97f), 0.04f, 0.35f, 30f),
        };
        data.SetAlphamaps(0, 0, GenerateSplat(data));
        EditorUtility.SetDirty(data);
        AssetDatabase.SaveAssets();

        Terrain terrain = FindOrCreateTerrain(data);
        HidePlaceholders();
        PlaceCamera(terrain);

        EditorSceneManager.MarkSceneDirty(terrain.gameObject.scene);
        Debug.Log("Skyward: demo terrain built. Save the scene (Ctrl+S) to keep it.");
    }

    // ---------------------------------------------------------------------------------------------
    // Heights
    // ---------------------------------------------------------------------------------------------
    // Normalized [0, 1] heights. Distance from the center blends from rolling hills in the valley to tall ridged
    // mountains near the edge, so the camera sits in an open valley with mountains on the horizon.
    static float[,] GenerateHeights()
    {
        int n = HeightmapResolution;
        var heights = new float[n, n];
        var offset = new Vector2(Seed * 137.1f, Seed * 59.3f);

        for (int y = 0; y < n; y++)
        {
            for (int x = 0; x < n; x++)
            {
                float u = x / (n - 1f);
                float v = y / (n - 1f);
                var p = new Vector2(u, v) * 6f + offset;

                float radius = Vector2.Distance(new Vector2(u, v), new Vector2(0.5f, 0.5f)) * 2f;  // 0 center, 1 edge
                float mountainMask = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.45f, 0.95f, radius));

                float hills = Fbm(p * 1.5f, 4) * 0.02f;
                float mountains = RidgedFbm(p, 6) * (0.35f + 0.65f * mountainMask);
                heights[y, x] = Mathf.Clamp01(hills + mountains * mountainMask);
            }
        }
        return heights;
    }

    static float Fbm(Vector2 p, int octaves)
    {
        float sum = 0f, amplitude = 0.5f, norm = 0f;
        for (int i = 0; i < octaves; i++)
        {
            sum += Mathf.PerlinNoise(p.x, p.y) * amplitude;
            norm += amplitude;
            p *= 2.03f;
            amplitude *= 0.5f;
        }
        return sum / norm;
    }

    // Ridged multifractal: 1 - |noise| makes sharp crests, and each octave is weighted by the previous one so
    // detail concentrates on the ridges instead of the valleys
    static float RidgedFbm(Vector2 p, int octaves)
    {
        float sum = 0f, amplitude = 0.5f, weight = 1f, norm = 0f;
        for (int i = 0; i < octaves; i++)
        {
            float ridge = 1f - Mathf.Abs(Mathf.PerlinNoise(p.x, p.y) * 2f - 1f);
            ridge *= ridge;
            ridge *= weight;
            weight = Mathf.Clamp01(ridge * 2f);
            sum += ridge * amplitude;
            norm += amplitude;
            p *= 2.07f;
            amplitude *= 0.5f;
        }
        return sum / norm;
    }

    // ---------------------------------------------------------------------------------------------
    // Texturing
    // ---------------------------------------------------------------------------------------------
    // Layer weights from height, slope and noise: rock on steep slopes, snow above the snow line on flatter ground.
    // The rest is ground cover, split by two noise fields so the plain isn't one flat green:
    // - dryness (km-sized patches, drier higher up): lush green grass -> yellow dry grass
    // - bare dirt in small scattered patches and on moderate slopes where grass would erode
    // Weights are normalized per texel. Layer order matches data.terrainLayers.
    static float[,,] GenerateSplat(TerrainData data)
    {
        int n = AlphamapResolution;
        var splat = new float[n, n, 5];
        var dryOffset = new Vector2(Seed * 31.7f, Seed * 11.9f);
        var dirtOffset = new Vector2(Seed * 73.3f, Seed * 47.1f);
        for (int y = 0; y < n; y++)
        {
            for (int x = 0; x < n; x++)
            {
                float u = (x + 0.5f) / n;
                float v = (y + 0.5f) / n;
                float height = data.GetInterpolatedHeight(u, v) / MaxHeight;
                float slope = data.GetSteepness(u, v);     // degrees

                float rock = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(22f, 38f, slope));
                float snow = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.55f, 0.7f, height)) * (1f - rock * 0.8f);
                float cover = Mathf.Max(0f, 1f - rock - snow);

                // ~1-2 km meadows (uv * 8 over a 10 km terrain), biased drier with height
                float dryness = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.42f, 0.62f, Fbm(new Vector2(u, v) * 8f + dryOffset, 4) + height * 1.5f));
                // ~200-400 m bare patches, plus eroded moderate slopes
                float dirt = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.60f, 0.72f, Fbm(new Vector2(u, v) * 30f + dirtOffset, 3))) * 0.8f;
                dirt = Mathf.Max(dirt, Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(14f, 24f, slope)) * 0.6f);

                float dirtWeight = cover * dirt;
                float dryWeight = (cover - dirtWeight) * dryness;
                float lushWeight = cover - dirtWeight - dryWeight;

                float total = Mathf.Max(lushWeight + dryWeight + dirtWeight + rock + snow, 1e-4f);
                splat[y, x, 0] = lushWeight / total;
                splat[y, x, 1] = dryWeight / total;
                splat[y, x, 2] = dirtWeight / total;
                splat[y, x, 3] = rock / total;
                splat[y, x, 4] = snow / total;
            }
        }
        return splat;
    }

    static TerrainLayer LoadOrCreateLayer(string name, Color color, float variation, float smoothness, float tileSize)
    {
        string texturePath = $"{OutputFolder}/{name}_Albedo.asset";
        string layerPath = $"{OutputFolder}/{name}.terrainlayer";

        // Regenerated every run; overwriting in place keeps the asset GUID, so the layer reference stays valid
        Texture2D generated = MakeNoiseTexture(color, variation, smoothness);
        var texture = AssetDatabase.LoadAssetAtPath<Texture2D>(texturePath);
        if (texture == null)
        {
            texture = generated;
            AssetDatabase.CreateAsset(texture, texturePath);
        }
        else
        {
            EditorUtility.CopySerialized(generated, texture);
            Object.DestroyImmediate(generated);
        }

        var layer = AssetDatabase.LoadAssetAtPath<TerrainLayer>(layerPath);
        if (layer == null)
        {
            layer = new TerrainLayer();
            AssetDatabase.CreateAsset(layer, layerPath);
        }
        layer.diffuseTexture = texture;
        layer.tileSize = new Vector2(tileSize, tileSize);
        layer.metallic = 0f;
        layer.smoothness = smoothness;
        layer.specular = Color.black;

        // Use the constant smoothness above instead of the albedo alpha (m_SmoothnessSource: 0 = constant,
        // 1 = albedo alpha, the default). Set through the serialized field so it works across Unity versions.
        var serialized = new SerializedObject(layer);
        SerializedProperty source = serialized.FindProperty("m_SmoothnessSource");
        if (source != null)
        {
            source.intValue = 0;
            serialized.ApplyModifiedPropertiesWithoutUndo();
        }
        EditorUtility.SetDirty(layer);
        return layer;
    }

    // Small tileable texture: a flat color with low-frequency brightness variation, so large areas don't look flat.
    // Alpha is the smoothness (URP Terrain Lit reads it when there is no mask map).
    static Texture2D MakeNoiseTexture(Color color, float variation, float smoothness)
    {
        const int size = 64;
        var texture = new Texture2D(size, size, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Repeat };
        var pixels = new Color[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                // Periodic noise: sample on a circle in each axis so the texture tiles
                float a = x / (float)size * Mathf.PI * 2f;
                float b = y / (float)size * Mathf.PI * 2f;
                float n = Mathf.PerlinNoise(3f + Mathf.Cos(a) * 1.5f + Mathf.Sin(b) * 0.7f, 5f + Mathf.Sin(a) * 1.5f + Mathf.Cos(b) * 0.7f);
                Color shaded = color * (1f + (n - 0.5f) * 2f * variation);
                shaded.a = smoothness;
                pixels[y * size + x] = shaded;
            }
        }
        texture.SetPixels(pixels);
        texture.Apply(true);
        return texture;
    }

    // ---------------------------------------------------------------------------------------------
    // Scene
    // ---------------------------------------------------------------------------------------------
    static TerrainData LoadOrCreateTerrainData()
    {
        string path = $"{OutputFolder}/DemoTerrain.asset";
        var data = AssetDatabase.LoadAssetAtPath<TerrainData>(path);
        if (data == null)
        {
            data = new TerrainData();
            AssetDatabase.CreateAsset(data, path);
        }
        return data;
    }

    static Terrain FindOrCreateTerrain(TerrainData data)
    {
        GameObject go = GameObject.Find(TerrainName);
        if (go == null)
        {
            go = Terrain.CreateTerrainGameObject(data);
            go.name = TerrainName;
            Undo.RegisterCreatedObjectUndo(go, "Create demo terrain");
        }
        go.transform.position = new Vector3(-TerrainSize * 0.5f, 0f, -TerrainSize * 0.5f);

        var terrain = go.GetComponent<Terrain>();
        terrain.terrainData = data;
        go.GetComponent<TerrainCollider>().terrainData = data;
        terrain.basemapDistance = 4000f;
        terrain.heightmapPixelError = 3f;
        return terrain;
    }

    // The flat ground plane and test cubes from the earlier milestones would cut through the terrain
    static void HidePlaceholders()
    {
        foreach (string name in new[] { "Ground", "Cube", "Cube (1)", "Cube (2)" })
        {
            GameObject go = GameObject.Find(name);
            if (go != null)
            {
                Undo.RecordObject(go, "Hide placeholder");
                go.SetActive(false);
            }
        }
    }

    static void PlaceCamera(Terrain terrain)
    {
        Camera camera = Camera.main;
        if (camera == null)
            return;

        Undo.RecordObject(camera.transform, "Place camera");
        Undo.RecordObject(camera, "Camera far plane");
        float ground = terrain.SampleHeight(Vector3.zero) + terrain.transform.position.y;
        camera.transform.position = new Vector3(0f, ground + 40f, 0f);
        camera.transform.rotation = Quaternion.Euler(-18f, 0f, 0f);
        // Must reach the terrain corners (~7.1 km); beyond the far plane the sky shader treats pixels as sky
        camera.farClipPlane = Mathf.Max(camera.farClipPlane, 8000f);
    }
}
