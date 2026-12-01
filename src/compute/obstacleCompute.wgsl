struct ObstacleParams {
  obstacleCount: u32,
  scale: f32,
  _pad0: u32,
  _pad1: u32,
};

struct Obstacle {
  pos: vec3<f32>,
  activated: u32,
  extents: vec3<f32>,
  pad2: f32,
}

struct ObstacleInstance {
  posScale: vec4<f32>, // xyz = position, w = scale
  color: vec4<f32>,    // rgba
};

struct DrawIndexedIndirect {
  indexCount: u32,
  instanceCount: atomic<u32>,
  firstIndex: u32,
  baseVertex: u32,
  firstInstance: u32,
};

@group(0) @binding(0) var<uniform> params: ObstacleParams;
@group(0) @binding(1) var<storage, read> obstacles: array<Obstacle>;
//@group(0) @binding(2) var<storage, read> obstacleActive: array<u32>;
@group(0) @binding(2) var<storage, read_write> visibleInstances: array<ObstacleInstance>;
@group(0) @binding(3) var<storage, read_write> indirect: DrawIndexedIndirect;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let idx = id.x;
  if (idx >= params.obstacleCount) {
    return;
  }

  if (obstacles[idx].activated == 0u) {
    return;
  }

  let outIdx = atomicAdd(&indirect.instanceCount, 1u);
  let pos = obstacles[idx].pos;

  visibleInstances[outIdx].posScale = vec4<f32>(pos, params.scale);
  visibleInstances[outIdx].color = vec4<f32>(0.6, 0.6, 0.6, 1.0);
}

