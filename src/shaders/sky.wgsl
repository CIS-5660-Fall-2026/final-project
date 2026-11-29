// Day-night sky and lighting, driven only by the sun direction.
// 昼夜天空和光照，只由太阳方向决定。

const SKY_DAY_HORIZON: vec3f = vec3f(0.78, 0.88, 0.95);
const SKY_DAY_ZENITH: vec3f = vec3f(0.18, 0.45, 0.92);
const SKY_NIGHT_HORIZON: vec3f = vec3f(0.02, 0.08, 0.18);
const SKY_NIGHT_ZENITH: vec3f = vec3f(0.004, 0.015, 0.04);
const SKY_DAWN: vec3f = vec3f(1.0, 0.32, 0.08);
const SKY_DUSK_HORIZON: vec3f = vec3f(0.95, 0.5, 0.25);
const SKY_DUSK_ZENITH: vec3f = vec3f(0.12, 0.2, 0.42);
// Strength of the warm haze toward the sun inside fog.
const FOG_SUN_SCATTER: f32 = 0.35;
const SUN_LIGHT_NOON: vec3f = vec3f(1.0, 0.88, 0.7);
const SUN_LIGHT_LOW: vec3f = vec3f(1.0, 0.45, 0.18);
const MOON_LIGHT: vec3f = vec3f(0.12, 0.16, 0.26);
// Height fog: density FOG_GROUND_DENSITY at y = 0, falling off exponentially
// with altitude, so valleys and the horizon stay hazy but views from above are clear.
// 高度雾：y = 0 处密度为 FOG_GROUND_DENSITY，随高度指数衰减；
// 山谷和远处仍有雾气，从高处往下看则是清晰的。
const FOG_GROUND_DENSITY: f32 = 0.004;
const FOG_HEIGHT_FALLOFF: f32 = 0.08;
// Below this |direction.y| the closed form divides by ~0; use the horizontal limit.
const FOG_MIN_SLOPE: f32 = 1e-4;
const STAR_GRID: f32 = 90.0;
const STAR_DENSITY: f32 = 0.015;
// Star radii in grid cells (one cell is about 0.6 degrees): most stars are
// small, a few are large. The smallest still cover about a pixel at render scale 0.5.
const STAR_MIN_RADIUS: f32 = 0.1;
const STAR_MAX_RADIUS: f32 = 0.45;
const STAR_WARM: vec3f = vec3f(1.0, 0.85, 0.7);
const STAR_COOL: vec3f = vec3f(0.75, 0.85, 1.0);

// 1 in daylight, 0 at night, with a short twilight around sunrise and sunset.
fn daylight(sun: vec3f) -> f32 {
  return smoothstep(-0.12, 0.12, sun.y);
}

// Peaks when the sun is near the horizon: sunrise and sunset colors.
fn dawnStrength(sun: vec3f) -> f32 {
  return 1.0 - smoothstep(0.0, 0.3, abs(sun.y + 0.03));
}

// Stars on a grid over the sky: a few random cells hold one star at a random
// position, with a random size (skewed toward small), brightness and tint.
// 天空上的网格：少数随机格子里各有一颗星，位置、大小（大多很小）、亮度、色调都随机。
fn stars(direction: vec3f) -> vec3f {
  let scaled = direction * STAR_GRID;
  let cell = floor(scaled);
  let h = hash33(cell);
  if (h.x < 1.0 - STAR_DENSITY) {
    return vec3f(0.0);
  }
  let radius = mix(STAR_MIN_RADIUS, STAR_MAX_RADIUS, pow(h.y, 4.0));
  // Kept inside its cell so no star is cut off at a cell border.
  let center = cell + radius + (1.0 - 2.0 * radius) * hash33(cell + 17.0);
  let disc = 1.0 - smoothstep(0.0, radius, length(scaled - center));
  let tint = mix(STAR_COOL, STAR_WARM, h.z);
  return tint * disc * (0.5 + 1.5 * h.y);
}

// Sky gradient with the sunrise/sunset glow, without the sun disc or stars.
fn skyBackground(direction: vec3f, sun: vec3f) -> vec3f {
  let up = max(direction.y, 0.0);
  let toHorizon = pow(1.0 - up, 3.0);
  let day = mix(SKY_DAY_ZENITH, SKY_DAY_HORIZON, toHorizon);
  let night = mix(SKY_NIGHT_ZENITH, SKY_NIGHT_HORIZON, toHorizon);
  var color = mix(night, day, daylight(sun));

  // Dusk: blend to an orange-to-deep-blue gradient, brightest on the sun's side.
  // 黄昏：过渡到从橙色到深蓝的渐变，太阳那一侧最亮。
  let dawn = dawnStrength(sun) * smoothstep(-0.12, 0.0, sun.y);
  let sideOfSun = max(dot(normalize(direction.xz + 1e-5), normalize(sun.xz + 1e-5)), 0.0);
  let dusk = mix(SKY_DUSK_ZENITH, SKY_DUSK_HORIZON, toHorizon);
  color = mix(color, dusk, dawn);
  color += SKY_DAWN * dawn * toHorizon * 1.4 * pow(sideOfSun, 6.0);
  return color;
}

fn skyColor(direction: vec3f, sun: vec3f) -> vec3f {
  var color = skyBackground(direction, sun);
  let towardSun = max(dot(direction, sun), 0.0);
  let sunVisible = smoothstep(-0.05, 0.02, sun.y);
  color += sunLightColor(sun) * (pow(towardSun, 600.0) * 8.0 + pow(towardSun, 12.0) * 0.25) *
      sunVisible;
  color += stars(direction) * (1.0 - daylight(sun)) * smoothstep(0.0, 0.15, direction.y);
  return color;
}

// Color that fog blends toward: the sky behind it plus light scattered from the
// sun, but no sun disc or stars, which belong to the sky only. (Using the full
// sky color drew the sun in front of mountains that hide it.)
// 雾混合的目标颜色：背后的天空加上太阳的散射光，但不含太阳圆盘和星星；
// 以前直接用完整天空色，会把太阳画在挡住它的山前面。
fn fogColor(direction: vec3f, sun: vec3f) -> vec3f {
  let towardSun = max(dot(direction, sun), 0.0);
  return skyBackground(direction, sun) +
      sunLightColor(sun) * pow(towardSun, 8.0) * FOG_SUN_SCATTER;
}

// Direct sunlight: warm and dim near the horizon, zero once the sun has set.
fn sunLightColor(sun: vec3f) -> vec3f {
  let noonness = smoothstep(0.0, 0.5, sun.y);
  return mix(SUN_LIGHT_LOW, SUN_LIGHT_NOON, noonness) * smoothstep(-0.02, 0.1, sun.y);
}

// Sky light from above; moonlight keeps the night readable instead of black.
fn ambientLight(sun: vec3f, normal: vec3f) -> vec3f {
  let sky = mix(MOON_LIGHT, vec3f(0.35, 0.45, 0.6), daylight(sun));
  return sky * (0.5 + 0.5 * normal.y);
}

// Fraction of light scattered away along the ray: 1 - exp(-integral of density).
// The integral of exp(-k (o.y + t d.y)) over [0, distance] has a closed form.
// 光线上被雾散射掉的比例：1 - exp(-密度积分)；指数密度沿直线的积分有解析解。
fn heightFog(origin: vec3f, direction: vec3f, distance: f32) -> f32 {
  let k = FOG_HEIGHT_FALLOFF;
  let slope = direction.y * k;
  var path = distance;
  if (abs(slope) > FOG_MIN_SLOPE) {
    path = (1.0 - exp(-slope * distance)) / slope;
  }
  let opticalDepth = FOG_GROUND_DENSITY * exp(-k * origin.y) * path;
  return 1.0 - exp(-opticalDepth);
}
