// CHECKITOUT: code that you add here will be prepended to all shaders

struct Light {
    pos: vec3f,
    color: vec3f
}

struct LightSet {
    numLights: u32,
    lights: array<Light>
}

// TODO-2: you may want to create a ClusterSet struct similar to LightSet
struct Cluster {
    numLights: u32,
    aabbMin: vec3f,
    aabbMax: vec3f,
    light_indices: array<u32, ${maxLightsPerCluster}>
}

struct ClusterSet {
    numClusters: vec3<u32>,
    clusters: array<Cluster>
}

struct CameraUniforms {
    // TODO-1.3: add an entry for the view proj mat (of type mat4x4f)
    viewProjMat: mat4x4f,
    invViewProjMat: mat4x4f,
    viewMat: mat4x4f,
    invViewMat: mat4x4f,
    invProjMat: mat4x4f
}

struct CloudParams {
    highlightColor: vec4f,
    shadowColor: vec4f,
    dotScale: f32,
    extinction: f32,
    densityLow: f32,
    densityHigh: f32,
}

struct MeshParams {
    highlightColor: vec4f,
    shadowColor: vec4f,
    lightDir: vec4f,
    dotScale: f32,
    pad0: f32,
    pad1: f32,
    pad2: f32,
}

struct PlaneParams {
    highlightColor: vec4f,
    shadowColor: vec4f,
}

struct Params {
    cloud: CloudParams,
    mesh: MeshParams,
    plane: PlaneParams,
}

// CHECKITOUT: this special attenuation function ensures lights don't affect geometry outside the maximum light radius
fn rangeAttenuation(distance: f32) -> f32 {
    return clamp(1.f - pow(distance / ${lightRadius}, 4.f), 0.f, 1.f) / (distance * distance);
}

fn calculateLightContrib(light: Light, posWorld: vec3f, nor: vec3f) -> vec3f {
    let vecToLight = light.pos - posWorld;
    let distToLight = length(vecToLight);

    let lambert = max(dot(nor, normalize(vecToLight)), 0.f);
    return light.color * lambert * rangeAttenuation(distToLight);
}
