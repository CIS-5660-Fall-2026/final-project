using System.Collections;
using UnityEngine;
using UnityEngine.Rendering.Universal;

/// <summary>
/// Scripted demo for the final video (Play mode). Start screen recording, press "Play demo" in the HUD, stop when
/// the caption says the demo is over. Six segments, each opened by a caption in the bottom-left corner:
///   1. Sunset flythrough   2. Day-night cycle   3. Cloud detail   4. Weather presets (incl. Storm with lightning
///   and Thunderhead)   5. Physically based vs toon   6. Optimizations
/// The panel is hidden except in the optimization segment, where the GPU timings are the point. Every setting the
/// demo touches, including the material's optimization keywords, is restored at the end or when it is stopped.
/// </summary>
public class SkyDemoSequence : MonoBehaviour
{
    public bool showCaptions = true;
    [Tooltip("Hours per second during the day-night segment")]
    public float dayNightSpeed = 1f;

    public bool IsPlaying { get; private set; }
    public string Caption { get; private set; } = "";

    SkyController controller;
    SkyProfilerHUD hud;
    Camera mainCamera;
    CameraFlythrough flythrough;
    Material skyMaterial;
    Snapshot saved;
    Coroutine routine;
    GUIStyle captionStyle;

    static readonly (string keyword, string property)[] OptimizationKeywords =
    {
        ("_CLOUDS_LOWRES", "_LowResClouds"),
        ("_BAKED_WEATHER", "_BakedWeather"),
        ("_SKY_LUT", "_SkyLut"),
        ("_BAKED_NOISE", "_BakedNoise"),
    };

    struct Snapshot
    {
        public float time, transitionSeconds, coverage, density, typeBias, wind, curl, haze, brightness, weatherScale;
        public bool animate, freeze, stylized, debugWeather, debugLuts, panel, flythroughEnabled;
        public SkyController.WeatherPreset preset;
        public CameraFlythrough.Mode mode;
        public float turnSpeed, speedBackup;
        public Vector3 cameraPosition;
        public Quaternion cameraRotation;
        public bool[] keywords;
    }

    public void Play()
    {
        if (IsPlaying || !Application.isPlaying)
            return;
        controller = FindFirstObjectByType<SkyController>();
        hud = FindFirstObjectByType<SkyProfilerHUD>();
        mainCamera = Camera.main;
        if (controller == null || mainCamera == null)
        {
            Debug.LogError("SkyDemoSequence: needs a SkyController and a Main Camera");
            return;
        }
        flythrough = mainCamera.GetComponent<CameraFlythrough>();
        if (flythrough == null)
            flythrough = mainCamera.gameObject.AddComponent<CameraFlythrough>();
        FullScreenPassRendererFeature feature = hud != null ? hud.skyFeature : null;
        skyMaterial = feature != null ? feature.passMaterial : null;

        saved = Save();
        IsPlaying = true;
        routine = StartCoroutine(DemoRoutine());
    }

    public void Stop()
    {
        if (!IsPlaying)
            return;
        if (routine != null)
            StopCoroutine(routine);
        Restore();
    }

    // Exiting Play mode mid-demo must not leave the material's keywords switched off (it is an asset)
    void OnDisable() => Stop();

    IEnumerator DemoRoutine()
    {
        yield return WarmUpShaderVariants();
        controller.debugWeatherMap = false;
        controller.debugLuts = false;
        controller.stylizedClouds = false;
        controller.freezeClouds = false;
        SetPanel(false);

        // 1. Sunset flythrough: slow pan, clouds drifting, sun going down
        Caption = "Volumetric clouds at sunset";
        yield return SetWeather(SkyController.WeatherPreset.Cloudy, instant: true);
        controller.timeOfDay = 17.6f;
        controller.animateTime = true;
        controller.hoursPerSecond = 0.025f;
        SetCamera(CameraFlythrough.Mode.Pan, 5f);
        yield return new WaitForSeconds(16f);

        // 2. Day-night cycle from dawn, a full day
        Caption = "Day-night cycle: LUT atmosphere, moon and stars, auto exposure";
        controller.timeOfDay = 5f;
        controller.hoursPerSecond = dayNightSpeed;
        SetCamera(CameraFlythrough.Mode.Orbit, 6f);
        yield return new WaitForSeconds(24f / Mathf.Max(dayNightSpeed, 0.01f));
        controller.animateTime = false;

        // 3. Cloud detail: billowy cumulus tops (the post-critique improvement)
        Caption = "Cumulus tops: Worley fBm billows that shadow each other";
        controller.timeOfDay = 11f;
        yield return SetWeather(SkyController.WeatherPreset.Cloudy, instant: true);
        SetCamera(CameraFlythrough.Mode.Pan, 2f);
        yield return new WaitForSeconds(14f);

        // 4. Weather presets, blending over 6 s each. Storm is held longer with two scripted lightning strikes,
        // so the recording never misses one.
        SetCamera(CameraFlythrough.Mode.Pan, 3f);
        controller.timeOfDay = 13f;
        controller.presetTransitionSeconds = 6f;
        yield return SetWeather(SkyController.WeatherPreset.Clear, instant: true);
        var stops = new (SkyController.WeatherPreset preset, string caption, float hold)[]
        {
            (SkyController.WeatherPreset.Clear,       "Weather: Clear", 7f),
            (SkyController.WeatherPreset.Cloudy,      "Weather: Cloudy (broken cumulus)", 9f),
            (SkyController.WeatherPreset.Overcast,    "Weather: Overcast (low stratocumulus deck)", 9f),
            (SkyController.WeatherPreset.Storm,       "Weather: Storm (low dark base, rain curtains, lightning)", 16f),
            (SkyController.WeatherPreset.Thunderhead, "Weather: Thunderhead (towering cell with an anvil and rain shaft)", 12f),
            (SkyController.WeatherPreset.Cloudy,      "Weather: back to Cloudy", 7f),
        };
        foreach (var stop in stops)
        {
            Caption = stop.caption;
            yield return SetWeather(stop.preset, instant: false);
            if (stop.preset == SkyController.WeatherPreset.Storm)
            {
                // Wait for the 6 s blend so the storm (and its lightning setting) is fully in, then strike twice
                yield return new WaitForSeconds(7f);
                controller.TriggerLightning();
                yield return new WaitForSeconds(5f);
                controller.TriggerLightning();
                yield return new WaitForSeconds(stop.hold - 12f);
            }
            else
            {
                yield return new WaitForSeconds(stop.hold);
            }
        }

        // 5. Same density field, two lighting models
        Caption = "Physically based clouds";
        controller.timeOfDay = 15.5f;
        yield return SetWeather(SkyController.WeatherPreset.Cloudy, instant: true);
        SetCamera(null, 0f);
        yield return new WaitForSeconds(4f);
        for (int i = 0; i < 2; i++)
        {
            controller.stylizedClouds = true;
            Caption = "Stylized (toon) clouds, same density field";
            yield return new WaitForSeconds(4f);
            controller.stylizedClouds = false;
            Caption = "Physically based clouds";
            yield return new WaitForSeconds(4f);
        }

        // 6. Optimizations: switch each one off and watch the GPU frame time climb
        controller.timeOfDay = 13f;
        controller.freezeClouds = true;
        SetPanel(true);
        Caption = "All optimizations on";
        yield return new WaitForSeconds(4f);
        if (skyMaterial != null)
        {
            string[] labels = { "Low-res clouds off", "Baked weather map off", "Atmosphere LUTs off", "Baked noise off" };
            for (int i = 0; i < OptimizationKeywords.Length; i++)
            {
                SetKeyword(OptimizationKeywords[i], false);
                Caption = $"Optimization: {labels[i]}";
                yield return new WaitForSeconds(4f);
            }
            foreach (var keyword in OptimizationKeywords)
                SetKeyword(keyword, true);
            Caption = "All optimizations back on";
            yield return new WaitForSeconds(4f);
        }

        Caption = "Demo over: stop recording";
        yield return new WaitForSeconds(2f);
        Restore();
    }

    // The editor compiles a shader variant in the background the first time it is drawn and skips the pass
    // meanwhile (the sky would blank on camera for many seconds in the optimization segment). Draw every
    // combination the demo uses once before it starts and wait until the compiler is idle. Trim this from the video.
    IEnumerator WarmUpShaderVariants()
    {
        if (skyMaterial == null)
            yield break;
        Caption = "Preparing shader variants (trim this part)";
        for (int off = 0; off <= OptimizationKeywords.Length; off++)
        {
            // Same order as segment 5: the first 'off' optimizations switched off
            for (int i = 0; i < OptimizationKeywords.Length; i++)
                SetKeyword(OptimizationKeywords[i], i >= off);
            yield return null;
            yield return null;
#if UNITY_EDITOR
            float start = Time.realtimeSinceStartup;
            while (UnityEditor.ShaderUtil.anythingCompiling && Time.realtimeSinceStartup - start < 180f)
                yield return null;
#endif
        }
        foreach (var keyword in OptimizationKeywords)
            SetKeyword(keyword, true);
        yield return null;
    }

    // Presets only re-apply when the selection changes, so go through Custom first
    IEnumerator SetWeather(SkyController.WeatherPreset preset, bool instant)
    {
        float seconds = controller.presetTransitionSeconds;
        if (instant)
            controller.presetTransitionSeconds = 0f;
        controller.weatherPreset = SkyController.WeatherPreset.Custom;
        yield return null;
        controller.weatherPreset = preset;
        yield return null;
        controller.presetTransitionSeconds = seconds;
    }

    // mode == null holds the camera still
    void SetCamera(CameraFlythrough.Mode? mode, float turnSpeed)
    {
        flythrough.enabled = mode.HasValue;
        if (!mode.HasValue)
            return;
        flythrough.mode = mode.Value;
        flythrough.turnSpeed = turnSpeed;
    }

    void SetPanel(bool visible)
    {
        if (hud == null)
            return;
        hud.hideAll = !visible;
        hud.showPanel = visible;
    }

    void SetKeyword((string keyword, string property) toggle, bool on)
    {
        if (on)
            skyMaterial.EnableKeyword(toggle.keyword);
        else
            skyMaterial.DisableKeyword(toggle.keyword);
        skyMaterial.SetFloat(toggle.property, on ? 1f : 0f);
    }

    Snapshot Save()
    {
        var s = new Snapshot
        {
            time = controller.timeOfDay, animate = controller.animateTime, freeze = controller.freezeClouds,
            stylized = controller.stylizedClouds, debugWeather = controller.debugWeatherMap, debugLuts = controller.debugLuts,
            transitionSeconds = controller.presetTransitionSeconds, preset = controller.weatherPreset,
            coverage = controller.coverage, density = controller.cloudDensity, typeBias = controller.cloudTypeBias,
            wind = controller.windSpeed, curl = controller.curlStrength, haze = controller.hazeDistance,
            brightness = controller.cloudBrightness, weatherScale = controller.weatherScale,
            panel = hud == null || hud.showPanel,
            flythroughEnabled = flythrough.enabled, mode = flythrough.mode, turnSpeed = flythrough.turnSpeed,
            cameraPosition = mainCamera.transform.position, cameraRotation = mainCamera.transform.rotation,
        };
        s.speedBackup = controller.hoursPerSecond;
        if (skyMaterial != null)
        {
            s.keywords = new bool[OptimizationKeywords.Length];
            for (int i = 0; i < OptimizationKeywords.Length; i++)
                s.keywords[i] = skyMaterial.IsKeywordEnabled(OptimizationKeywords[i].keyword);
        }
        return s;
    }

    void Restore()
    {
        IsPlaying = false;
        Caption = "";

        if (controller == null)
            return;

        if (skyMaterial != null && saved.keywords != null)
        {
            for (int i = 0; i < OptimizationKeywords.Length; i++)
                SetKeyword(OptimizationKeywords[i], saved.keywords[i]);
        }

        // Custom first and no blend in flight, so the restored slider values are not overridden
        controller.weatherPreset = SkyController.WeatherPreset.Custom;
        controller.CancelWeatherTransition();
        controller.presetTransitionSeconds = saved.transitionSeconds;
        controller.coverage = saved.coverage; controller.cloudDensity = saved.density; controller.cloudTypeBias = saved.typeBias;
        controller.windSpeed = saved.wind; controller.curlStrength = saved.curl; controller.hazeDistance = saved.haze;
        controller.cloudBrightness = saved.brightness; controller.weatherScale = saved.weatherScale;
        controller.timeOfDay = saved.time;
        controller.hoursPerSecond = saved.speedBackup;
        controller.animateTime = saved.animate;
        controller.freezeClouds = saved.freeze;
        controller.stylizedClouds = saved.stylized;
        controller.debugWeatherMap = saved.debugWeather;
        controller.debugLuts = saved.debugLuts;
        if (isActiveAndEnabled)
            StartCoroutine(RestorePresetNextFrame(saved.preset));

        if (flythrough != null)
        {
            flythrough.mode = saved.mode;
            flythrough.turnSpeed = saved.turnSpeed;
            flythrough.enabled = saved.flythroughEnabled;
        }
        if (mainCamera != null)
            mainCamera.transform.SetPositionAndRotation(saved.cameraPosition, saved.cameraRotation);
        if (hud != null)
        {
            hud.hideAll = false;
            hud.showPanel = saved.panel;
        }
    }

    // Set the original preset back as the selection without blending the sliders towards it
    IEnumerator RestorePresetNextFrame(SkyController.WeatherPreset preset)
    {
        yield return null;
        if (preset == SkyController.WeatherPreset.Custom || controller == null)
            yield break;
        float seconds = controller.presetTransitionSeconds;
        controller.presetTransitionSeconds = 0f;    // applies at once, then the saved values are put back
        var values = (controller.coverage, controller.cloudDensity, controller.cloudTypeBias, controller.windSpeed,
                      controller.curlStrength, controller.hazeDistance, controller.cloudBrightness);
        controller.weatherPreset = preset;
        yield return null;
        (controller.coverage, controller.cloudDensity, controller.cloudTypeBias, controller.windSpeed,
         controller.curlStrength, controller.hazeDistance, controller.cloudBrightness) = values;
        controller.presetTransitionSeconds = seconds;
    }

    void OnGUI()
    {
        if (!IsPlaying || !showCaptions || Caption.Length == 0)
            return;
        captionStyle ??= new GUIStyle(GUI.skin.label)
        {
            fontSize = Mathf.RoundToInt(Screen.height * 0.03f),
            fontStyle = FontStyle.Bold,
            normal = { textColor = Color.white },
        };
        // Right of the HUD panel when it is shown (it is 340 px wide at x = 10)
        float x = hud != null && !hud.hideAll && hud.showPanel ? 370f : Screen.width * 0.03f;
        var rect = new Rect(x,Screen.height * 0.88f, Screen.width * 0.7f, Screen.height * 0.08f);
        var shadow = new Rect(rect.x + 2f, rect.y + 2f, rect.width, rect.height);
        Color color = captionStyle.normal.textColor;
        captionStyle.normal.textColor = new Color(0f, 0f, 0f, 0.7f);
        GUI.Label(shadow, Caption, captionStyle);
        captionStyle.normal.textColor = color;
        GUI.Label(rect, Caption, captionStyle);
    }
}
