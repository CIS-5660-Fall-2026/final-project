using UnityEngine;

/// <summary>
/// Slow cinematic camera for the demo and the final video (Play mode only). Pan turns in place to show the whole
/// sky, Orbit circles around the center while looking outwards at the mountains. Height follows the terrain, and
/// the pitch drifts gently so the shot does not feel locked. Pair it with SkyController > Animate Time for a
/// day-night time-lapse.
/// </summary>
public class CameraFlythrough : MonoBehaviour
{
    public enum Mode { Pan, Orbit }

    public Mode mode = Mode.Pan;
    [Tooltip("Degrees per second around the vertical axis")]
    public float turnSpeed = 4f;
    [Tooltip("Height above the terrain, in meters")]
    public float heightAboveGround = 40f;
    [Tooltip("Orbit radius around the world origin, in meters")]
    public float orbitRadius = 300f;
    [Tooltip("Average pitch, negative looks up. Around -18 keeps the horizon in the lower third and the sky in frame.")]
    public float pitch = -18f;
    [Tooltip("How far the pitch drifts up and down, in degrees")]
    public float pitchSway = 4f;
    public float pitchSwayPeriod = 40f;

    float yaw;

    void OnEnable()
    {
        yaw = transform.eulerAngles.y;
    }

    void LateUpdate()
    {
        yaw += turnSpeed * Time.deltaTime;
        float currentPitch = pitch + Mathf.Sin(Time.time * 2f * Mathf.PI / Mathf.Max(pitchSwayPeriod, 1f)) * pitchSway;
        Quaternion rotation = Quaternion.Euler(currentPitch, yaw, 0f);

        Vector3 position = mode == Mode.Orbit
            ? Quaternion.Euler(0f, yaw, 0f) * Vector3.back * orbitRadius
            : new Vector3(transform.position.x, 0f, transform.position.z);
        position.y = GroundHeight(position) + heightAboveGround;

        transform.SetPositionAndRotation(position, rotation);
    }

    static float GroundHeight(Vector3 position)
    {
        Terrain terrain = Terrain.activeTerrain;
        return terrain != null ? terrain.SampleHeight(position) + terrain.transform.position.y : 0f;
    }
}
