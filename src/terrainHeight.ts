/**
 * CPU port of terrainHeight() in src/shaders/terrain.wgsl, for placing the
 * camera. The hash amplifies rounding differences, so it rounds to float32
 * after every operation, like the shader.
 */

const TERRAIN_OCTAVES = 7;
const TERRAIN_BASE_FREQUENCY = 0.01;
const TERRAIN_AMPLITUDE_SUM = 1.984375;
const TERRAIN_CONTRAST = 1.67;
const TERRAIN_HEIGHT_SCALE = 55;
const TERRAIN_PEAK_KNEE = 0.85;
const TERRAIN_HEIGHT_OFFSET = -4;
const OCTAVE_LACUNARITY = 2.1;
const OCTAVE_SHIFT = 3.1;
// Rotation applied between octaves, mat2x2f(0.8, -0.6, 0.6, 0.8) (column-major).
const ROTATION_COS = 0.8;
const ROTATION_SIN = 0.6;

export function terrainHeight(x: number, z: number): number {
  let qx = f32(f32(x) * f32(TERRAIN_BASE_FREQUENCY));
  let qz = f32(f32(z) * f32(TERRAIN_BASE_FREQUENCY));
  let height = 0;
  let amplitude = 1;
  for (let i = 0; i < TERRAIN_OCTAVES; i++) {
    height += amplitude * valueNoise2(qx, qz);
    amplitude *= 0.5;
    const rx = f32(f32(f32(ROTATION_COS) * qx) + f32(f32(ROTATION_SIN) * qz));
    const rz = f32(f32(f32(-ROTATION_SIN) * qx) + f32(f32(ROTATION_COS) * qz));
    qx = f32(f32(rx * f32(OCTAVE_LACUNARITY)) + f32(OCTAVE_SHIFT));
    qz = f32(f32(rz * f32(OCTAVE_LACUNARITY)) + f32(OCTAVE_SHIFT));
  }
  const normalized = softCeiling(
    Math.max(
      0,
      (height / TERRAIN_AMPLITUDE_SUM - 0.5) * TERRAIN_CONTRAST + 0.5,
    ),
  );
  const shaped = normalized * normalized * Math.sqrt(normalized);
  return shaped * TERRAIN_HEIGHT_SCALE + TERRAIN_HEIGHT_OFFSET;
}

/** Same as softCeiling() in terrain.wgsl: rounds peaks instead of clipping them. */
function softCeiling(x: number): number {
  if (x <= TERRAIN_PEAK_KNEE) return x;
  const range = 1 - TERRAIN_PEAK_KNEE;
  return TERRAIN_PEAK_KNEE + range * Math.tanh((x - TERRAIN_PEAK_KNEE) / range);
}

function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const wx = smoothstep01(fract(x));
  const wy = smoothstep01(fract(y));
  const bottom = mix(hash12(ix, iy), hash12(ix + 1, iy), wx);
  const top = mix(hash12(ix, iy + 1), hash12(ix + 1, iy + 1), wx);
  return mix(bottom, top, wy);
}

const f32 = Math.fround;
const HASH_SCALE = f32(0.1031);
const HASH_SHIFT = f32(33.33);

function hash12(x: number, y: number): number {
  const qx = fract(f32(x * HASH_SCALE));
  const qy = fract(f32(y * HASH_SCALE));
  const qz = qx;
  // q += dot(q, q.yzx + 33.33)
  const d = f32(
    f32(f32(qx * f32(qy + HASH_SHIFT)) + f32(qy * f32(qz + HASH_SHIFT))) +
      f32(qz * f32(qx + HASH_SHIFT)),
  );
  return fract(f32(f32(f32(qx + d) + f32(qy + d)) * f32(qz + d)));
}

function smoothstep01(t: number): number {
  return f32(f32(t * t) * f32(3 - f32(2 * t)));
}

function mix(a: number, b: number, t: number): number {
  return f32(a + f32(f32(b - a) * t));
}

function fract(v: number): number {
  return f32(v - Math.floor(v));
}
