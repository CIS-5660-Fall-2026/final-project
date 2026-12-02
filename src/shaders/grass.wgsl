// Instanced grass blades around the camera, drawn after the ray-marched scene.
// Requires common.wgsl, noise.wgsl, terrain.wgsl and sky.wgsl.
// 相机周围用实例化绘制的草叶，在光线步进场景之后绘制。

@group(0) @binding(0) var<uniform> frame: FrameUniforms;
// Written by the scene pass: x = distance to the visible surface along the
// pixel's ray, y = sun visibility (soft shadow) of that surface.
// 由 scene pass 写入：x = 像素光线上可见表面的距离，y = 该表面的阳光可见度（软阴影）。
@group(0) @binding(1) var sceneInfo: texture_2d<f32>;

// Blades per side of the square grid; the draw call uses GRASS_GRID^2 instances.
override GRASS_GRID: u32 = 400u;

const GRASS_SPACING: f32 = 0.14;
const BLADE_WIDTH: f32 = 0.13;
const BLADE_MIN_HEIGHT: f32 = 0.4;
const BLADE_MAX_HEIGHT: f32 = 0.9;
// Roots sit slightly below the ground so no gap shows on slopes.
const BLADE_ROOT_DEPTH: f32 = 0.05;
const WIND_STRENGTH: f32 = 0.3;
const WIND_SPEED: f32 = 1.6;
const WIND_WAVELENGTH: vec2f = vec2f(0.15, 0.09);
// Gusts: broad patches of stronger wind that roll across the field. Bent blades
// show their lighter side, so a gust reads as a bright wave moving over the grass.
// 阵风：一大片一大片更强的风从草地上滚过。被吹弯的草叶露出更亮的一面，
// 所以阵风看起来像一道亮色的波浪在草地上移动。
const GUST_FREQUENCY: f32 = 0.06;
const GUST_SPEED: f32 = 4.0;
const GUST_DIRECTION: vec2f = vec2f(0.8, 0.6);
const GUST_SWAY: f32 = 1.6;
const GUST_BRIGHTNESS: f32 = 0.45;
// Large patches of slightly different green, as in a real meadow.
// 大块的、绿色略有不同的区域，像真实的草地一样。
const PATCH_FREQUENCY: f32 = 0.035;
const PATCH_LUSH: vec3f = vec3f(0.85, 1.0, 0.8);
const PATCH_DRY: vec3f = vec3f(1.12, 1.04, 0.72);
const GRASS_COLOR_ROOT: vec3f = vec3f(0.03, 0.12, 0.02);
const GRASS_COLOR_TIP: vec3f = vec3f(0.13, 0.31, 0.065);
// Fragments farther than the scene surface by more than this are hidden.
const DEPTH_TOLERANCE: f32 = 0.05;
const NEAR_PLANE: f32 = 0.05;
const FAR_PLANE: f32 = 1000.0;
const TWO_PI: f32 = 6.2831853;

// With MSAA the fragment shader runs once per pixel at the pixel center, which
// for a blade thinner than a pixel can lie far outside the triangle; plain
// interpolation then extrapolates (e.g. `along` = 40) and lights up bright dots.
// Centroid sampling evaluates inside the covered part of the pixel instead.
// MSAA 下片元着色器在像素中心执行；草叶比像素还细时，中心可能远在三角形外，
// 普通插值会外推（比如 along = 40），出现闪烁的亮点。centroid 采样改在像素
// 被覆盖的部分内取值。
struct GrassVertex {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(perspective, centroid) worldPosition: vec3f,
  // 0 at the root, 1 at the tip.
  @location(1) @interpolate(perspective, centroid) along: f32,
  @location(2) @interpolate(flat) tint: f32,
  // 0 in calm air, 1 inside a gust.
  @location(3) @interpolate(flat) gust: f32,
  // How dry this patch of meadow is, 0 lush to 1 dry.
  @location(4) @interpolate(flat) dryness: f32,
};

fn gustStrength(root: vec2f) -> f32 {
  let p = root * GUST_FREQUENCY - GUST_DIRECTION * (frame.time * GUST_SPEED * GUST_FREQUENCY);
  return smoothstep(0.45, 0.8, valueNoise2(p));
}

fn grassRadius() -> f32 {
  return GRASS_SPACING * f32(GRASS_GRID) * 0.5;
}

// Same camera model as the ray generation in scene.wgsl, as a projection.
// 和 scene.wgsl 里生成光线的相机模型一致，这里写成投影。
fn projectToClip(p: vec3f) -> vec4f {
  let relative = p - frame.cameraPosition;
  let x = dot(relative, frame.cameraRight);
  let y = dot(relative, frame.cameraUp);
  let z = dot(relative, frame.cameraForward);
  let aspect = frame.resolution.x / frame.resolution.y;
  let depth = (z - NEAR_PLANE) * FAR_PLANE / (FAR_PLANE - NEAR_PLANE);
  return vec4f(x / (frame.tanHalfFovY * aspect), y / frame.tanHalfFovY, depth, z);
}

// How much grass grows at a root: none on steep slopes, on the mountains, or past the radius.
fn grassAmount(root: vec2f, ground: f32) -> f32 {
  let n = terrainNormal(root);
  let cover = grassCover(ground, n.y);
  let radius = grassRadius();
  let distance = length(root - frame.cameraPosition.xz);
  let inRange = 1.0 - smoothstep(radius * 0.6, radius, distance);
  return cover * inRange;
}

@vertex
fn grassVertex(@builtin(vertex_index) vertex: u32,
               @builtin(instance_index) instance: u32) -> GrassVertex {
  // The grid moves in whole cells with the camera, so blades stay put in the world.
  // 网格按整格跟随相机移动，所以草叶在世界里的位置不会漂移。
  let firstCell = floor(frame.cameraPosition.xz / GRASS_SPACING) - f32(GRASS_GRID / 2u);
  let cell = firstCell + vec2f(f32(instance % GRASS_GRID), f32(instance / GRASS_GRID));
  let random = hash33(vec3f(cell, 91.0));
  let root = (cell + random.xy) * GRASS_SPACING;
  let ground = terrainHeight(root);
  let height = mix(BLADE_MIN_HEIGHT, BLADE_MAX_HEIGHT, random.z) * grassAmount(root, ground);

  var out: GrassVertex;
  out.tint = hash33(vec3f(cell, 7.0)).x;
  out.gust = gustStrength(root);
  out.dryness = smoothstep(0.35, 0.75, valueNoise2(root * PATCH_FREQUENCY + 17.0));
  if (height < 0.01) {
    // Degenerate triangle outside the clip volume: nothing is drawn.
    out.position = vec4f(2.0, 2.0, 2.0, 1.0);
    out.worldPosition = vec3f(0.0);
    out.along = 0.0;
    return out;
  }

  let yaw = hash33(vec3f(cell, 13.0)).x * TWO_PI;
  let side = vec3f(cos(yaw), 0.0, sin(yaw)) * (0.5 * BLADE_WIDTH);
  let base = vec3f(root.x, ground - BLADE_ROOT_DEPTH, root.y);
  var position = base - side;
  out.along = 0.0;
  if (vertex == 1u) {
    position = base + side;
  } else if (vertex == 2u) {
    let sway = sin(frame.time * WIND_SPEED + dot(root, WIND_WAVELENGTH) * TWO_PI);
    let breeze = vec3f(0.7, 0.0, 0.5) * sway * WIND_STRENGTH;
    // A gust bends the blade downwind on top of the breeze.
    // 阵风在微风之上，把草叶顺风压弯。
    let gust = vec3f(GUST_DIRECTION.x, 0.0, GUST_DIRECTION.y) * out.gust * GUST_SWAY * WIND_STRENGTH;
    let lean = (breeze + gust) * height;
    position = base + vec3f(0.0, height, 0.0) + lean;
    out.along = 1.0;
  }
  out.worldPosition = position;
  out.position = projectToClip(position);
  return out;
}

@fragment
fn grassFragment(in: GrassVertex) -> @location(0) vec4f {
  let scene = textureLoad(sceneInfo, vec2u(in.position.xy), 0).xy;
  let toFragment = in.worldPosition - frame.cameraPosition;
  let distance = length(toFragment);
  if (distance > scene.x + DEPTH_TOLERANCE) {
    discard;
  }
  let sun = frame.sunDirection;
  let up = vec3f(0.0, 1.0, 0.0);
  // Thin blades are lit like the ground they grow on, with the ground's shadow;
  // the root is darker because neighboring blades block light there.
  // 细草叶按它所在地面的方式受光，并沿用地面的阴影；根部更暗，因为周围草叶挡光。
  let along = saturate(in.along);
  let meadowTint = mix(PATCH_LUSH, PATCH_DRY, in.dryness);
  let gustSheen = 1.0 + GUST_BRIGHTNESS * in.gust * along;
  let albedo = mix(GRASS_COLOR_ROOT, GRASS_COLOR_TIP, along) * (0.8 + 0.4 * in.tint) *
      meadowTint * gustSheen;
  let direct = sunLightColor(sun) * max(sun.y, 0.0) * scene.y * 2.2;
  let occlusion = mix(0.45, 1.0, along);
  var color = albedo * (direct + ambientLight(sun, up) * 0.5) * occlusion;
  let direction = toFragment / distance;
  color = mix(color, fogColor(direction, sun) * 0.95,
              heightFog(frame.cameraPosition, direction, distance, sun));
  return vec4f(color, 1.0);
}
