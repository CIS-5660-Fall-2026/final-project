// Draws the cloud-top height field: infrared brightness, lit as relief by a low sun.
//  - vs / fs:         top-down fullscreen pass, like a satellite looking straight down; also
//                     draws the wind-field debug view.
//  - vsMesh / fsMesh: tilted 3D relief view, a grid mesh displaced by the height field.
//  - vsGround:        the sea and the low clouds around the storm in the 3D view, out to the
//                     horizon (a projected grid, shaded by fsMesh).

@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var heightTex: texture_2d<f32>;
@group(0) @binding(2) var heightSampler: sampler;

struct VSOut {
    @builtin(position) pos: vec4f,
    @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) i: u32) -> VSOut {
    var corners = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
    var o: VSOut;
    o.pos = vec4f(corners[i], 0.0, 1.0);
    o.uv = corners[i] * 0.5 + 0.5;
    return o;
}

fn heightAt(uv: vec2f) -> f32 {
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
        return 0.0;
    }
    return textureSampleLevel(heightTex, heightSampler, uv, 0.0).r;
}

// Wind debug view: speed as color, direction as a grid of arrows, white ring at Rmax.
fn windDebug(pKm: vec2f) -> vec3f {
    let speed = length(windAt(pKm));
    let t = clamp(speed / 60.0, 0.0, 1.0);
    var col = mix(vec3f(0.02, 0.03, 0.12), vec3f(0.05, 0.35, 0.75), smoothstep(0.0, 0.3, t));
    col = mix(col, vec3f(0.95, 0.85, 0.25), smoothstep(0.3, 0.65, t));
    col = mix(col, vec3f(0.85, 0.12, 0.1), smoothstep(0.65, 1.0, t));

    let cell = U.viewHalfKm / 13.0;
    let c = (floor(pKm / cell) + 0.5) * cell;
    let wc = windAt(c);
    let sc = length(wc);
    let d = wc / max(sc, 1e-3);
    let rel = pKm - c;
    let along = dot(rel, d);
    let across = abs(dot(rel, vec2f(-d.y, d.x)));
    let len = cell * 0.44 * clamp(sc / 35.0, 0.12, 1.0);
    let headLen = 0.4 * len;
    let shaft = across < 0.025 * cell && along > -len && along < len - headLen;
    let head = along >= len - headLen && along < len && across < 0.55 * (len - along);
    if (sc > 0.3 && (shaft || head)) {
        col = vec3f(1.0);
    }

    let px = U.viewHalfKm * 2.0 / U.texSize;
    if (abs(length(pKm) - U.rmaxKm) < 0.8 * px) {
        col = vec3f(1.0);
    }
    return col;
}

// ---------------------------------------------------------------- environment

// Ordinary weather around the storm. It is drawn procedurally wherever the view reaches rather
// than simulated, so it does not end at the edge of the simulated square:
//  - low cloud: cells a few tens of km across (cumulus and stratocumulus), gathered into patches
//    hundreds of km wide with clear ocean between them and lined up along the low-level wind;
//  - cirrus: sparse, thin sheets of fibrous high cloud drawn out along the upper-level wind.
// Both drift with the environment's wind relative to the storm. The storm's outflow reaches out
// into them, weakening with distance: near the storm the clouds move on with the canopy's outer
// edge (turning with it and spreading outward) and are wound into spirals the same way. The
// low cloud moves by two-phase flow maps like the storm's detail; each phase starts from a new
// noise offset, so cells form and dissolve as the phases cross-fade. Under the storm's canopy the
// storm's own cloud takes over.

const ENV_PERIOD: f32 = 14400.0;    // life of one phase of the low cloud cells (s)
const ENV_PATCH_PERIOD: f32 = 43200.0;  // life of one phase of the cloud patches (s)
const ENV_SPIRAL_TIME: f32 = 43200.0;  // swirl time that sets how tightly the fields wind around the storm (s)

struct Env {
    low: f32,       // cover of the low cloud (0..1)
    lowTop: f32,    // cloud-top height of the low cloud (km): the 3D view lifts the ground by it
    cirrus: f32,    // opacity of the cirrus (0..1)
};

const ENV_BASE_KM: f32 = 0.6;      // top of a thin low cloud cell (km)
const ENV_DOME_KM: f32 = 1.2;      // extra height of the thickest cells' mounds (km)

// Wind of the environment relative to the storm (m/s), at low or high level. The storm moves with
// the mid-level flow plus a beta drift of ~1.5 m/s poleward and westward, so relative to it the
// environment drifts back the other way, and the low and high levels part by half the shear each
// (the high level as in shearWind()).
fn envDrift(high: bool) -> vec2f {
    let beta = 1.5 * vec2f(0.7071, -0.7071 * hemi());
    let s = 0.5 * U.shearMs * shearDir();
    return beta + select(-s, s, high);
}

// Unit vector along v, or `fallback` where v is about zero.
fn dirOr(v: vec2f, fallback: vec2f) -> vec2f {
    let l = length(v);
    return select(fallback, v / max(l, 1e-6), l > 0.2);
}

// One noise layer of low cloud cells, roughly zero-mean (standard deviation ~0.145): round
// lumps (inverted Worley) with smaller ones on top, domain-warped, and stretched along `along`
// into short streets. `coarse` (0..1) blends from popcorn cumulus to cells twice the size, as in
// fields of closed-cell stratocumulus.
// `grain` (0..1) adds small turrets, a few km across, for close views.
// Returns two versions: x for the outline (inverted Worley, which peaks in a cone at each cell
// center), y for the cloud-top height (inverted squared Worley, which has the same statistics
// within a few percent, correlation 0.97, but a round top, so the mounds are not spikes).
fn envCells(q: vec2f, along: vec2f, coarse: f32, grain: f32) -> vec2f {
    let a = vec2f(dot(q, along) * 0.6, dot(q, vec2f(-along.y, along.x))) / U.envCellKm;
    let warp = vec2f(gnoise(0.3 * a + vec2f(5.1, 1.3)), gnoise(0.3 * a + vec2f(2.2, 8.4)));
    let c = a + 0.9 * warp;
    let f = vec4f(worley(c), worley(2.6 * c + vec2f(3.3, 7.1)),
                  worley(0.45 * c + vec2f(9.2, 4.6)), worley(c + vec2f(1.7, 6.2)));
    let w = vec4f(0.7, 0.3, 0.7, 0.3) * vec4f(1.0 - coarse, 1.0 - coarse, coarse, coarse);
    let turrets = grain * 0.22 * fbm(5.0 * c + vec2f(4.2, 0.7), 3);
    return vec2f(dot(w, 1.0 - f) - 0.56, dot(w, 1.0 - f * f) - 0.79) + turrets;
}

// How much of the storm's motion reaches radius r (0..1): all of it under the canopy, fading
// over U.envReachKm beyond its edge, scaled by U.envInfluence.
fn envReach(r: f32) -> f32 {
    return min(U.envInfluence, 1.0) * exp(-max(r - U.cdoRadiusKm, 0.0) / max(U.envReachKm, 1.0));
}

// The storm's flow carried out into the environment (m/s): x = tangential (positive =
// counter-clockwise), y = radial (positive = outward). It continues the cloud-top wind of the
// canopy (windPolar), so clouds around the storm move on with its outer edge rather than
// against it: the outflow turns anticyclonic at large radius with U.outflowTurn, and spreads
// outward with U.outflowSpeed. Under the canopy it is the canopy's own wind (with the mean shield
// radius); beyond the edge the swirl weakens as r^-0.5 and the outflow, which the canopy tapers
// to zero at its edge so its cloud does not pile up, carries on at 40% of U.outflowSpeed,
// spreading as 1/r. Both fade with envReach.
fn envStormWind(r: f32) -> vec2f {
    let R = U.cdoRadiusKm;
    // Deep under the canopy (where the background is hidden anyway) the swirl holds its value
    // at 0.7 R: the canopy's own wind turns from cyclonic to anticyclonic around there, and
    // following it would wind the clouds into streaks.
    let re = clamp(r, 0.7 * R, R);
    let vt = hemi() * cloudTopV(re) * sqrt(R / max(r, R));
    let vr = max(radialVR(r, R), 0.4 * U.outflowSpeed * smoothstep(0.5 * R, 0.9 * R, r) * (R / max(r, R)));
    let k = envReach(r) * max(U.envInfluence, 1.0);
    return vec2f(vt, vr) * k;
}

// Drift of the environment relative to the storm at radius r (m/s): near the storm the same
// shear drift as the canopy (shearWind), easing far away into the low-level environmental wind.
fn envDriftAt(r: f32) -> vec2f {
    return mix(envDrift(false), shearWind(r), envReach(r));
}

// Where the cloud now at p was tau seconds earlier (km): turned back by the storm's swirl (with
// the swing in spin), moved back along the outflow, and moved back against the drift. Used as a
// flow map, like the storm's detail.
fn envTrace(p: vec2f, tau: f32) -> vec2f {
    let r = max(length(p), 1.0);
    let w = envStormWind(r);
    let om = w.x / (r * 1000.0);
    let q = rot2(p, -om * spinTime(r, tau)) * (max(r - w.y * 0.001 * tau, 1.0) / r);
    return q - envDriftAt(r) * 0.001 * tau;
}

// Angle (rad) by which envSpiral turns the pattern at radius r: the turn the storm's swirl there
// makes in ENV_SPIRAL_TIME, smoothly capped at 1.2 rad. Because the swirl differs with radius, this shears the
// fields into spirals winding the way the flow turns them, the steady shape of cloud lines in a
// sheared swirl; it fades with the flow.
fn envSpiralAngle(r: f32) -> f32 {
    let om = envStormWind(max(r, 1.0)).x / (max(r, 1.0) * 1000.0);
    return 1.2 * tanh(om * ENV_SPIRAL_TIME / 1.2);
}

fn envSpiral(q: vec2f) -> vec2f {
    return rot2(q, -envSpiralAngle(length(q)));
}

// The environment at p (km). `foot` is the size of a pixel on the ground (km): detail smaller
// than a couple of pixels is averaged away, so the far ground in the tilted view does not shimmer.
// The low cloud at p: x = cover (0..1), y = cloud-top height (km).
fn envLow(p: vec2f, foot: f32) -> vec2f {
    let r = length(p);
    let t = U.time;
    let R = U.cdoRadiusKm;

    // Low cloud. Patches: large, smooth noise that sets how much of each region is cloudy, with
    // a mid-sized noise gathering the cells into clumps and streets ~100 km across. Both patches
    // and cells move with the storm's outflow (envTrace) and are wound into its spiral
    // (envSpiral); the patches change over half a day, the cells over a few hours.
    let dLow = envDrift(false);
    let along = dirOr(dLow, vec2f(1.0, 0.0));
    let alongPerp = vec2f(-along.y, along.x);
    let jitter = 0.35 * fbm(p / 350.0 + vec2f(U.seed, 9.7), 2);
    var pacc = vec2f(0.0);
    var pnorm = 0.0;
    for (var k = 0; k < 2; k++) {
        let ph = t / ENV_PATCH_PERIOD + 0.5 * f32(k) + 0.3 * jitter;
        let cycle = floor(ph);
        let fr = ph - cycle;
        let tau = (fr - 0.5) * ENV_PATCH_PERIOD;
        let q = envSpiral(envTrace(p, tau))
            + hash22(vec2i(i32(cycle), k + 17 + 64 * i32(U.seed))) * 5000.0;
        let n = fbm(q / 650.0 + vec2f(U.seed * 3.1, 11.0), 3)
            + 0.35 * gnoise(q / 260.0 + vec2f(2.9, U.seed))
            + 0.3 * gnoise(vec2f(dot(q, along) * 0.5, dot(q, alongPerp)) / 90.0 + vec2f(4.4, 0.6));
        let w = 1.0 - abs(2.0 * fr - 1.0);
        pacc += w * vec2f(n, gnoise(q / 500.0 + vec2f(8.8, U.seed * 2.3)));
        pnorm += w * w;
    }
    let patches = pacc / sqrt(max(pnorm, 1e-4));
    let amount = smoothstep(-0.15, 0.2, patches.x + 0.8 * (U.envCover - 0.5));
    let coarse = smoothstep(-0.2, 0.25, patches.y);
    let grain = 1.0 - smoothstep(0.08, 0.25, foot / U.envCellKm);
    var acc = vec2f(0.0);
    var norm = 0.0;
    for (var k = 0; k < 2; k++) {
        let ph = t / ENV_PERIOD + 0.5 * f32(k) + jitter;
        let cycle = floor(ph);
        let fr = ph - cycle;
        let tau = (fr - 0.5) * ENV_PERIOD;
        let q = envSpiral(envTrace(p, tau));
        let offset = hash22(vec2i(i32(cycle), k + 31 + 64 * i32(U.seed))) * 97.0 * U.envCellKm;
        let w = 1.0 - abs(2.0 * fr - 1.0);
        acc += w * envCells(q + offset, along, coarse, grain);
        norm += w * w;
    }
    let vv = acc / sqrt(max(norm, 1e-4));
    let v = vv.x;
    // About 2% of a clear region is cloud, 80% of a cloudy one.
    let thr = 0.3 - 0.45 * amount;
    let width = 0.2;
    let present = min(U.envCover * 10.0, 1.0) * smoothstep(0.4 * R, 0.9 * R, r);
    // Thick cell centers are opaque, thin edges let the sea show through.
    let cells = smoothstep(thr, thr + width, v) * (0.5 + 0.5 * smoothstep(thr + 0.5 * width, thr + 1.5 * width, v));
    // Far away, where a cell is smaller than a couple of pixels, its average takes over: the share
    // of the noise above the threshold (v is roughly normal with sigma ~0.145) times the mean
    // opacity of a cell.
    let blur = smoothstep(0.15, 0.7, foot / U.envCellKm);
    let average = 0.75 * (1.0 - smoothstep(-0.3, 0.3, thr + 0.5 * width));
    let low = present * mix(cells, average, blur);
    // Cloud tops: a cell rises over its edge to ~0.6 km and its middle domes up, to ~1.8 km for
    // a thick cell, following the round-topped version of the noise so each cell ends in a
    // rounded mound. Far away, where the cells are averaged away, the tops flatten out.
    let rise = smoothstep(thr, thr + 0.15, v);
    let dome = smoothstep(thr, thr + 0.4, vv.y);
    let top = present * (1.0 - blur) * rise * (ENV_BASE_KM + ENV_DOME_KM * dome);
    return vec2f(low, top);
}

// Opacity of the cirrus at p (0..1).
fn envCirrus(p: vec2f, foot: f32) -> f32 {
    let r = length(p);
    let t = U.time;
    let R = U.cdoRadiusKm;
    // Cirrus: sheets where a large noise is high, made of fibers (noise stretched ~8x along the
    // upper-level wind) in two layers sliding past each other, so the fibers keep changing.
    let dHigh = envDrift(true);
    let ac = dirOr(dHigh, vec2f(0.8660, 0.5));
    let acPerp = vec2f(-ac.y, ac.x);
    // Near the storm the sheets bend around it with the outflow, like the low cloud.
    let pc = envSpiral(p);
    let ph1 = pc - dHigh * 0.001 * t;
    let ph2 = pc - (1.3 * dHigh + 0.8 * acPerp) * 0.001 * t;
    let region = fbm(ph1 / 900.0 + vec2f(U.seed * 1.7, 41.0), 3)
        + 0.3 * gnoise(ph1 / 400.0 + vec2f(t / 120000.0, 3.3));
    // About 8% of the sky at the default amount, 30% at the most.
    let level = 0.26 - 0.19 * U.envCirrus;
    let sheet = smoothstep(level - 0.05, level + 0.1, region);
    // The fibers bend with a large warp, so they curve and fan out rather than run in parallel.
    let bend = 150.0 * vec2f(fbm(ph1 / 350.0 + vec2f(1.1, U.seed), 2), fbm(ph1 / 350.0 + vec2f(7.3, 2.6), 2));
    let pw1 = ph1 + bend;
    let pw2 = ph2 + bend;
    let fa = vec2f(dot(pw1, ac) / 5.0, dot(pw1, acPerp)) / 20.0;
    let fb = vec2f(dot(pw2, ac) / 5.0, dot(pw2, acPerp)) / 14.0 + vec2f(7.7, 2.9);
    let fiberBlur = smoothstep(0.1, 0.5, foot / 20.0);
    let fibers = (1.0 - fiberBlur) * (fbm(fa, 4) + 0.6 * fbm(fb, 3));
    let cirrusPresent = min(U.envCirrus * 10.0, 1.0) * smoothstep(0.6 * R, 1.1 * R, r);
    return cirrusPresent * sheet * clamp(0.3 + 2.2 * fibers, 0.0, 1.0);
}

fn envClouds(p: vec2f, foot: f32) -> Env {
    var e: Env;
    let low = envLow(p, foot);
    e.low = low.x;
    e.lowTop = low.y;
    e.cirrus = envCirrus(p, foot);
    return e;
}

// Gradient (per km) of a value h over the ground from its screen-space derivatives, given those
// of the ground position pKm. Must be called in uniform control flow.
fn groundGradient(pKm: vec2f, h: f32) -> vec2f {
    let px = dpdxFine(pKm);
    let py = dpdyFine(pKm);
    let hx = dpdxFine(h);
    let hy = dpdyFine(h);
    let det = px.x * py.y - px.y * py.x;
    let g = vec2f(py.y * hx - px.y * hy, px.x * hy - py.x * hx) / select(det, 1.0, abs(det) < 1e-12);
    return select(g, vec2f(0.0), abs(det) < 1e-12);
}

// Shades a point of the ground plane or of the cloud field: the environment first (with the
// derivatives it needs, in uniform control flow), then the storm on top.
fn shadePoint(pKm: vec2f) -> vec3f {
    let foot = max(length(dpdxFine(pKm)), length(dpdyFine(pKm)));
    let env = envClouds(pKm, foot);
    let grad = groundGradient(pKm, env.lowTop);
    return cloudColor(pKm, env, grad);
}

const OCEAN_COLOR: vec3f = vec3f(0.02, 0.11, 0.26);
// In infrared the cleared eye is the warmest, darkest spot of the storm (Dvorak's warm eye): its
// floor of low cloud and sea shows as dark warm grey rather than as open ocean.
const EYE_COLOR: vec3f = vec3f(0.13, 0.125, 0.115);
// Low cloud around the storm (cumulus, stratocumulus) and thin cirrus.
const ENV_LOW_COLOR: vec3f = vec3f(0.52, 0.56, 0.62);
const ENV_CIRRUS_COLOR: vec3f = vec3f(0.82, 0.85, 0.9);

// Color of the cloud field at a point of the storm frame (km). Shading is per pixel from the full
// height texture in both views, so in the tilted view a steep wall takes many pixels on screen
// while its shading barely changes: the streaked cliffs of the reference.
fn cloudColor(pKm: vec2f, env: Env, envGrad: vec2f) -> vec3f {
    let uv = pKm / U.domainKm + 0.5;
    let texelUV = 1.0 / U.texSize;
    let texelKm = U.domainKm / U.texSize;
    let h = heightAt(uv);
    let hx = (heightAt(uv + vec2f(texelUV, 0.0)) - heightAt(uv - vec2f(texelUV, 0.0))) / (2.0 * texelKm);
    let hy = (heightAt(uv + vec2f(0.0, texelUV)) - heightAt(uv - vec2f(0.0, texelUV))) / (2.0 * texelKm);
    let n = normalize(vec3f(-U.exaggeration * hx, -U.exaggeration * hy, 1.0));

    // Sun direction: azimuth measured clockwise from screen-up.
    let el = radians(clamp(U.sunElevDeg, 1.0, 89.0));
    let az = radians(U.sunAzimDeg);
    let L = vec3f(sin(az) * cos(el), cos(az) * cos(el), sin(el));
    let lambert = max(dot(n, L), 0.0);
    let shade = 0.55 + 0.25 * clamp(lambert / max(sin(el), 0.05), 0.0, 1.8);

    // Height-field shadows: march toward the sun with growing steps.
    var vis = 1.0;
    if (U.shadows > 0.5) {
        let dir = normalize(L.xy);
        let rise = tan(el) / U.exaggeration;
        var dist = 1.5 * texelKm;
        for (var i = 0; i < 24; i++) {
            let hq = heightAt((pKm + dir * dist) / U.domainKm + 0.5);
            vis = min(vis, clamp(1.0 - (hq - (h + dist * rise)) * 1.5, 0.0, 1.0));
            dist *= 1.3;
        }
    }

    // Brightness temperature from height, inverting Algodon et al. (2025) eq. 1:
    // height_km = -0.1933 * BT + 57.405. Displayed like enhanced infrared imagery: cold (high) =
    // white, with a curve that keeps the whole high-cloud shield bright.
    let bt = (57.405 - h) / 0.1933;
    let cold = clamp((298.0 - bt) / 95.0, 0.0, 1.0);
    let ir = 1.0 - exp(-pow(2.6 * cold, 1.5));
    let shadow = mix(1.0, vis, 0.45);
    let light = mix(1.0, shade * shadow, U.reliefMix);

    // The infrared brightness doubles as cloud cover: white lit cloud over a blue ocean, which
    // shows through where the cloud is low and thin and is darkened by cloud shadows. Inside
    // the eye (g = eyewall mask from the compose pass) the floor is warm grey instead.
    // Outside the simulated square there is no eye: the mask reads 1 there.
    let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
    let wall = select(1.0, textureSampleLevel(heightTex, heightSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).g, inside);
    // The environment below the storm: grey low cloud lit as relief from its own slopes, and
    // thin white cirrus over it.
    let nEnv = normalize(vec3f(-0.5 * U.exaggeration * envGrad, 1.0));
    let envLit = 0.8 + 0.2 * clamp(dot(nEnv, L) / max(sin(el), 0.05), 0.0, 1.8);
    var ground = mix(OCEAN_COLOR, ENV_LOW_COLOR * mix(1.0, envLit, U.reliefMix), 0.8 * env.low);
    ground = mix(ground, ENV_CIRRUS_COLOR, 0.6 * env.cirrus);
    let floorColor = mix(ground, EYE_COLOR, (1.0 - wall) * U.eyeClear);
    let surface = floorColor * mix(1.0, shadow, U.reliefMix);
    var c = mix(surface, vec3f(light), ir);

    // Debug views: orange where convective activity drives the cell texture; cyan where the
    // cirrus is fresh and drawn smooth.
    if (U.viewMode > 1.5) {
        let fields = textureSampleLevel(heightTex, heightSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0);
        if (U.viewMode > 2.5) {
            c = mix(c, vec3f(0.1, 0.8, 1.0), 0.75 * fields.a);
        } else {
            c = mix(c, vec3f(1.0, 0.45, 0.1), 0.75 * fields.b);
        }
    }
    return clamp(c, vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs(in: VSOut) -> @location(0) vec4f {
    // Screen -> km in the storm frame (+y is up on screen).
    let ndc = in.uv * 2.0 - 1.0;
    let pKm = vec2f(ndc.x * U.aspect, ndc.y) * U.viewHalfKm + vec2f(U.viewCenterX, U.viewCenterY);
    if (U.viewMode > 0.5 && U.viewMode < 1.5) {
        return vec4f(windDebug(pKm), 1.0);
    }
    return vec4f(shadePoint(pKm), 1.0);
}

// ---------------------------------------------------------------- tilted 3D relief view

const FOV_DEG: f32 = 30.0;      // vertical field of view
const LOOK_AT_KM: f32 = 12.0;   // the camera aims at this cloud-top height above the view center

struct MeshOut {
    @builtin(position) pos: vec4f,
    @location(0) pKm: vec2f,
};

// Perspective camera orbiting the view center (the storm center unless panned). It looks toward U.viewHeadingDeg (clockwise from
// screen-up, i.e. the top of the screen in the top-down view), tilted U.tiltDeg away from straight
// down, and sits far enough away that the view is U.viewHalfKm tall at the aim point, like the
// top-down view. World frame: x, y in km as in the storm frame, z = height x exaggeration (km).
struct Camera {
    eye: vec3f,
    fwd: vec3f,
    right: vec3f,
    up: vec3f,
    tanHalf: f32,
    dist: f32,
};

fn camera() -> Camera {
    let tilt = radians(U.tiltDeg);
    let heading = radians(U.viewHeadingDeg);
    let ahead = vec2f(sin(heading), cos(heading));
    var c: Camera;
    c.right = vec3f(cos(heading), -sin(heading), 0.0);
    c.fwd = vec3f(sin(tilt) * ahead, -cos(tilt));
    c.up = vec3f(cos(tilt) * ahead, sin(tilt));
    c.tanHalf = tan(radians(0.5 * FOV_DEG));
    c.dist = U.viewHalfKm / c.tanHalf;
    c.eye = vec3f(U.viewCenterX, U.viewCenterY, LOOK_AT_KM * U.exaggeration) - c.dist * c.fwd;
    return c;
}

fn projectToClip(world: vec3f) -> vec4f {
    let c = camera();
    let rel = world - c.eye;
    let depth = dot(rel, c.fwd);
    let near = 0.05 * c.dist;
    let far = 20.0 * c.dist + 2.0 * U.domainKm;   // far enough for the ground out to the horizon
    return vec4f(
        dot(rel, c.right) / (c.tanHalf * U.aspect),
        dot(rel, c.up) / c.tanHalf,
        (depth - near) * far / (far - near),
        depth);
}

// Ground under the relief mesh, out to the horizon, with the low clouds around the storm standing
// on it: a projected grid (Johanson 2004). A grid laid out on the screen, a little larger than it,
// is cast along the view rays down to sea level, so its vertices are dense near the camera and
// sparse toward the horizon, and each vertex is lifted to the cloud top there. Cells smaller than
// the grid's spacing are averaged away (envLow flattens them), so the geometry never aliases. The
// mesh then covers it with depth; where the mesh lies flat on the sea the two give the same color,
// so the edge of the simulated square does not show. The tilt stays below 90 degrees minus half
// the field of view, so every ray reaches the sea.
const GROUND_GRID: vec2u = vec2u(480u, 300u);   // must match GROUND_GRID in main.ts
const GROUND_NDC_X: vec2f = vec2f(-1.08, 1.08);
const GROUND_NDC_Y: vec2f = vec2f(-1.2, 1.05);  // extra room below: lifted ground moves up on screen

@vertex
fn vsGround(@builtin(vertex_index) vi: u32) -> MeshOut {
    let cell = vi / 6u;
    var corners = array<vec2u, 6>(vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
                                  vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u));
    let ij = vec2u(cell % (GROUND_GRID.x - 1u), cell / (GROUND_GRID.x - 1u)) + corners[vi % 6u];
    let f = vec2f(ij) / vec2f(GROUND_GRID - 1u);
    let ndc = vec2f(mix(GROUND_NDC_X.x, GROUND_NDC_X.y, f.x), mix(GROUND_NDC_Y.x, GROUND_NDC_Y.y, f.y));
    let c = camera();
    let dir = c.fwd + ndc.x * c.tanHalf * U.aspect * c.right + ndc.y * c.tanHalf * c.up;
    let t = c.eye.z / max(-dir.z, 1e-4);
    let pKm = c.eye.xy + t * dir.xy;
    // Size of one grid cell on the ground (km), stretched where the view grazes the sea.
    let len = length(dir);
    let spacing = c.tanHalf * max((GROUND_NDC_X.y - GROUND_NDC_X.x) * U.aspect / f32(GROUND_GRID.x - 1u),
                                  (GROUND_NDC_Y.y - GROUND_NDC_Y.x) / f32(GROUND_GRID.y - 1u));
    let foot = t * spacing / max(-dir.z / len, 0.05);
    let top = envLow(pKm, foot).y;
    var o: MeshOut;
    o.pos = projectToClip(vec3f(pKm, top * U.exaggeration));
    o.pKm = pKm;
    return o;
}

// A grid of U.meshSize^2 vertices over the whole simulated domain, two triangles per cell, made
// from the vertex index alone (no vertex buffers), and displaced by the height field.
@vertex
fn vsMesh(@builtin(vertex_index) vi: u32) -> MeshOut {
    let n = u32(U.meshSize);
    let cell = vi / 6u;
    var corners = array<vec2u, 6>(vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
                                  vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u));
    let ij = vec2u(cell % (n - 1u), cell / (n - 1u)) + corners[vi % 6u];
    let uv = vec2f(ij) / f32(n - 1u);
    let pKm = (uv - 0.5) * U.domainKm;
    var o: MeshOut;
    o.pos = projectToClip(vec3f(pKm, heightAt(uv) * U.exaggeration));
    o.pKm = pKm;
    return o;
}

@fragment
fn fsMesh(in: MeshOut) -> @location(0) vec4f {
    return vec4f(shadePoint(in.pKm), 1.0);
}
