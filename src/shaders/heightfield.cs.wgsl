// Composes the cloud-top height field H(x, y) in km: the coarse simulated field, upsampled, plus
// fine detail that moves with the flow.
// Output texel: r = height (km), g = eyewall mask, b = convective activity, a = cirrus freshness
// (b and a for the debug views).

@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var simTex: texture_2d<f32>;
@group(0) @binding(2) var simSampler: sampler;
@group(0) @binding(3) var outTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<storage, read> bursts: array<Burst, MAX_BURSTS>;

// Longest flow-map reset period (storm s), used where the flow barely shears.
const FLOW_PERIOD_MAX: f32 = 10800.0;
const FLOW_LEVELS_MAX: f32 = 7.0;
// Most shear (tangential offset per unit radius) the motion may add to the detail before a reset.
const FLOW_SHEAR_MAX: f32 = 1.5;
// Swirl speed (m/s) below which the streaks stop following the turbulent streamlines; keeps the
// shift finite where the outflow turns from cyclonic to anticyclonic and the swirl passes zero.
const STREAM_V0: f32 = 4.0;

// Tangent of the angle between the streaks and circles around the eye, at radius rKm, positive
// for a spiral that winds outward counter-clockwise. The arcs of the canopy trail the rotation like
// the rainbands, wound up by the faster spin near the center: in the reference they cross circles
// at about 15 degrees near the eyewall, opening to about 30 degrees 250 km out, which also turns
// the feathery outer edge clockwise (northern hemisphere).
fn streakTan(rKm: f32) -> f32 {
    let open = pow(max(rKm / U.rmaxKm, 1.0), 0.4);
    return -hemi() * min(tan(radians(U.streakPitchDeg)) * open, 1.2);
}

// Cloud texture streaked along the flow, roughly in [-1, 1].
//
// The noise lives in log-polar coordinates (angle, ln r), where a lattice cell is a patch that
// is `streak` times longer along the streaks than across them. Such a cell grows with radius, so
// the lattice is refined by a factor of two every time the radius doubles and the two nearest
// refinements are blended; streaks therefore stay about `detailScaleKm` wide at every radius.
// The streaks lie on log spirals, ln r = tan(pitch) * angle + c: the noise's y slides by `shift`
// cells per turn, a whole (even) number so the pattern still closes up around the eye.
//
//   angleTurns: angle around the eye in turns, already shifted by the flow
//   rKm:        radius
//   offset:     decorrelates one flow-map layer from the next
fn streakPattern(angleTurns: f32, rKm: f32, offset: vec2f) -> f32 {
    let lod = log2(rKm / U.detailScaleKm);
    let lod0 = floor(lod);
    let lodMix = lod - lod0;
    let texelKm = U.domainKm / U.texSize;
    var acc = 0.0;
    var norm = 0.0;
    for (var i = 0; i < 2; i++) {
        let lv = lod0 + f32(i);
        let cells = exp2(lv);                                      // lattice cells per unit ln r
        let around = max(i32(round(2.0 * PI * cells / max(U.streak, 0.25))), 3);   // cells per turn
        let half = i32(round(PI * cells * streakTan(U.detailScaleKm * cells)));
        let shift = 2 * half;
        let q = vec2f(angleTurns * f32(around), log(rKm) * cells - f32(shift) * angleTurns)
            + offset + vec2f(0.0, 37.0 * lv);
        let warp = 0.6 * gnoiseHelix(q * vec2f(1.0, 0.5) + vec2f(5.3, 2.9), around, half);
        // fBm whose octaves fade out before they get finer than the height texture can hold.
        let qw = q + vec2f(0.5 * warp, warp);
        var n = 0.0;
        var amp = 0.5;
        var freq = 1;
        for (var o = 0; o < 4; o++) {
            let cellKm = rKm / (cells * f32(freq));
            let keep = smoothstep(1.6, 3.2, cellKm / texelKm);
            if (keep > 0.0) {
                n += amp * keep * gnoiseHelix(qw * f32(freq) + vec2f(0.0, 19.7 * f32(o)), around * freq, shift * freq);
            }
            amp *= 0.5;
            freq *= 2;
        }
        let w = select(1.0 - lodMix, lodMix, i == 1);
        acc += w * n;
        norm += w * w;
    }
    return 2.6 * acc / sqrt(max(norm, 1e-4));
}

// Detail that moves with the flow.
//  - Two-phase flow map (Vlachos 2010): each layer is rotated by the local angular velocity times
//    its time since reset (spinTime, which follows the swing in spin), shifted by the shear and
//    turbulence wind `extra` (m/s) times its time since reset, and the
//    layers are cross-faded so a reset is never visible. A noise phase offset hides the global pulse.
//  - The reset period halves wherever the rotational shear doubles (Neyret 2003), so the motion
//    never smears the pattern, from the eyewall to the calm outer shield.
//  - The streaks follow the streamlines of the whole flow instead of circles. The radius the
//    pattern is built on is shifted by the turbulent stream function `psiTurb` over the swirl
//    speed, which to first order is constant along the level sets of psi_vortex + psi_turbulence.
fn advectedDetail(p: vec2f, rKm: f32, extra: vec2f, psiTurb: f32) -> f32 {
    let rEye = U.rmaxKm * U.eyeRatio;
    let r = max(rKm, rEye);
    let om = omega(r);
    let vSwirl = hemi() * cloudTopV(r);
    let dr = clamp(psiTurb * vSwirl / (vSwirl * vSwirl + STREAM_V0 * STREAM_V0), -0.35 * r, 0.35 * r);
    let shearRate = abs(r * (omega(r + 2.0) - omega(r - 2.0)) / 4.0);
    let period = min(FLOW_SHEAR_MAX / max(shearRate, 1e-9), FLOW_PERIOD_MAX);
    let level = clamp(log2(FLOW_PERIOD_MAX / period), 0.0, FLOW_LEVELS_MAX);
    let level0 = floor(level);
    let levelMix = level - level0;

    let phaseJitter = 0.35 * fbm(p / 350.0 + vec2f(U.seed), 2);
    var acc = 0.0;
    var norm = 0.0;
    for (var j = 0; j < 2; j++) {
        let lv = level0 + f32(j);
        let per = FLOW_PERIOD_MAX / exp2(lv);
        let wLevel = select(1.0 - levelMix, levelMix, j == 1);
        for (var k = 0; k < 2; k++) {
            let ph = U.time / per + 0.5 * f32(k) + phaseJitter;
            let cycle = floor(ph);
            let fr = ph - cycle;
            let tau = (fr - 0.5) * per;
            let q = p - extra * 0.001 * tau;
            let rq = max(length(q) + dr, rEye);
            let a = atan2(q.y, q.x) - om * spinTime(r, tau);
            let offset = hash22(vec2i(i32(cycle), k + 2 * i32(lv) + 64 * i32(U.seed))) * 64.0;
            let w = wLevel * (1.0 - abs(2.0 * fr - 1.0));
            acc += w * streakPattern(a / (2.0 * PI), rq, offset);
            norm += w * w;
        }
    }
    // Dividing by the root of the summed squared weights keeps the contrast steady through the
    // cross-fade (a plain weighted average of unrelated layers would pulse).
    return acc / sqrt(max(norm, 1e-4));
}

// Overshooting tops and the gravity waves they launch, as cloud-top height (km).
//  x: the top of each burst while its updraft lasts. The coarse field already holds the broad
//     lift (advect.cs.wgsl, alpha channel), which is too blurred at ~3 km per texel to show the
//     lumpy "cauliflower" surface; that surface is added here and turns with the flow. It is a
//     loose cluster of lumps inside a noise-warped outline, so a top reads as rough bumps poking
//     through the cirrus rather than as a round dome.
//  y: rings spreading out from each top at U.ringSpeed (Nyassor et al. 2022), emitted for as long
//     as the updraft lasts, with a cylindrical falloff. Noise around each burst keeps only broken
//     arcs of them, so no full circle ever shows. Off by default (U.ringAmpKm = 0).
fn burstDetail(p: vec2f) -> vec2f {
    var dome = 0.0;
    var rings = 0.0;
    let lam = U.ringLambdaKm;
    let kmPerS = U.ringSpeed * 0.001;
    for (var i = 0u; i < min(u32(U.burstCount), MAX_BURSTS); i++) {
        let b = bursts[i];
        let rel = p - b.center;
        let d = length(rel);

        let rb = U.burstSizeKm * b.size;
        let env = burstEnvelope(b);
        if (env > 0.0 && d < 1.6 * rb) {
            // Outline: the distance is measured in noise-warped coordinates that turn with the
            // burst, so the footprint is a blob of its own shape.
            let local = rot2(rel, -b.spin) / rb;
            let seedOff = vec2f(b.seed, 0.37 * b.seed);
            let warp = vec2f(gnoise(1.3 * local + seedOff), gnoise(1.3 * local + seedOff + vec2f(17.1, 5.3)));
            let dw = length(local + 0.6 * warp);
            let s = max(1.0 - dw * dw, 0.0);
            // Surface: cauliflower lumps with gaps between them.
            let lumps = cauliflower(local / 0.3 + seedOff);
            dome += env * b.strength * s * s * smoothstep(0.15, 0.75, lumps);
        }

        let front = kmPerS * b.age;
        let tail = kmPerS * max(b.age - b.life, 0.0);
        if (U.ringAmpKm > 0.0 && d < front && d > tail && d < RING_RANGE_KM) {
            let packet = smoothstep(0.0, 0.5 * lam, front - d) * smoothstep(0.0, 0.5 * lam, d - tail);
            let fade = (1.0 - smoothstep(0.5 * RING_RANGE_KM, RING_RANGE_KM, d)) * inverseSqrt(1.0 + d / lam);
            // Noise on a circle around the burst (no seam), drifting outward with the packet.
            let dir = rel / max(d, 1e-3);
            let arcs = smoothstep(0.05, 0.35, gnoise(1.6 * dir + vec2f(1.7 * b.seed, d / (4.0 * lam))));
            rings += b.strength * packet * fade * arcs * sin(2.0 * PI * (d - front) / lam);
        }
    }
    return vec2f(dome, rings);
}

// Life of one phase of the convective cell texture (storm s), about the life of a convective cell.
const CELL_PERIOD: f32 = 2400.0;

// Convective "cauliflower" cells, roughly in [-0.6, 0.6], carried around the storm by a
// two-phase flow map (Vlachos 2010) like the streaks. One phase lasts about a cell's lifetime:
// long enough for the fast inner flow to shear the cells into short arcs, too short to smear them.
fn convectiveCells(p: vec2f, rKm: f32, extra: vec2f) -> f32 {
    let rc = max(rKm, U.rmaxKm * U.eyeRatio);
    let om = omega(rc);
    let phaseJitter = 0.35 * fbm(p / 350.0 + vec2f(U.seed, 4.1), 2);
    var acc = 0.0;
    var norm = 0.0;
    for (var k = 0; k < 2; k++) {
        let ph = U.time / CELL_PERIOD + 0.5 * f32(k) + phaseJitter;
        let cycle = floor(ph);
        let fr = ph - cycle;
        let offset = hash22(vec2i(i32(cycle), k + 7 + 64 * i32(U.seed))) * 97.0;
        let tau = (fr - 0.5) * CELL_PERIOD;
        let q = rot2(p - extra * 0.001 * tau, -om * spinTime(rc, tau)) / U.cellSizeKm + offset;
        let w = 1.0 - abs(2.0 * fr - 1.0);
        acc += w * (cauliflower(q) - 0.4);
        norm += w * w;
    }
    return acc / sqrt(max(norm, 1e-4));
}

// Transverse cirrus bands (Knox et al. 2010), roughly in [-1, 1]: ripples in the outer canopy
// whose crests lie across the upper-level outflow. Built as a sparse convolution of short wave
// trains (Gabor style): every cell of a jittered grid holds a train with crests perpendicular to
// the wind at that cell, travelling downstream at the wind speed there. The ripples therefore
// drift with the outflow without ever smearing, and their crests turn as the outflow turns.
fn transverseBands(p: vec2f) -> f32 {
    let lam = U.cirrusLambdaKm;
    let cell = 2.5 * lam;
    let i = vec2i(floor(p / cell));
    var acc = 0.0;
    var norm = 0.0;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let id = i + vec2i(x, y);
            let rnd = hash22(id + vec2i(131 * i32(U.seed), 977));
            let c = (vec2f(id) + 0.2 + 0.6 * rnd) * cell;
            let rc = max(length(c), 1e-3);
            let er = c / rc;
            // Wind at the cell center: the mean shield radius instead of the noisy one, and only
            // the largest turbulent eddies, to keep this cheap.
            let wind = hemi() * cloudTopV(rc) * vec2f(-er.y, er.x) + radialVR(rc, U.cdoRadiusKm) * er
                + extraWind(c, 1);
            let speed = length(wind);
            // Each train gets its own wavelength and a slightly different crest angle, so the
            // bands do not line up like the teeth of a comb.
            let dir = rot2(select(er, wind / speed, speed > 1e-3), 0.5 * (rnd.x - 0.5));
            let lamCell = lam * (0.7 + 0.6 * rnd.x);
            let rel = p - c;
            let along = dot(rel, dir) / cell;
            let across = dot(rel, vec2f(-dir.y, dir.x)) / cell;
            // Windows are longer across the flow than along it, so the crests read as lines.
            let w = exp(-3.0 * along * along - 1.4 * across * across);
            let drift = fract(speed * 0.001 * U.time / lamCell);
            acc += w * sin(2.0 * PI * (dot(rel, dir) / lamCell - drift + rnd.y));
            norm += w * w;
        }
    }
    return acc / sqrt(max(norm, 1e-4));
}

// Low cloud on the eye floor swirling around each mesovortex (km): two-armed spirals, like the
// swirls seen inside the eye of Hurricane Isabel (2003). Zero away from the vortices.
fn mesovortexSwirls(p: vec2f, rEye: f32) -> f32 {
    if (U.eyePolygon <= 0.0 || U.mesoVortexMs <= 0.0) {
        return 0.0;
    }
    let rc = mesovortexCore();
    let spin = 3.0 * eyeTurn();
    var top = 0.0;
    for (var k = 0; k < i32(eyeCorners()); k++) {
        let d = p - mesovortexCenter(k, rEye);
        let dist = max(length(d), 1e-3);
        let arms = 0.5 + 0.5 * cos(2.0 * (atan2(d.y, d.x) - spin) - hemi() * 2.5 * log(dist / rc));
        top = max(top, arms * exp(-(dist * dist) / (3.2 * rc * rc)));
    }
    return (EYE_FLOOR_KM + 1.6 * U.eyePolygon) * top;
}

// The simulated square ends at +-domainKm/2, and beyond it the views show the clouds of the
// environment (render.wgsl), which a wide window or a zoomed-out view can reach. A large storm's
// canopy can spread past that edge, so the cloud fades out before it, along a ragged circle (a
// canopy edge is roundish, a square would show), never in a straight cut.
fn domainFade(p: vec2f) -> f32 {
    let d = length(p) / (0.5 * U.domainKm);   // 1 at the middle of each side
    if (d < 0.55) {
        return 1.0;
    }
    let ragged = 0.08 * fbm(p / 120.0 + vec2f(U.seed * 2.1, 7.7), 3);
    return 1.0 - smoothstep(0.68, 0.97, d + ragged);
}

// Flattens x into steps of the given height with short ramps between them: flat plates of cloud
// separated by small scarps, like the layered cirrus deck in the reference.
fn terraced(x: f32, stepSize: f32) -> f32 {
    let t = x / stepSize;
    let i = floor(t);
    return (i + smoothstep(0.15, 0.85, t - i)) * stepSize;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
    let size = u32(U.texSize);
    if (gid.x >= size || gid.y >= size) {
        return;
    }

    let uv = (vec2f(gid.xy) + 0.5) / U.texSize;
    let p = (uv - 0.5) * U.domainKm;
    let r = length(p);
    let theta = atan2(p.y, p.x);
    let rmax = U.rmaxKm;

    // Shear and turbulence carry the detail along with the cloud.
    let turb = turbulence(p, TURB_OCTAVES);
    let extra = shearWind(r) + turb.yz;
    let base = 0.45 * advectedDetail(p, r, extra, turb.x);

    // Eye and eyewall. A little angular noise keeps the eye from being a perfect circle.
    let wobble = 1.0 + 0.06 * gnoise(vec2f(cos(theta), sin(theta)) * 2.0 + vec2f(U.time * 2e-4, U.seed));
    let rEye = rmax * U.eyeRatio * wobble;
    // Distance outside the eye, which may be a polygon with a mesovortex at each corner.
    let dEye = eyeDistance(p, rEye);
    // The cloud top falls from the deck to the eye floor across the sloping face of the eyewall,
    // the "stadium" of Houze (2010), not in a vertical cut. The face is an S-curve with a long,
    // rounded lip that bends over gently from the deck and a foot that rounds into the floor, so
    // the eye reads as a soft-edged bowl shading from white through grey to dark, not a shaft.
    let face = clamp(dEye / max(U.eyeWallKm, 1.0), 0.0, 1.0);
    let wall = smoothstep(0.0, 1.0, 1.0 - pow(1.0 - face, 1.5));

    // Coarse simulated cloud field: r = deck height, b = convective activity, a = overshoot.
    let sim = textureSampleLevel(simTex, simSampler, uv, 0.0);
    let hRaw = sim.r;
    let convAct = sim.b;

    // Transverse cirrus bands, in patches across the outer canopy where the outflow has spread
    // the cloud out.
    let outer = smoothstep(0.3 * U.cdoRadiusKm, 0.65 * U.cdoRadiusKm, r);
    var cirrus = 0.0;
    if (outer > 0.0 && U.cirrusAmpKm > 0.0 && hRaw > 0.5) {
        let patches = smoothstep(0.0, 0.4, gnoise(p / 200.0 + vec2f(2.7, U.seed * 3.3)));
        cirrus = outer * patches * transverseBands(p);
    }

    // Toward the outside the cloud gets thinner and is broken up gradually by the streaked detail
    // and the transverse bands, so the shield feathers away with no outline. The eye is re-cut
    // here so its edge stays sharper than the simulation grid.
    let hSim = hRaw * smoothstep(1.0, 9.0, hRaw + 5.0 * base + 4.0 * U.cirrusAmpKm * cirrus);
    let eyeFloor = max(min(hSim, EYE_FLOOR_KM), mesovortexSwirls(p, rmax * U.eyeRatio));
    let hCore = mix(mix(hSim, eyeFloor, U.eyeClear), hSim, wall);

    // Low cloud over the ocean, shaped by the storm: it uses the same wind-carried, streaked
    // pattern as the cloud deck, gathered into broad spiral lines that wind in toward the eye
    // and turn slowly with the circulation.
    let lowTan = tan(radians(U.bandPitchDeg + 8.0));
    let lowSpiral = theta + hemi() * (log(max(r, 1.0) / rmax) / lowTan - 2.0e-5 * U.time);
    let lowArms = cos(4.0 * lowSpiral + 3.0 * fbm(p / 300.0 + vec2f(U.seed * 5.1, 2.3), 2));
    let hLow = 3.2 * smoothstep(0.0, 0.5, 1.3 * base + 0.3 * lowArms - 0.05);
    var h = max(hCore, hLow);

    // Everything below is texture on the high cloud, kept out of the eye.
    // The eyewall face stays smooth; the texture starts above its lip.
    let highMask = smoothstep(2.5, 7.0, h) * mix(1.0, smoothstep(0.3 * U.eyeWallKm, 1.2 * U.eyeWallKm, dEye), U.eyeClear);

    // Overshooting tops: the smooth, flow-carried lift from the coarse field plus a lumpy dome.
    let burst = burstDetail(p);

    // Convective cells where the coarse field says convection is active: along the rainbands,
    // in the eyewall and under bursts.
    let cellMask = highMask * smoothstep(0.3, 0.8, convAct);
    var cells = 0.0;
    if (cellMask > 0.0 && U.cellStrengthKm > 0.0) {
        cells = convectiveCells(p, r, extra);
    }

    // Streaks on the deck. Convective cloud is lumpy rather than streaked, and an active top
    // stands above it, so the streaks fade over both (over a top only partly, along its lumps).
    let underDeck = (1.0 - 0.5 * clamp(2.0 * burst.x, 0.0, 1.0)) * (1.0 - 0.6 * cellMask);
    // Fresh cirrus is a smooth canopy: weaker streaks and no terraces; aged cirrus is rough.
    // The threshold gives distinct smooth and rough regions rather than a gradual blend.
    let smoothness = U.freshSmooth * smoothstep(0.25, 0.7, sim.g);
    let bump = clamp(2.2 * base, -1.2, 1.2);
    h += U.detailStrength * highMask * underDeck * (1.0 - 0.8 * smoothness)
        * mix(bump, terraced(bump, 0.45), U.terrace * (1.0 - smoothness));

    h += U.cellStrengthKm * cellMask * cells;
    h += highMask * U.cirrusAmpKm * cirrus;
    // The tops, and the gravity waves they launch rippling across the deck.
    h += highMask * (sim.a + 0.4 * U.overshootKm * burst.x + U.ringAmpKm * burst.y);
    h = max(h, 0.0) * domainFade(p);

    // b and a carry the convective activity and the freshness on to the debug views.
    textureStore(outTex, gid.xy, vec4f(h, wall, convAct, sim.g));
}
