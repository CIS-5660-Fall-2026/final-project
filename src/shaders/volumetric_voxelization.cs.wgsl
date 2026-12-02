@group(${bindGroup_volumetric}) @binding(0) var<uniform> camera: CameraUniforms;
@group(${bindGroup_volumetric}) @binding(1) var<uniform> volume: VolumeUniforms;
@group(${bindGroup_volumetric}) @binding(2) var scatteringExtinctionBuffer: texture_storage_3d<rgba16float, write>;

@compute
@workgroup_size(${froxelWorkgroupSizeX}, ${froxelWorkgroupSizeY}, ${froxelWorkgroupSizeZ})
fn populateParticipatingMediaProperties(@builtin(global_invocation_id) id: vec3u) {
    if (any(id >= textureDimensions(scatteringExtinctionBuffer))) {
        return;
    }

    let froxelGridDims: vec3f = vec3f(f32(${froxelGridDimX}), f32(${froxelGridDimY}), f32(${froxelGridDimZ}));

    // We add 0.5 to our uv computations because we want to obtain the world position 
    // of the center of the froxel
    let froxelWorldPos: vec3f = getFroxelWorldPosition(
        (vec2f(id.xy) + 0.5) / froxelGridDims.xy,
        f32(id.z) + volume.sampleJitter,
        froxelGridDims.z,
        volume.volumeNearZ,
        volume.volumeFarZ,
        volume.distributionExponent,
        camera.invProjMat,
        camera.invViewMat);

    let density: f32 = computeFogDensity(froxelWorldPos, volume);
    let scatteringExtinction: vec4f = density * vec4f(vec3f(volume.scattering), volume.scattering + volume.absorption);

    textureStore(scatteringExtinctionBuffer,
        id,
        scatteringExtinction);
}