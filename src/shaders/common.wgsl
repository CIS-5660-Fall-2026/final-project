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
struct ClusterBounds {
    minValues: vec3f,
    maxValues: vec3f
}

struct Cluster {
    numLights: u32,
    lightIndices: array<u32, ${maxLightsPerCluster}>
}

struct ClusterSet {
    gridDims: vec3u,
    clusters: array<Cluster>
}

struct CameraUniforms {
    // TODO-1.3: add an entry for the view proj mat (of type mat4x4f)
    viewProjMat: mat4x4f,
    viewMat: mat4x4f,
    invViewMat: mat4x4f,
    invProjMat: mat4x4f,
    screenResolution: vec2f,
    zNear: f32,
    zFar: f32,
    prevViewProjMat: mat4x4f
}

struct VolumeUniforms {
    volumeNearZ: f32,
    volumeFarZ: f32,
    distributionExponent: f32,
    scattering: f32,
    ambientLightColor: vec3f,
    absorption: f32,
    noiseFreq: f32,
    octaveCount: u32,
    densityScale: f32,
    phaseG: f32,
    sampleJitter: f32,
    time: f32,
    densityLow: f32,
    densityHigh: f32,
    sunDirection: vec3f,
    sunIntensity: f32,
    sunColor: vec3f,
    exposure: f32,
    fogSunScale: f32, 
    pointLightIntensity: f32,
    sunShadowStrength: f32
}

const clusterZScale: f32 = f32(${gridDimZ}) / log2(f32(${farPlane}) / f32(${nearPlane}));
const clusterZBias: f32 = -f32(${gridDimZ}) * log2(f32(${nearPlane})) / log2(f32(${farPlane}) / f32(${nearPlane}));

// CHECKITOUT: this special attenuation function ensures lights don't affect geometry outside the maximum light radius
fn rangeAttenuation(distance: f32) -> f32 {
    return clamp(1.f - pow(distance / ${lightRadius}, 4.f), 0.f, 1.f) / (distance * distance + 0.001);
}

fn calculateLightContrib(light: Light, posWorld: vec3f, nor: vec3f) -> vec3f {
    let vecToLight = light.pos - posWorld;
    let distToLight = length(vecToLight);

    let lambert = max(dot(nor, normalize(vecToLight)), 0.f);
    return light.color * lambert * rangeAttenuation(distToLight);
}

// Find the view-space point along the given vector that intersects
// a Z-aligned plane at a given input z coordinate
fn intersectZPlane(v: vec3f, z: f32) -> vec3f {
    return v * (z / v.z);
}

fn convertClipToView(pClip: vec4f, invProjMat: mat4x4f) -> vec4f {
    let pView: vec4f = invProjMat * pClip;
    return (pView / pView.w);
}

fn convertScreenToView(pScreen: vec4f, screenResolution: vec2f, invProjMat: mat4x4f) -> vec4f {
    let pUV: vec2f = pScreen.xy / screenResolution;
    return convertClipToView(
        vec4f((vec2f(pUV.x, 1.0 - pUV.y) * 2.0) - 1.0,
            pScreen.z,
            pScreen.w),
        invProjMat);
}

// Compute a view-space depth value from a given froxel z-slice (a continuous slice value, not an index)
fn getViewZFromFroxelZSlice(froxelZSlice: f32, numSlices: f32, volumeNearZ: f32, volumeFarZ: f32, distributionExponent: f32) -> f32 {
    let t = froxelZSlice / numSlices;

    let warpedT = pow(t, distributionExponent);

    return volumeNearZ * pow(volumeFarZ / volumeNearZ, warpedT);
}

// Compute a froxel z-slice value that corresponds to a given view-space depth.
// This is just the inversion of the froxelSlice -> viewZ mapping 
fn getContinuousFroxelZSlice(numSlices: f32, viewZ: f32, volumeNearZ: f32, volumeFarZ: f32, distributionExponent: f32) -> f32 {
    let clampedViewZ = max(viewZ, volumeNearZ);

    let logFarNear = log(volumeFarZ / volumeNearZ);
    let t = log(clampedViewZ / volumeNearZ) / logFarNear;

    let unwarpedT = pow(t, 1.0 / distributionExponent);

    return unwarpedT * numSlices;
}

// Compute a world space position from a given froxel z-slice (a continuous slice value where integers 
// correspond to froxel boundaries) and a uv value. This is effectively answering: "If I shot a ray 
// from the camera through a given UV position and then travelled along the froxel z-column to the 
// provided slice, what world position would I land at?"
fn getFroxelWorldPosition(
    uv: vec2f,
    slice: f32,
    numSlices: f32,
    volumeNearZ: f32,
    volumeFarZ: f32,
    distributionExponent: f32,
    invProjMat: mat4x4f,
    invViewMat: mat4x4f) -> vec3f {

    let ndc: vec2f = vec2f(
        (uv.x * 2.0) - 1.0,
        1.0 - (uv.y * 2.0));

    // By setting z = 1 we are placing this clip-space position
    // at the far plane. Note that z could be any valid clip-space
    // coordinate (anything in [0, 1])--we just care about obtaining
    // a view-space ray direction that points straight through the 
    // screen at the provided uv
    let clipFarPos: vec4f = vec4f(ndc, 1.0, 1.0);
    let viewFarPos: vec4f = invProjMat * clipFarPos;
    let viewDir: vec3f = normalize(viewFarPos.xyz / viewFarPos.w);

    let viewZ: f32 = getViewZFromFroxelZSlice(
        slice,
        numSlices,
        volumeNearZ,
        volumeFarZ,
        distributionExponent);

    // Find the view-space intersection point between the ray with
    // viewDir and the XY plane at -viewZ
    let viewPos: vec3f = viewDir * (-viewZ / viewDir.z);

    let worldPos: vec4f = invViewMat * vec4f(viewPos, 1.0);
    return worldPos.xyz;
}

fn getClusterIndex(zViewDistance: f32, uv: vec2f) -> u32 {
    let screenGridDims: vec3u = vec3u(u32(${gridDimX}), u32(${gridDimY}), u32(${gridDimZ}));

    let tileIdx: vec2u = vec2u(uv * vec2f(screenGridDims.xy));
    let zSliceIdx: u32 = u32(max(log2(zViewDistance) * clusterZScale + clusterZBias, 0.0));

    let clusterIdx: vec3u = min(vec3u(tileIdx, zSliceIdx), screenGridDims - vec3u(1u));

    return clusterIdx.x
        + clusterIdx.y * screenGridDims.x
        + clusterIdx.z * screenGridDims.x * screenGridDims.y;
}

fn random3(p: vec3f) -> vec3f {
    return fract(
        sin(vec3f(
            dot(p, vec3f(127.1, 311.7, 233.9)),
            dot(p, vec3f(269.5, 183.3, 379.7)),
            dot(p, vec3f(519.7, 47.1, 173.5))))
        * 43758.5453);
}

fn quinticPoly1(t: f32) -> f32 {
    let t3 = t * t * t;
    let t4 = t3 * t;
    let t5 = t4 * t;

    return 1.0 - 6.0 * t5 + 15.0 * t4 - 10.0 * t3;
}

fn quinticPoly3(t: vec3f) -> vec3f {
    return vec3f(quinticPoly1(t.x), quinticPoly1(t.y), quinticPoly1(t.z));
}

fn computeSurflet(P: vec3f, gridPoint: vec3f) -> f32 {
    // Compute falloff function by converting linear distance to a polynomial
    let dist = abs(P - gridPoint);
    let t = quinticPoly3(dist);

    // Get the random vector for the grid point
    let gradient = 2.0 * random3(gridPoint) - vec3f(1.0);

    // Get the vector from the grid point to P
    let diff = P - gridPoint;

    // Get the value of our height field by dotting grid->P with our gradient
    let height = dot(diff, gradient);

    // Scale our height field (i.e. reduce it) by our polynomial falloff function
    return height * t.x * t.y * t.z;
}

fn perlinNoise(pos: vec3f) -> f32 {
    var surfletSum = 0.0;

    // Iterate over the eight integer corners surrounding pos
    for (var dx = 0; dx <= 1; dx++) {
        for (var dy = 0; dy <= 1; dy++) {
            for (var dz = 0; dz <= 1; dz++) {
                surfletSum += computeSurflet(pos, floor(pos) + vec3f(f32(dx), f32(dy), f32(dz)));
            }
        }
    }

    return surfletSum;
}

fn fractalPerlinNoise(p: vec3f, octaves: u32, time: f32, baseFreq: f32) -> f32 {
    var total = 0.0;
    let persistence = 0.5;
    var freq = baseFreq;
    var amp = 1.0;
    var ampSqrSum = 0.0;

    let scaledTime = time * 0.25;
    let offset = vec3f(-scaledTime, scaledTime, -scaledTime);

    for (var i = 1u; i <= octaves; i++) {
        let noiseStep = abs(perlinNoise(p * freq + offset));
        total += noiseStep * amp;
        freq *= 2.0;
        ampSqrSum += amp * amp;
        amp *= persistence;
    }

    return total / sqrt(ampSqrSum);
}

// Compute fog density at a given world position
fn computeFogDensity(worldPos: vec3f, volume: VolumeUniforms) -> f32 {
    let noise: f32 = fractalPerlinNoise(worldPos, volume.octaveCount, volume.time, volume.noiseFreq);
    return volume.densityScale * smoothstep(volume.densityLow, volume.densityHigh, noise);
}