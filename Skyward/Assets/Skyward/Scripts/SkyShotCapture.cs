using System.Collections;
using System.IO;
using UnityEngine;

/// <summary>
/// Captures the README / presentation screenshots automatically (Play mode). For each shot it sets the time of day,
/// weather preset, camera direction and toggles, waits for auto exposure to settle, and saves a PNG to the repo's
/// img/ folder. Clouds are frozen and the camera is held still, so comparison shots show exactly the same clouds.
/// Everything is restored afterwards. Started from the "Capture final shots" button in SkyProfilerHUD.
/// Set the Game view to 1920x1080 first: the PNGs use the Game view resolution.
/// </summary>
public class SkyShotCapture : MonoBehaviour
{
    [Tooltip("Seconds to wait after changing settings, so auto exposure (and the low-res clouds) settle")]
    public float settleSeconds = 3.5f;

    public bool IsCapturing { get; private set; }
    public string Status { get; private set; } = "";

    SkyController controller;
    SkyProfilerHUD hud;

    public void CaptureAll()
    {
        if (!IsCapturing && Application.isPlaying)
            StartCoroutine(CaptureRoutine());
    }

    IEnumerator CaptureRoutine()
    {
        controller = FindFirstObjectByType<SkyController>();
        hud = FindFirstObjectByType<SkyProfilerHUD>();
        Camera camera = Camera.main;
        if (controller == null || camera == null)
        {
            Debug.LogError("SkyShotCapture: needs a SkyController and a Main Camera");
            yield break;
        }
        IsCapturing = true;

        // repo/Skyward/Assets -> repo/img
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "img"));
        Directory.CreateDirectory(folder);
        if (Screen.width != 1920 || Screen.height != 1080)
            Debug.LogWarning($"SkyShotCapture: Game view is {Screen.width}x{Screen.height}, 1920x1080 is recommended");

        // Save everything this routine touches
        var flythrough = camera.GetComponent<CameraFlythrough>();
        bool flythroughEnabled = flythrough != null && flythrough.enabled;
        Vector3 cameraPosition = camera.transform.position;
        Quaternion cameraRotation = camera.transform.rotation;
        float time = controller.timeOfDay;
        bool animate = controller.animateTime;
        bool freeze = controller.freezeClouds;
        bool stylized = controller.stylizedClouds;
        bool debugWeather = controller.debugWeatherMap;
        bool debugLuts = controller.debugLuts;
        float transitionSeconds = controller.presetTransitionSeconds;
        SkyController.WeatherPreset preset = controller.weatherPreset;
        float coverage = controller.coverage, density = controller.cloudDensity, typeBias = controller.cloudTypeBias;
        float wind = controller.windSpeed, curl = controller.curlStrength, haze = controller.hazeDistance;
        float brightness = controller.cloudBrightness;
        bool panel = hud == null || hud.showPanel;

        if (flythrough != null)
            flythrough.enabled = false;
        controller.debugWeatherMap = false;
        controller.debugLuts = false;
        controller.animateTime = false;
        controller.freezeClouds = true;
        controller.presetTransitionSeconds = 0f;     // presets apply instantly
        float pitch = flythrough != null ? flythrough.pitch : -18f;
        float baseYaw = cameraRotation.eulerAngles.y;

        // ---- Beauty shots (panel hidden) ----
        SetPanel(false);
        Aim(camera, pitch, baseYaw);
        yield return Shot(folder, "final_day", 10f, SkyController.WeatherPreset.Cloudy);

        // Sunset: face the sun, a few times around 18:00 to pick from
        foreach (float hour in new[] { 17.9f, 18.1f, 18.3f })
        {
            Aim(camera, pitch, SunYaw(hour));
            yield return Shot(folder, $"final_sunset_{hour:00.0}".Replace('.', '_'), hour, SkyController.WeatherPreset.Cloudy);
        }

        Aim(camera, pitch, baseYaw);
        yield return Shot(folder, "final_night", 0.5f, SkyController.WeatherPreset.Clear, () => controller.coverage = 0.3f);

        // Weather presets, same time and camera
        yield return Shot(folder, "final_clear", 13f, SkyController.WeatherPreset.Clear);
        yield return Shot(folder, "final_cloudy", 13f, SkyController.WeatherPreset.Cloudy);
        yield return Shot(folder, "final_overcast", 13f, SkyController.WeatherPreset.Overcast);
        yield return Shot(folder, "final_storm", 13f, SkyController.WeatherPreset.Storm);
        yield return Shot(folder, "final_thunderhead", 13f, SkyController.WeatherPreset.Thunderhead);

        // Physically based vs stylized, same density field
        yield return Shot(folder, "final_pbr", 15.5f, SkyController.WeatherPreset.Cloudy, () => controller.stylizedClouds = false);
        yield return Shot(folder, "final_stylized", 15.5f, SkyController.WeatherPreset.Cloudy, () => controller.stylizedClouds = true);
        controller.stylizedClouds = false;

        // Cloud type bias: flat stratus vs tall cumulonimbus
        yield return Shot(folder, "final_type_low", 13f, SkyController.WeatherPreset.Cloudy, () => controller.cloudTypeBias = -1f);
        yield return Shot(folder, "final_type_high", 13f, SkyController.WeatherPreset.Cloudy, () => controller.cloudTypeBias = 1f);

        // ---- Tool shots (panel visible, composite pass measured) ----
        if (hud != null)
        {
            yield return Apply(13f, SkyController.WeatherPreset.Cloudy, null);
            SetPanel(true);
            Status = "measuring composite pass";
            hud.MeasureCompositePass();
            yield return null;
            while (hud.IsMeasuring)
                yield return null;
            yield return new WaitForSecondsRealtime(1.5f);   // let the averaged timings refresh
            yield return Capture(folder, "final_perf");

            controller.debugWeatherMap = true;
            controller.debugLuts = true;
            yield return new WaitForSecondsRealtime(0.5f);
            yield return Capture(folder, "final_debug");
        }

        // Restore
        controller.debugWeatherMap = debugWeather;
        controller.debugLuts = debugLuts;
        controller.stylizedClouds = stylized;
        controller.weatherPreset = SkyController.WeatherPreset.Custom;
        yield return null;
        controller.weatherPreset = preset;
        controller.coverage = coverage; controller.cloudDensity = density; controller.cloudTypeBias = typeBias;
        controller.windSpeed = wind; controller.curlStrength = curl; controller.hazeDistance = haze;
        controller.cloudBrightness = brightness;
        controller.presetTransitionSeconds = transitionSeconds;
        controller.timeOfDay = time;
        controller.animateTime = animate;
        controller.freezeClouds = freeze;
        camera.transform.SetPositionAndRotation(cameraPosition, cameraRotation);
        if (flythrough != null)
            flythrough.enabled = flythroughEnabled;
        if (hud != null)
        {
            hud.hideAll = false;
            hud.showPanel = panel;
        }

        Status = $"done, saved to {folder}";
        Debug.Log($"SkyShotCapture: {Status}");
        IsCapturing = false;
    }

    IEnumerator Shot(string folder, string name, float hour, SkyController.WeatherPreset preset, System.Action extra = null)
    {
        yield return Apply(hour, preset, extra);
        yield return Capture(folder, name);
    }

    // Re-applies the preset (via Custom, so picking the same preset again still resets the sliders),
    // then any per-shot overrides, then waits for exposure to settle
    IEnumerator Apply(float hour, SkyController.WeatherPreset preset, System.Action extra)
    {
        controller.timeOfDay = hour;
        controller.weatherPreset = SkyController.WeatherPreset.Custom;
        yield return null;
        controller.weatherPreset = preset;
        yield return null;
        extra?.Invoke();
        yield return new WaitForSecondsRealtime(settleSeconds);
    }

    IEnumerator Capture(string folder, string name)
    {
        Status = name;
        yield return new WaitForEndOfFrame();
        string path = Path.Combine(folder, name + ".png");
        ScreenCapture.CaptureScreenshot(path);
        Debug.Log($"SkyShotCapture: {path}");
        yield return null;
        yield return null;    // the file is written at the end of the frame
    }

    // Hidden: no panel and no "Show panel" button. Visible: the full panel.
    void SetPanel(bool visible)
    {
        if (hud == null)
            return;
        hud.hideAll = !visible;
        hud.showPanel = visible;
    }

    static void Aim(Camera camera, float pitch, float yaw)
    {
        camera.transform.rotation = Quaternion.Euler(pitch, yaw, 0f);
    }

    // Yaw that faces the sun at the given hour (same sun path as SkyController)
    float SunYaw(float hour)
    {
        float elevation = (hour - 6f) / 24f * 360f;
        Vector3 sunDir = -(Quaternion.Euler(elevation, controller.sunAzimuth, 0f) * Vector3.forward);
        return Mathf.Atan2(sunDir.x, sunDir.z) * Mathf.Rad2Deg;
    }
}
