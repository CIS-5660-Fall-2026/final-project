const TERRAIN_OCTAVES: i32 = 7;
const TERRAIN_BASE_FREQUENCY: f32 = 0.01;
// 1 + 1/2 + ... + 1/64: divides the FBM sum into [0, 1].
const TERRAIN_AMPLITUDE_SUM: f32 = 1.984375;
// The normalized FBM rarely leaves [0.2, 0.8]; this stretches it to fill [0, 1].
// 归一化后的 FBM 很少超出 [0.2, 0.8]，这里把它拉伸到 [0, 1]。
const TERRAIN_CONTRAST: f32 = 1.67;
const TERRAIN_HEIGHT_SCALE: f32 = 55.0;
const TERRAIN_HEIGHT_OFFSET: f32 = -4.0;

// Heights where snow starts and fully covers flat ground.
const SNOW_LINE_START: f32 = 24.0;
const SNOW_LINE_FULL: f32 = 30.0;

fn terrainHeight(p: vec2f) -> f32 {
  // Rotating each octave hides the axis-aligned grid of value noise.
  // 每层旋转一次，避免值噪声的网格走向过于明显。
  let rotation = mat2x2f(0.8, -0.6, 0.6, 0.8);
  var q = p * TERRAIN_BASE_FREQUENCY;
  var height = 0.0;
  var amplitude = 1.0;
  for (var i = 0; i < TERRAIN_OCTAVES; i++) {
    height += amplitude * valueNoise2(q);
    amplitude *= 0.5;
    q = rotation * q * 2.1 + 3.1;
  }
  let normalized = clamp((height / TERRAIN_AMPLITUDE_SUM - 0.5) * TERRAIN_CONTRAST + 0.5,
                         0.0, 1.0);
  // normalized^2.5: flattens the lowlands into plains and sharpens the peaks.
  // 2.5 次方：低处被压平成平原，高处变成更陡的山峰。
  let shaped = normalized * normalized * sqrt(normalized);
  return shaped * TERRAIN_HEIGHT_SCALE + TERRAIN_HEIGHT_OFFSET;
}

fn terrainNormal(p: vec2f) -> vec3f {
  let e = 0.05;
  return normalize(vec3f(
      terrainHeight(p - vec2f(e, 0)) - terrainHeight(p + vec2f(e, 0)),
      2.0 * e,
      terrainHeight(p - vec2f(0, e)) - terrainHeight(p + vec2f(0, e))));
}
