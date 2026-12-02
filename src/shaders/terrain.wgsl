const TERRAIN_OCTAVES: i32 = 7;
const TERRAIN_BASE_FREQUENCY: f32 = 0.01;
// 1 + 1/2 + ... + 1/64: divides the FBM sum into [0, 1].
const TERRAIN_AMPLITUDE_SUM: f32 = 1.984375;
// 0.5^TERRAIN_OCTAVES: the amplitude an eighth octave would have.
const TERRAIN_AMPLITUDE_AFTER_LAST: f32 = 0.0078125;
// The normalized FBM rarely leaves [0.2, 0.8]; this stretches it to fill [0, 1].
// 归一化后的 FBM 很少超出 [0.2, 0.8]，这里把它拉伸到 [0, 1]。
const TERRAIN_CONTRAST: f32 = 1.67;
const TERRAIN_HEIGHT_SCALE: f32 = 55.0;
const TERRAIN_PEAK_KNEE: f32 = 0.85;
const TERRAIN_HEIGHT_OFFSET: f32 = -4.0;

// Heights where snow starts and fully covers flat ground.
const SNOW_LINE_START: f32 = 24.0;
const SNOW_LINE_FULL: f32 = 30.0;

// Grass grows on gentle slopes in the valleys and low foothills only. Higher up
// the mountains are snow and rock, even where they are flat: without this
// limit, every flatter spot on a mountain turned into a green patch on the snow.
// 草只长在山谷和低矮山脚的缓坡上。更高处的山体是雪和岩石，即使是平缓的地方也一样；
// 没有这个高度限制时，山上每一块较平的地方都会变成雪里的一块绿斑。
const GRASS_MIN_NORMAL_Y: f32 = 0.6;
const GRASS_FULL_NORMAL_Y: f32 = 0.75;
const GRASS_LINE_FULL: f32 = 8.0;
const GRASS_LINE_END: f32 = 13.0;

// 1 where the ground is grass, 0 where it is mountain; shared by the ground
// color and the grass blades so the two always agree.
// 地面是草的地方为 1，是山体的地方为 0；地面颜色和草叶共用，保证两者一致。
fn grassCover(height: f32, normalY: f32) -> f32 {
  return smoothstep(GRASS_MIN_NORMAL_Y, GRASS_FULL_NORMAL_Y, normalY) *
      (1.0 - smoothstep(GRASS_LINE_FULL, GRASS_LINE_END, height));
}

// Running state of the terrain FBM, so a caller can evaluate a few octaves,
// decide whether it needs the rest, and continue without starting over.
// 地形 FBM 的中间状态：调用者可以先算几层，判断是否需要剩下的层，再接着算。
struct TerrainFbm {
  q: vec2f,
  sum: f32,
  amplitude: f32,
};

fn terrainFbmStart(p: vec2f) -> TerrainFbm {
  return TerrainFbm(p * TERRAIN_BASE_FREQUENCY, 0.0, 1.0);
}

fn terrainFbmAdd(state: TerrainFbm, octaves: i32) -> TerrainFbm {
  // Rotating each octave hides the axis-aligned grid of value noise.
  // 每层旋转一次，避免值噪声的网格走向过于明显。
  let rotation = mat2x2f(0.8, -0.6, 0.6, 0.8);
  var next = state;
  for (var i = 0; i < octaves; i++) {
    next.sum += next.amplitude * valueNoise2(next.q);
    next.amplitude *= 0.5;
    next.q = rotation * next.q * 2.1 + 3.1;
  }
  return next;
}

// The most the octaves not yet added can contribute: value noise is in [0, 1],
// so each adds at most its amplitude (a geometric series).
// 尚未累加的各层最多还能贡献多少：值噪声在 [0, 1]，每层最多加上它的振幅（等比数列）。
fn terrainFbmRemaining(state: TerrainFbm) -> f32 {
  return 2.0 * (state.amplitude - TERRAIN_AMPLITUDE_AFTER_LAST);
}

// Identity below TERRAIN_PEAK_KNEE, then eases toward 1 instead of clipping, so
// the rare highest peaks are rounded rather than cut into flat plateaus. It never
// exceeds 1, so the terrain stays below TERRAIN_HEIGHT_SCALE + TERRAIN_HEIGHT_OFFSET.
// 低于 TERRAIN_PEAK_KNEE 时不变，之后平滑逼近 1 而不是截断，
// 所以少数最高的山峰是圆顶而不是被削平的台地；结果不超过 1，地形最高点不变。
fn softCeiling(x: f32) -> f32 {
  if (x <= TERRAIN_PEAK_KNEE) {
    return x;
  }
  let range = 1.0 - TERRAIN_PEAK_KNEE;
  return TERRAIN_PEAK_KNEE + range * tanh((x - TERRAIN_PEAK_KNEE) / range);
}

// Monotonic in `sum`, which makes upper bounds on the sum upper bounds on height.
fn terrainShape(sum: f32) -> f32 {
  let normalized = softCeiling(
      max((sum / TERRAIN_AMPLITUDE_SUM - 0.5) * TERRAIN_CONTRAST + 0.5, 0.0));
  // normalized^2.5: flattens the lowlands into plains and sharpens the peaks.
  // 2.5 次方：低处被压平成平原，高处变成更陡的山峰。
  let shaped = normalized * normalized * sqrt(normalized);
  return shaped * TERRAIN_HEIGHT_SCALE + TERRAIN_HEIGHT_OFFSET;
}

fn terrainHeight(p: vec2f) -> f32 {
  return terrainShape(terrainFbmAdd(terrainFbmStart(p), TERRAIN_OCTAVES).sum);
}

fn terrainNormal(p: vec2f) -> vec3f {
  let e = 0.05;
  return normalize(vec3f(
      terrainHeight(p - vec2f(e, 0)) - terrainHeight(p + vec2f(e, 0)),
      2.0 * e,
      terrainHeight(p - vec2f(0, e)) - terrainHeight(p + vec2f(0, e))));
}
