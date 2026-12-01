using System.Linq;
using UnityEngine;
using UnityEngine.Profiling;
using UnityEngine.Rendering.Universal;

/// <summary>
/// Runtime debug panel (Play mode): GPU timings per pass, the time of day and weather controls, weather presets,
/// debug views and a switch for every optimization.
/// Unity's GPU Usage profiler module does not show URP passes, so timings come from two sources: the whole-frame
/// GPU time from FrameTimingManager, and GPU-collecting samplers around each Skyward compute pass. URP's own
/// full-screen pass does not collect GPU time, so "Measure" finds its cost by difference: it averages the GPU frame
/// time with the sky pass on, then off (the compute passes keep running), and subtracts.
/// "Hide panel" collapses it for clean screenshots and videos.
/// </summary>
public class SkyProfilerHUD : MonoBehaviour
{
    public FullScreenPassRendererFeature skyFeature;
    public string passMarkerName = "SkyAndClouds";
    [Range(10, 240)] public int averageFrames = 60;
    public bool showPanel = true;
    /// <summary>Hides the panel and the "Show panel" button too (set by SkyShotCapture for clean shots)</summary>
    [System.NonSerialized] public bool hideAll;

    public bool IsMeasuring => measurePhase != MeasurePhase.Idle;
    public void MeasureCompositePass() => StartMeasurement();

    readonly FrameTiming[] timings = new FrameTiming[1];

    // Marker name -> recorder; index 0 is the full-screen composite pass
    string[] markerNames;
    string[] markerLabels;
    Recorder[] recorders;
    double[] markerSums;
    float[] markerMs;

    double gpuSum, cpuSum;
    int frameCount;
    float gpuFrameMs, cpuFrameMs;
    Vector2 scroll;

    // Composite-pass measurement by difference (sky pass on minus off)
    enum MeasurePhase { Idle, SkyOn, SkyOff }
    const int MeasureWarmupFrames = 15;
    const int MeasureSampleFrames = 90;
    MeasurePhase measurePhase = MeasurePhase.Idle;
    int measureFrames;
    double measureSum, measureOnMs;
    float compositeMs = -1f;

    SkyController controller;
    SkyExposure exposure;
    SkyLUTRenderer lutRenderer;

    void OnEnable()
    {
        controller = GetComponent<SkyController>();
        exposure = GetComponent<SkyExposure>();
        lutRenderer = GetComponent<SkyLUTRenderer>();

        markerNames = new[]
        {
            passMarkerName,
            SkyLUTRenderer.AtmosphereSamplerName,
            SkyLUTRenderer.WeatherSamplerName,
            SkyLUTRenderer.CloudSamplerName,
        };
        markerLabels = new[] { "Composite pass", "Atmosphere LUTs", "Weather map", "Low-res clouds" };
        recorders = new Recorder[markerNames.Length];
        markerSums = new double[markerNames.Length];
        markerMs = new float[markerNames.Length];
        for (int i = 0; i < markerNames.Length; i++)
        {
            recorders[i] = Recorder.Get(markerNames[i]);
            recorders[i].enabled = true;
        }
    }

    void OnDisable()
    {
        if (recorders != null)
        {
            foreach (Recorder recorder in recorders)
            {
                if (recorder != null)
                    recorder.enabled = false;
            }
        }
        // Never leave the sky switched off in the renderer asset
        if (skyFeature != null)
            skyFeature.SetActive(true);
    }

    void Update()
    {
        FrameTimingManager.CaptureFrameTimings();
        if (FrameTimingManager.GetLatestTimings(1, timings) > 0)
        {
            gpuSum += timings[0].gpuFrameTime;
            cpuSum += timings[0].cpuFrameTime;
            UpdateMeasurement(timings[0].gpuFrameTime);
        }
        for (int i = 0; i < recorders.Length; i++)
        {
            if (recorders[i] != null && recorders[i].isValid)
                markerSums[i] += recorders[i].gpuElapsedNanoseconds / 1e6;
        }

        frameCount++;
        if (frameCount >= averageFrames)
        {
            gpuFrameMs = (float)(gpuSum / frameCount);
            cpuFrameMs = (float)(cpuSum / frameCount);
            for (int i = 0; i < markerSums.Length; i++)
            {
                markerMs[i] = (float)(markerSums[i] / frameCount);
                markerSums[i] = 0.0;
            }
            gpuSum = cpuSum = 0.0;
            frameCount = 0;
        }
    }

    void StartMeasurement()
    {
        if (skyFeature == null || !skyFeature.isActive)
            return;
        measurePhase = MeasurePhase.SkyOn;
        measureFrames = 0;
        measureSum = 0.0;
    }

    void UpdateMeasurement(double gpuMs)
    {
        if (measurePhase == MeasurePhase.Idle)
            return;
        // Skip a few frames after each switch so the GPU timing reflects the new state
        measureFrames++;
        if (measureFrames > MeasureWarmupFrames)
            measureSum += gpuMs;
        if (measureFrames < MeasureWarmupFrames + MeasureSampleFrames)
            return;

        double average = measureSum / MeasureSampleFrames;
        measureFrames = 0;
        measureSum = 0.0;
        if (measurePhase == MeasurePhase.SkyOn)
        {
            measureOnMs = average;
            skyFeature.SetActive(false);
            measurePhase = MeasurePhase.SkyOff;
        }
        else
        {
            compositeMs = Mathf.Max(0f, (float)(measureOnMs - average));
            skyFeature.SetActive(true);
            measurePhase = MeasurePhase.Idle;
        }
    }

    void OnGUI()
    {
        if (hideAll)
            return;
        if (!showPanel)
        {
            if (GUI.Button(new Rect(10, 10, 90, 22), "Show panel"))
                showPanel = true;
            return;
        }

        GUILayout.BeginArea(new Rect(10, 10, 340, Screen.height - 20));
        scroll = GUILayout.BeginScrollView(scroll);
        GUILayout.BeginVertical(GUI.skin.box);

        if (GUILayout.Button("Hide panel"))
            showPanel = false;
        DrawCapture();

        DrawTimings();
        if (controller != null)
        {
            DrawTimeOfDay();
            DrawWeather();
            DrawDebugViews();
        }
        DrawOptimizations();

        GUILayout.EndVertical();
        GUILayout.EndScrollView();
        GUILayout.EndArea();
    }

    void DrawTimings()
    {
        Header("GPU timings");
        GUILayout.Label($"GPU frame: {gpuFrameMs:F2} ms   CPU frame: {cpuFrameMs:F2} ms   (avg of {averageFrames})");
        for (int i = 0; i < markerNames.Length; i++)
        {
            if (markerMs[i] > 0f)
                GUILayout.Label($"  {markerLabels[i]}: {markerMs[i]:F3} ms");
            else if (i == 0)
                DrawCompositeMeasurement();
            else
                GUILayout.Label($"  {markerLabels[i]}: n/a");
        }
        if (exposure != null && exposure.enabled)
            GUILayout.Label($"Exposure: {exposure.CurrentEV:+0.00;-0.00} EV   sky lum {exposure.SkyLuminance:F3}");
    }

    // Automatic README screenshots (SkyShotCapture), added on demand so no scene setup is needed
    void DrawCapture()
    {
        var capture = GetComponent<SkyShotCapture>();
        if (capture != null && capture.IsCapturing)
            return;     // keep the panel clean in the captured shots

        var demo = GetComponent<SkyDemoSequence>();
        if (demo != null && demo.IsPlaying)
        {
            if (GUILayout.Button("Stop demo"))
                demo.Stop();
            return;
        }
        if (GUILayout.Button("Play demo (for the video)"))
        {
            if (demo == null)
                demo = gameObject.AddComponent<SkyDemoSequence>();
            demo.Play();
        }
        if (GUILayout.Button("Capture final shots (to img/)"))
        {
            if (capture == null)
                capture = gameObject.AddComponent<SkyShotCapture>();
            capture.CaptureAll();
        }
        if (capture != null && capture.Status.Length > 0)
            GUILayout.Label(capture.Status);
    }

    void DrawCompositeMeasurement()
    {
        GUILayout.BeginHorizontal();
        string value = measurePhase != MeasurePhase.Idle ? "measuring..."
                     : compositeMs >= 0f ? $"{compositeMs:F3} ms (sky on - off)"
                     : "press Measure";
        GUILayout.Label($"  {markerLabels[0]}: {value}");
        GUI.enabled = measurePhase == MeasurePhase.Idle && skyFeature != null;
        if (GUILayout.Button("Measure", GUILayout.Width(70)))
            StartMeasurement();
        GUI.enabled = true;
        GUILayout.EndHorizontal();
    }

    void DrawTimeOfDay()
    {
        Header("Time of day");
        controller.timeOfDay = Slider($"Time {FormatTime(controller.timeOfDay)}", controller.timeOfDay, 0f, 24f);
        controller.animateTime = GUILayout.Toggle(controller.animateTime, " Animate time");
        controller.hoursPerSecond = Slider($"Speed {controller.hoursPerSecond:F2} h/s", controller.hoursPerSecond, 0.05f, 4f);
    }

    void DrawWeather()
    {
        Header("Weather");
        GUILayout.BeginHorizontal();
        foreach (SkyController.WeatherPreset preset in System.Enum.GetValues(typeof(SkyController.WeatherPreset)))
        {
            if (preset == SkyController.WeatherPreset.Custom)
                continue;
            bool selected = controller.weatherPreset == preset;
            if (GUILayout.Toggle(selected, preset.ToString(), GUI.skin.button) && !selected)
                controller.weatherPreset = preset;
        }
        GUILayout.EndHorizontal();

        controller.coverage = Slider($"Coverage {controller.coverage:F2}", controller.coverage, 0f, 1f);
        controller.cloudDensity = Slider($"Density {controller.cloudDensity:F2}", controller.cloudDensity, 0f, 2f);
        controller.cloudTypeBias = Slider($"Cloud type bias {controller.cloudTypeBias:+0.00;-0.00}", controller.cloudTypeBias, -1f, 1f);
        controller.windSpeed = Slider($"Wind speed {controller.windSpeed:F0} m/s", controller.windSpeed, 0f, 60f);
        controller.weatherScale = Slider($"Cloud region size {controller.weatherScale / 1000f:F1} km", controller.weatherScale, 4000f, 30000f);
        controller.evolutionSpeed = Slider($"Cloud evolution {controller.evolutionSpeed:F2}x", controller.evolutionSpeed, 0f, 2f);
        controller.curlStrength = Slider($"Curl strength {controller.curlStrength:F2}", controller.curlStrength, 0f, 1f);
        controller.cloudBrightness = Slider($"Cloud brightness {controller.cloudBrightness:F2}", controller.cloudBrightness, 0.1f, 1f);
        controller.rainAmount = Slider($"Rain shafts {controller.rainAmount:F2}", controller.rainAmount, 0f, 1f);
        controller.lightning = Slider($"Lightning {controller.lightning:F2}", controller.lightning, 0f, 1f);
        controller.hazeDistance = Slider($"Haze distance {controller.hazeDistance / 1000f:F1} km", controller.hazeDistance, 0f, 30000f);
        controller.stylizedClouds = GUILayout.Toggle(controller.stylizedClouds, " Stylized (toon) clouds");
        controller.freezeClouds = GUILayout.Toggle(controller.freezeClouds, " Freeze clouds");
    }

    void DrawDebugViews()
    {
        Header("Debug views");
        controller.debugWeatherMap = GUILayout.Toggle(controller.debugWeatherMap, " Weather map (R coverage, G type, B density)");
        controller.debugLuts = GUILayout.Toggle(controller.debugLuts, " Atmosphere LUTs");
    }

    void DrawOptimizations()
    {
        Header("Optimizations");
        if (skyFeature == null)
        {
            GUILayout.Label("Sky feature not assigned");
            return;
        }

        bool active = GUILayout.Toggle(skyFeature.isActive, " Sky pass enabled");
        if (active != skyFeature.isActive)
            skyFeature.SetActive(active);

        Material material = skyFeature.passMaterial;
        if (material == null)
            return;
        KeywordToggle(material, "_SKY_LUT", "_SkyLut", " Atmosphere LUTs");
        KeywordToggle(material, "_BAKED_WEATHER", "_BakedWeather", " Baked weather map");
        KeywordToggle(material, "_BAKED_NOISE", "_BakedNoise", " Baked noise");
        string resolution = lutRenderer != null ? $" ({lutRenderer.cloudResolution})" : "";
        KeywordToggle(material, "_CLOUDS_LOWRES", "_LowResClouds", $" Low-res clouds{resolution}");
    }

    static void Header(string text)
    {
        GUILayout.Space(4);
        GUILayout.Label($"<b>{text}</b>", new GUIStyle(GUI.skin.label) { richText = true });
    }

    static float Slider(string label, float value, float min, float max)
    {
        GUILayout.Label(label);
        return GUILayout.HorizontalSlider(value, min, max);
    }

    static string FormatTime(float hours)
    {
        int h = Mathf.FloorToInt(hours) % 24;
        int m = Mathf.FloorToInt((hours - Mathf.Floor(hours)) * 60f);
        return $"{h:00}:{m:00}";
    }

    // Shows a material keyword as a checkbox. The float property keeps the material inspector's [Toggle] in sync.
    static void KeywordToggle(Material material, string keyword, string floatProperty, string label)
    {
        bool enabled = material.IsKeywordEnabled(keyword);
        bool newEnabled = GUILayout.Toggle(enabled, label);
        if (newEnabled == enabled)
            return;

        if (newEnabled)
            material.EnableKeyword(keyword);
        else
            material.DisableKeyword(keyword);
        material.SetFloat(floatProperty, newEnabled ? 1f : 0f);
    }

#if UNITY_EDITOR
    void Reset() => FindSkyFeature();

    void OnValidate()
    {
        if (skyFeature == null)
            FindSkyFeature();
    }

    void FindSkyFeature()
    {
        var rendererData = UnityEditor.AssetDatabase.LoadAssetAtPath<UniversalRendererData>("Assets/Settings/PC_Renderer.asset");
        if (rendererData != null)
        {
            skyFeature = rendererData.rendererFeatures
                .OfType<FullScreenPassRendererFeature>()
                .FirstOrDefault(f => f != null && f.name == "SkyAndClouds");
        }
    }
#endif
}
