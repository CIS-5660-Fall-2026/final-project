// Day-night sky and lighting, driven only by the sun direction.
// 昼夜天空和光照，只由太阳方向决定。

const SKY_DAY_HORIZON: vec3f = vec3f(0.55, 0.72, 0.92);
const SKY_DAY_ZENITH: vec3f = vec3f(0.07, 0.24, 0.70);
// A higher power keeps the pale band near the horizon thin, so most of the
// daytime sky is a clear, deep blue.
// 指数越大，地平线附近的浅色带越窄，白天大部分天空是清澈的深蓝。
const SKY_DAY_HORIZON_POWER: f32 = 5.0;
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
// Height fog: density fogGroundDensity() at y = 0, falling off exponentially
// with altitude, so valleys and the horizon stay hazy but views from above are clear.
// 高度雾：y = 0 处密度为 fogGroundDensity()，随高度指数衰减；
// 山谷和远处仍有雾气，从高处往下看则是清晰的。
// Clear air at midday, a golden haze when the sun is low.
// 正午空气通透，太阳低时有金色的雾气。
const FOG_DENSITY_NOON: f32 = 0.0018;
const FOG_DENSITY_LOW_SUN: f32 = 0.004;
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
// Clouds: FBM on a flat layer above the camera. Coverage turns the noise into
// separate clouds; thick parts get darker undersides.
// 云：相机上方一个平面上的 FBM。用覆盖率阈值把噪声变成一朵朵的云，厚的地方底部更暗。
const CLOUD_SCALE: f32 = 1.6;
const CLOUD_OCTAVES: i32 = 5;
const CLOUD_COVER_START: f32 = 0.52;
const CLOUD_COVER_FULL: f32 = 0.7;
const CLOUD_MAX_OPACITY: f32 = 0.92;
// Layer units per second: a slow drift.
const CLOUD_DRIFT: vec2f = vec2f(0.012, 0.004);
// Lifts the projection so clouds thin out instead of stretching to infinity at the horizon.
// 抬高投影，让云在地平线处变稀，而不是被无限拉长。
const CLOUD_HORIZON_LIFT: f32 = 0.12;
// Color of sunlight on clouds when the sun is low: they glow orange and pink.
// 太阳很低时照在云上的颜色：云会泛出橙色和粉色。
const CLOUD_SUNSET: vec3f = vec3f(1.0, 0.42, 0.28);
const CLOUD_DAY_SKY_LIGHT: vec3f = vec3f(0.42, 0.52, 0.66);
// Clouds at night are dark shapes against the stars, only faintly moonlit.
// 夜里的云是星空前的暗色剪影，只被月光微微照亮。
const CLOUD_NIGHT_LIGHT: f32 = 0.3;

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
  let day = mix(SKY_DAY_ZENITH, SKY_DAY_HORIZON, pow(1.0 - up, SKY_DAY_HORIZON_POWER));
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

fn cloudCoverage(direction: vec3f, time: f32) -> f32 {
  let rotation = mat2x2f(0.8, -0.6, 0.6, 0.8);
  var q = direction.xz / (direction.y + CLOUD_HORIZON_LIFT) * CLOUD_SCALE + CLOUD_DRIFT * time;
  var sum = 0.0;
  var amplitude = 0.5;
  for (var i = 0; i < CLOUD_OCTAVES; i++) {
    sum += amplitude * valueNoise2(q);
    amplitude *= 0.5;
    q = rotation * q * 2.03 + 1.7;
  }
  return smoothstep(CLOUD_COVER_START, CLOUD_COVER_FULL, sum);
}

// Lit by the sun (white at noon, orange at sunset) plus sky light; moonlight at night.
// High clouds still catch the sun a little after it has set for the ground.
// 受太阳光（正午白色、日落橙色）和天空光照亮；夜里只有月光。
// 高空的云在地面已经日落后，还能被太阳照到一会儿。
fn cloudColor(direction: vec3f, sun: vec3f, coverage: f32) -> vec3f {
  let towardSun = max(dot(direction, sun), 0.0);
  let lowSun = 1.0 - smoothstep(0.0, 0.35, sun.y);
  let sunTint = mix(SUN_LIGHT_NOON, CLOUD_SUNSET, lowSun) * smoothstep(-0.12, 0.02, sun.y);
  let sunlit = sunTint * (0.8 + 0.6 * pow(towardSun, 4.0));
  let skyLight = mix(MOON_LIGHT * CLOUD_NIGHT_LIGHT, CLOUD_DAY_SKY_LIGHT, daylight(sun));
  let underside = mix(1.0, 0.65, smoothstep(0.5, 1.0, coverage));
  return (sunlit * 0.9 + skyLight) * underside;
}

fn skyColor(direction: vec3f, sun: vec3f, time: f32) -> vec3f {
  var color = skyBackground(direction, sun);
  let towardSun = max(dot(direction, sun), 0.0);
  let sunVisible = smoothstep(-0.05, 0.02, sun.y);
  color += sunLightColor(sun) * (pow(towardSun, 600.0) * 8.0 + pow(towardSun, 12.0) * 0.25) *
      sunVisible;
  color += stars(direction) * (1.0 - daylight(sun)) * smoothstep(0.0, 0.15, direction.y);
  // Clouds go on last so they hide the sun disc and the stars behind them.
  // 云最后叠加，这样能挡住后面的太阳和星星。
  if (direction.y > 0.0) {
    let coverage = cloudCoverage(direction, time);
    // Thinner at night, so the stars still show between and through the clouds.
    // 夜里云更薄，星星能从云缝里和云后面透出来。
    let opacity = coverage * CLOUD_MAX_OPACITY * smoothstep(0.0, 0.12, direction.y) *
        mix(0.45, 1.0, daylight(sun));
    color = mix(color, cloudColor(direction, sun, coverage), opacity);
  }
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

fn fogGroundDensity(sun: vec3f) -> f32 {
  return mix(FOG_DENSITY_LOW_SUN, FOG_DENSITY_NOON, smoothstep(0.15, 0.6, sun.y));
}

// Fraction of light scattered away along the ray: 1 - exp(-integral of density).
// The integral of exp(-k (o.y + t d.y)) over [0, distance] has a closed form.
// 光线上被雾散射掉的比例：1 - exp(-密度积分)；指数密度沿直线的积分有解析解。
fn heightFog(origin: vec3f, direction: vec3f, distance: f32, sun: vec3f) -> f32 {
  let k = FOG_HEIGHT_FALLOFF;
  let slope = direction.y * k;
  var path = distance;
  if (abs(slope) > FOG_MIN_SLOPE) {
    path = (1.0 - exp(-slope * distance)) / slope;
  }
  let opticalDepth = fogGroundDensity(sun) * exp(-k * origin.y) * path;
  return 1.0 - exp(-opticalDepth);
}
