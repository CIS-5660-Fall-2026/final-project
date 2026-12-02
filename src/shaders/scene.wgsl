override WORKGROUP_SIZE: u32 = 8u;

const MATERIAL_NONE: u32 = 0u;
const MATERIAL_TERRAIN: u32 = 1u;
const MATERIAL_ROCK: u32 = 2u;

const MAX_TRACE_STEPS: i32 = 400;
const MAX_TRACE_DISTANCE: f32 = 600.0;
const HIT_EPSILON_PER_UNIT: f32 = 0.002;
// The height field is not a true SDF; scaling it keeps sphere tracing from overshooting.
// 高度场不是真正的 SDF，乘这个系数防止 sphere tracing 穿过地形。
const TERRAIN_STEP_SCALE: f32 = 0.35;
const TERRAIN_REFINE_STEPS: i32 = 3;
// Octaves used for the cheap upper bound in terrainDistance().
const TERRAIN_COARSE_OCTAVES: i32 = 4;
// Above this gap over the bound, the coarse step is used. It must exceed the hit
// tolerance at the far plane (HIT_EPSILON_PER_UNIT * MAX_TRACE_DISTANCE / TERRAIN_STEP_SCALE
// = 3.4), so a hit is never decided from the bound.
// 超过上界这么高时使用粗略步长；必须大于远平面处的命中容差（3.4），
// 保证不会仅凭上界判定命中。
const TERRAIN_COARSE_MARGIN: f32 = 4.0;
const SHADOW_MAX_STEPS: i32 = 64;
const SHADOW_START: f32 = 0.3;
const SHADOW_MIN_STEP: f32 = 0.2;
// Range of the per-pixel offset of the first shadow step; about one early step.
const SHADOW_JITTER: f32 = 0.6;
const SHADOW_MAX_STEP: f32 = 20.0;
// Highest terrain (TERRAIN_HEIGHT_SCALE + TERRAIN_HEIGHT_OFFSET) plus the tallest rock.
const SHADOW_CEILING: f32 = 58.0;
// The terrain distance is scaled down (TERRAIN_STEP_SCALE) so camera rays never
// pass through a slope. Shadow rays only need an approximate occlusion, so they
// take longer steps; an overshoot can at worst darken a pixel slightly.
// 地形距离被缩小（TERRAIN_STEP_SCALE），保证相机光线不会穿过山坡。阴影光线
// 只需要大致的遮挡，可以走更大的步；偶尔走过头最多让像素稍暗一点。
const SHADOW_STEP_BOOST: f32 = 2.0;
// Rocks are at most ~6 m tall; with the sun 10 degrees up their shadows reach ~35 m.
const ROCK_SHADOW_RANGE: f32 = 40.0;
const SHADOW_FAR_DISTANCE: f32 = 150.0;
// Larger is a harder penumbra.
const SHADOW_SHARPNESS: f32 = 8.0;

const SNOW_COLOR: vec3f = vec3f(0.85, 0.88, 0.92);
// Gray granite, as in photos of snowy ranges; a near-black rock made the
// exposed patches read as dark blotches on the snow.
// 灰色花岗岩，和雪山照片里一样；接近黑色的岩石会让裸露处看起来像雪上的黑斑。
const MOUNTAIN_ROCK_COLOR: vec3f = vec3f(0.2, 0.19, 0.18);
const FOOTHILL_COLOR: vec3f = vec3f(0.2, 0.16, 0.11);
// Snow stays on slopes whose normal is at least this close to vertical.
const SNOW_MIN_NORMAL_Y: f32 = 0.35;
const SNOW_FULL_NORMAL_Y: f32 = 0.55;
// Small, light breakup: rock shows mostly on the steep faces, not in round blobs.
// 细小、轻微的破碎：岩石主要露在陡坡上，而不是一个个圆斑。
const SNOW_BREAKUP_FREQUENCY: f32 = 0.35;
const SNOW_BREAKUP_AMOUNT: f32 = 0.2;
const SNOW_FOOTHILL_START: f32 = 3.0;
const SNOW_FOOTHILL_FULL: f32 = 14.0;
// sunLightColor() is zero below this sun height (see sky.wgsl).
const SUN_SET_HEIGHT: f32 = -0.02;
// Distance stored for sky pixels: farther than anything the grass pass draws.
const SKY_DISTANCE: f32 = 1e9;

@group(0) @binding(0) var outputTexture: texture_storage_2d<rgba16float, write>;
// For the grass pass: x = distance to the visible surface, y = its sun visibility.
// 给草地 pass 用：x = 可见表面的距离，y = 该表面的阳光可见度。
@group(0) @binding(4) var sceneInfo: texture_storage_2d<rg32float, write>;
@group(0) @binding(1) var<uniform> frame: FrameUniforms;

struct SceneSample {
  distance: f32,
  material: u32,
};

// Scaled distance to the terrain, or a smaller (still safe) step when the point
// is clearly above it. Most march steps are far above the ground, where the
// first octaves plus a bound on the rest already prove the gap; only close to
// the ground are all octaves evaluated, so hits and shading are unchanged.
// 到地形的缩放距离；当点明显在地面之上时，返回一个更小但仍然安全的步长。
// 大多数步进点离地面很远，只算前几层再加上剩余层的上界就足以证明间隙；
// 只有靠近地面时才算全部层，所以命中点和着色都不变。
fn terrainDistance(p: vec3f) -> f32 {
  var fbm = terrainFbmAdd(terrainFbmStart(p.xz), TERRAIN_COARSE_OCTAVES);
  let ceiling = terrainShape(fbm.sum + terrainFbmRemaining(fbm));
  let coarseGap = p.y - ceiling;
  if (coarseGap > TERRAIN_COARSE_MARGIN) {
    return coarseGap * TERRAIN_STEP_SCALE;
  }
  fbm = terrainFbmAdd(fbm, TERRAIN_OCTAVES - TERRAIN_COARSE_OCTAVES);
  return (p.y - terrainShape(fbm.sum)) * TERRAIN_STEP_SCALE;
}

fn sampleScene(p: vec3f) -> SceneSample {
  let terrain = terrainDistance(p);
  let rock = rockSdf(p, terrain);
  if (rock < terrain) {
    return SceneSample(rock, MATERIAL_ROCK);
  }
  return SceneSample(terrain, MATERIAL_TERRAIN);
}

struct Hit {
  distance: f32,
  material: u32,
};

// Vertical gap above the terrain; zero on the surface.
fn terrainGap(p: vec3f) -> f32 {
  return p.y - terrainHeight(p.xz);
}

// Sphere tracing stops anywhere within the hit tolerance, so the hit point floats
// a varying distance above the ground. Shading (mostly the soft-shadow start)
// turns that variation into contour-like rings; a few secant steps on the height
// gap put every hit on the surface itself.
// 球体追踪在容差范围内任意位置都会停下，所以命中点离地面的高度不一致；
// 着色（主要是软阴影的起点）会把这种不一致放大成一圈圈等高线似的纹路。
// 用几步割线法求高度差的零点，让每个命中点都落在地表上。
fn refineTerrainHit(origin: vec3f, direction: vec3f, tBefore: f32, tHit: f32) -> f32 {
  var a = tBefore;
  var b = tHit;
  var gapA = terrainGap(origin + direction * a);
  var gapB = terrainGap(origin + direction * b);
  for (var i = 0; i < TERRAIN_REFINE_STEPS; i++) {
    if (gapA == gapB) {
      break;
    }
    let t = clamp(b - gapB * (b - a) / (gapB - gapA), tBefore, 2.0 * tHit - tBefore);
    a = b;
    gapA = gapB;
    b = t;
    gapB = terrainGap(origin + direction * b);
  }
  return b;
}

fn trace(origin: vec3f, direction: vec3f) -> Hit {
  var t = 0.1;
  var tBefore = t;
  var material = MATERIAL_NONE;
  for (var i = 0; i < MAX_TRACE_STEPS; i++) {
    let s = sampleScene(origin + direction * t);
    material = s.material;
    if (s.distance < HIT_EPSILON_PER_UNIT * t) {
      return finishHit(origin, direction, tBefore, t, material);
    }
    tBefore = t;
    t += s.distance;
    if (t > MAX_TRACE_DISTANCE) {
      return Hit(-1.0, MATERIAL_NONE);
    }
  }
  // Out of steps while still short of the far plane: the ray is creeping along
  // a surface at a grazing angle, not escaping to the sky. Treating it as sky
  // showed up as flickering bright dots (and stars at night) on the ground.
  // 步数用完但还没到远平面：光线是以掠射角贴着表面爬行，而不是飞向天空。
  // 以前把它当成天空，地面上就会出现闪烁的亮点（夜里则是星星）。
  return finishHit(origin, direction, tBefore, t, material);
}

fn finishHit(origin: vec3f, direction: vec3f, tBefore: f32, t: f32, material: u32) -> Hit {
  if (material == MATERIAL_TERRAIN) {
    return Hit(refineTerrainHit(origin, direction, tBefore, t), material);
  }
  return Hit(t, material);
}

// Soft shadow from the closest approach of the shadow ray to the scene. The
// estimate is only taken at the march steps, so neighboring pixels whose steps
// land differently get slightly different penumbras, which shows up as
// contour-like rings. A per-pixel offset of the first step (`jitter` in [0, 1))
// turns those rings into fine noise that the upscale smooths out.
// 最近距离只在步进点上估计，相邻像素步进位置不同，半影就略有差异，形成一圈圈
// 等高线似的纹路。按像素错开第一步的位置（jitter 取 [0, 1)），把纹路打散成
// 细小的噪点，放大到屏幕时会被滤掉。
fn softShadow(origin: vec3f, direction: vec3f, jitter: f32) -> f32 {
  var result = 1.0;
  var t = SHADOW_START + SHADOW_JITTER * jitter;
  for (var i = 0; i < SHADOW_MAX_STEPS; i++) {
    let p = origin + direction * t;
    // Above the highest possible terrain and rock nothing can block the sun.
    // 高于地形和石头可能达到的最高点后，不会再有任何东西挡住太阳。
    if (p.y > SHADOW_CEILING) {
      break;
    }
    // Far along the ray only the terrain can cast a shadow: rocks are at most a
    // few meters tall, so their shadows are short.
    // 沿光线走远之后只有地形能投下阴影：石头最高只有几米，影子不会很长。
    var sample = SceneSample(terrainDistance(p), MATERIAL_TERRAIN);
    if (t < ROCK_SHADOW_RANGE) {
      sample = sampleScene(p);
    }
    let h = sample.distance;
    result = min(result, SHADOW_SHARPNESS * h / t);
    // Rock penumbras are small and sharp, so near rocks keep the normal step.
    // 石头的半影小而清晰，所以靠近石头时仍用正常步长。
    let boost = select(SHADOW_STEP_BOOST, 1.0, sample.material == MATERIAL_ROCK);
    t += clamp(h * boost, SHADOW_MIN_STEP, SHADOW_MAX_STEP);
    if (result < 0.01 || t > SHADOW_FAR_DISTANCE) {
      break;
    }
  }
  return clamp(result, 0.0, 1.0);
}

// Interleaved gradient noise (Jimenez 2014): a per-pixel value in [0, 1) whose
// pattern is much less visible than white noise.
// 交错梯度噪声：每个像素一个 [0, 1) 的值，图案比白噪声更不显眼。
fn pixelJitter(pixel: vec2u) -> f32 {
  return fract(52.9829189 * fract(dot(vec2f(pixel), vec2f(0.06711056, 0.00583715))));
}

const ROCK_NORMAL_STEP: f32 = 0.01;

// Central differences written as a loop with a single rockSdf() call: shader
// compilers inline every call site, and six inlined copies of a large
// (e.g. unrolled neural) rock SDF make compilation slow or fail.
// 中心差分写成只调用一次 rockSdf() 的循环：shader 编译器会内联每个调用点，
// 如果石头 SDF 很大（比如展开后的神经网络），内联 6 份会让编译很慢甚至失败。
fn rockNormal(p: vec3f) -> vec3f {
  var gradient = vec3f(0.0);
  for (var i = 0u; i < 6u; i++) {
    let axis = i / 2u;
    let sign = select(1.0, -1.0, (i & 1u) == 1u);
    var offset = vec3f(0.0);
    offset[axis] = sign * ROCK_NORMAL_STEP;
    gradient[axis] += sign * rockSdf(p + offset, ROCK_NO_LIMIT);
  }
  return normalize(gradient);
}

// Bare mountain slopes are snow-covered, with dark rock showing where the slope
// is too steep for snow to stay; noise breaks the snow edge into streaks.
// 裸露的山坡被雪覆盖；坡度太陡、雪留不住的地方露出深色岩石；噪声把雪的边缘打散成条纹。
fn mountainAlbedo(p: vec3f, n: vec3f) -> vec3f {
  let breakup = 0.6 * valueNoise2(p.xz * SNOW_BREAKUP_FREQUENCY) +
      0.4 * valueNoise2(p.xz * SNOW_BREAKUP_FREQUENCY * 4.0) - 0.5;
  let holdsSnow = smoothstep(SNOW_MIN_NORMAL_Y, SNOW_FULL_NORMAL_Y,
                             n.y + SNOW_BREAKUP_AMOUNT * breakup);
  let mountain = mix(MOUNTAIN_ROCK_COLOR, SNOW_COLOR, holdsSnow);
  // Low foothills stay bare and brown, as below the snow line in a valley.
  // 低矮的山脚保持裸露的棕色，就像山谷里雪线以下的部分。
  return mix(FOOTHILL_COLOR, mountain, smoothstep(SNOW_FOOTHILL_START, SNOW_FOOTHILL_FULL, p.y));
}

fn terrainAlbedo(p: vec3f, n: vec3f) -> vec3f {
  // Close to the blades' mid color, so ground between blades blends in.
  let grass = vec3f(0.06, 0.16, 0.045);
  let ground = mix(mountainAlbedo(p, n), grass, grassCover(p.y, n.y));
  return mix(ground, SNOW_COLOR,
             smoothstep(SNOW_LINE_START, SNOW_LINE_FULL, p.y) * smoothstep(0.6, 0.8, n.y));
}

fn rockAlbedo(p: vec3f, n: vec3f) -> vec3f {
  let stone = mix(vec3f(0.16, 0.14, 0.13), vec3f(0.34, 0.30, 0.26), valueNoise3(p * 2.5));
  let moss = vec3f(0.10, 0.22, 0.06);
  return mix(stone, moss, smoothstep(0.55, 0.9, n.y) * 0.7);
}

@compute @workgroup_size(WORKGROUP_SIZE, WORKGROUP_SIZE)
fn renderScene(@builtin(global_invocation_id) id: vec3u,
               @builtin(local_invocation_index) localIndex: u32) {
  // Before the bounds check: every thread must reach the barrier inside.
  // 必须放在越界检查之前：组里每个线程都要走到里面的 barrier。
  nnPrepareWeights(localIndex);
  let size = vec2u(frame.resolution);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }

  // Texture rows go top-down while camera "up" is +y, hence the flip.
  // 纹理的行是从上往下的，而相机的 up 是 +y，所以要翻转。
  var uv = (2.0 * (vec2f(id.xy) + 0.5) - frame.resolution) / frame.resolution.y;
  uv.y = -uv.y;
  let origin = frame.cameraPosition;
  let direction = normalize(frame.cameraForward +
      (uv.x * frame.cameraRight + uv.y * frame.cameraUp) * frame.tanHalfFovY);

  let sun = frame.sunDirection;
  let hit = trace(origin, direction);
  // The sky (with its clouds) is only evaluated where no surface was hit.
  // 只在没有打到表面的像素上计算天空（包括云）。
  var color = vec3f(0.0);
  if (hit.material == MATERIAL_NONE) {
    color = skyColor(direction, sun, frame.time);
  }
  var info = vec2f(SKY_DISTANCE, 1.0);
  if (hit.material != MATERIAL_NONE) {
    let p = origin + direction * hit.distance;
    var n: vec3f;
    var albedo: vec3f;
    if (hit.material == MATERIAL_ROCK) {
      n = rockNormal(p);
      albedo = rockAlbedo(p, n);
    } else {
      n = terrainNormal(p.xz);
      albedo = terrainAlbedo(p, n);
    }
    // No shadow rays once the sun has set: there is no direct light to block.
    // 太阳落山后不再追踪阴影光线：没有直射光可以被遮挡。
    var diffuse = max(dot(n, sun), 0.0);
    var visibility = 0.0;
    if (diffuse > 0.0 && sun.y > SUN_SET_HEIGHT) {
      visibility = softShadow(p + n * 0.1, sun, pixelJitter(id.xy));
      diffuse *= visibility;
    }
    info = vec2f(hit.distance, visibility);
    color = albedo * (sunLightColor(sun) * diffuse * 2.2 + ambientLight(sun, n) * 0.5);
    color = mix(color, fogColor(direction, sun) * 0.95, heightFog(origin, direction, hit.distance, sun));
  }
  textureStore(outputTexture, id.xy, vec4f(color, 1.0));
  textureStore(sceneInfo, id.xy, vec4f(info, 0.0, 0.0));
}
