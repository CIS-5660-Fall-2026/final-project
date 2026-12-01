// One fixed tick of the coarse cloud simulation: semi-Lagrangian advection of the cloud-top
// height field (km) by the cloud-top wind (Harris 2004), then sources and sinks.
// Texel: r = cloud-top height of the deck (km), g = freshness of the cirrus (0..1),
//        b = convective activity (0..1), a = overshooting-top height above the deck (km).

@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var srcSampler: sampler;
@group(0) @binding(3) var dstTex: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<storage, read> bursts: array<Burst, MAX_BURSTS>;

const SIM_SIZE: f32 = 512.0;        // must match SIM_SIZE in main.ts
const WALL_TAU: f32 = 600.0;        // eyewall fill time (s)
const BAND_TAU: f32 = 1500.0;       // rainband fill time (s)
const EYE_TAU: f32 = 600.0;         // eye clearing time (s)
const BURST_TAU: f32 = 300.0;       // time for an overshooting updraft to lift the cloud top (s)
const COLLAPSE_TAU: f32 = 2400.0;   // time for an overshoot to sink back onto the deck (s)
const CONV_RISE: f32 = 900.0;       // time for convective activity to build up to its source's strength (s)
const CONV_FADE: f32 = 5400.0;      // time for convective cloud to turn stratiform once it leaves its source (s)
const FRESH_RISE: f32 = 600.0;      // time for a convective source to cover the deck with fresh cirrus (s)
const PULSE_PERIOD: f32 = 32400.0;  // period of the slow swing of the eyewall between vigorous and quiet (s)

// Noise that changes over time: two layers sliding across each other. Roughly in [-1, 1].
fn evolving(q: vec2f, t: f32) -> f32 {
    return gnoise(q + vec2f(t, 0.37 * t)) + 0.6 * gnoise(q * 1.7 + vec2f(31.4 - 0.61 * t, t));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
    let size = u32(SIM_SIZE);
    if (gid.x >= size || gid.y >= size) {
        return;
    }
    let dt = U.simDt;
    let uv = (vec2f(gid.xy) + 0.5) / SIM_SIZE;
    let p = (uv - 0.5) * U.domainKm;
    let r = length(p);
    let theta = atan2(p.y, p.x);
    let rmax = U.rmaxKm;
    let rEye = rmax * U.eyeRatio;
    let seedOff = vec2f(U.seed * 7.3, U.seed * -3.9);

    // Advection. Trace back along the flow: an exact rotation for the swirl (a straight-line
    // step would spiral outward near the eye), a radial step for the outflow, then a straight
    // step for the shear and turbulence.
    let w = windPolar(p);
    let ang = w.x / (max(r, 0.05) * 1000.0) * dt;
    let r0 = max(r - w.y * dt / 1000.0, 0.0);
    let p0 = rot2(p, -ang) * (r0 / max(r, 1e-3)) - extraWind(p, TURB_OCTAVES) * dt / 1000.0;
    // Under shear, deep convection gathers downshear-left: the eyewall and band sources work
    // harder there and tower higher, and less on the opposite side.
    let sw = shearWeight(p);
    let prev = textureSampleLevel(srcTex, srcSampler, p0 / U.domainKm + 0.5, 0.0);
    var h = prev.r;
    var fresh = prev.g;
    var conv = prev.b;
    var over = prev.a;

    // Sink: gradual decay. Thin, low cloud evaporates somewhat faster, so it does not linger
    // as a haze far from the storm.
    let thin = 1.0 - smoothstep(0.5, 2.5, h);
    h *= exp(-dt / U.cloudLife * (1.0 + 3.0 * thin));

    // Source: eyewall. A ring at Rmax pushes cloud up to the tropopause; the top height varies
    // around the ring and in time, and the outflow winds those variations into spirals.
    let ring = sw * exp(-pow((r - rmax) / (0.45 * rmax), 2.0));
    let qe = rot2(p, -0.5 * omega(rmax) * spinTime(rmax, U.time)) / (0.9 * rmax) + seedOff;
    let wallTop = min(TROPOPAUSE_KM - 1.5 + 3.0 * evolving(qe, U.time / 5400.0) + 1.5 * (sw - 1.0),
        TROPOPAUSE_KM + 1.0);
    h += (1.0 - exp(-dt / WALL_TAU * ring)) * max(wallTop - h, 0.0);

    // Source: rainbands on a logarithmic spiral with pitch angle alpha (Dvorak 1984). The spiral
    // stays roughly fixed relative to the storm (Houze's principal band) while convective cells
    // travel along it.
    let R = shieldRadius(p);
    let tanA = tan(radians(U.bandPitchDeg));
    let spiral = theta + hemi() * log(max(r, 1.0) / rmax) / tanA;
    let bandWarp = fbm(p / 220.0 + seedOff, 3);
    let wave = 0.5 + 0.5 * cos(round(U.bandCount) * spiral + 2.2 * bandWarp);
    let envelope = smoothstep(1.5 * rmax, 3.5 * rmax, r) * (1.0 - smoothstep(0.6 * R, 1.0 * R, r));
    let band = pow(wave, 3.0) * envelope;
    let qc = rot2(p, -omega(6.0 * rmax) * spinTime(6.0 * rmax, U.time)) / 40.0 + seedOff;
    let cells = evolving(qc, U.time / 7200.0);
    let bandTop = 11.5 + 4.5 * cells;
    let bandSrc = U.bandStrength * sw * band * smoothstep(-0.3, 0.4, cells);
    h += (1.0 - exp(-dt / BAND_TAU * bandSrc)) * max(bandTop - h, 0.0);

    // Overshooting tops (bursts.ts). The overshoot is kept as a height above the deck, not as an
    // absolute height: the deck sits well below the tropopause away from the eyewall, so a fixed
    // target would stand there as a cliff kilometres tall. It is carried and sheared by the same
    // flow as the deck.
    //  Sink: an overshooting top is colder and heavier than the air around it, so it keeps
    //  sinking back onto the deck and is gone soon after its updraft stops.
    over *= exp(-dt / COLLAPSE_TAU);
    //  Source: while its updraft lasts, each burst pushes the overshoot over it up. Bursts over
    //  clear air or thin cloud do nothing.
    let deep = smoothstep(4.0, 10.0, h);
    var burstSrc = 0.0;
    for (var i = 0u; i < min(u32(U.burstCount), MAX_BURSTS); i++) {
        let b = bursts[i];
        let rb = U.burstSizeKm * b.size;
        let d = distance(p, b.center);
        if (b.age >= b.life || d > 2.5 * rb) {
            continue;
        }
        let m = deep * burstEnvelope(b) * exp(-(d * d) / (rb * rb));
        over += (1.0 - exp(-dt / BURST_TAU * m)) * max(U.overshootKm * b.strength - over, 0.0);
        burstSrc = max(burstSrc, m);
    }

    // Freshness of the cirrus. Vigorous convection pumps out a thick, smooth, bright canopy; as it
    // ages downstream it breaks up into plates, cells and terraces, and the compose pass draws
    // the streaked texture weaker where the cirrus is fresh. The eyewall works in pulses: patches
    // of it flare up for a few hours (noise turning with the eyewall) on top of a slow swing
    // between vigorous and quiet phases. The flow winds each pulse into a smooth spiral arm, a
    // strong phase fills the whole central disk, and between pulses the core turns rough, so
    // smooth and rough regions come and go as in the reference.
    // It ages with time, and fast once it has spread past U.freshRadiusKm, so the smooth canopy
    // stops there (along its spiral arms, not on a drawn circle). When the outflow would need
    // longer than the set life to carry it that far, the aging slows down to match, so the
    // radius always takes effect.
    let reachTime = max(U.freshRadiusKm - 1.3 * rmax, 0.0) * 1000.0 / max(0.7 * U.outflowSpeed, 1.0);
    let freshLife = max(max(U.freshLife, reachTime / 1.2), 60.0);
    let beyond = smoothstep(0.8 * U.freshRadiusKm, 1.2 * U.freshRadiusKm, r);
    fresh *= exp(-dt / freshLife * (1.0 + 8.0 * beyond));
    let swing = sin(2.0 * PI * U.time / PULSE_PERIOD + 1.7 * U.seed);
    let wallPulse = smoothstep(-0.2, 0.4, 0.9 * evolving(0.3 * qe + vec2f(3.1, 7.7), U.time / 10800.0) + 0.7 * swing);
    // The eyewall's anvil comes out over its whole outflow layer, about 1-2 Rmax.
    let anvil = sw * exp(-pow((r - 1.3 * rmax) / (0.8 * rmax), 2.0));
    fresh += (1.0 - exp(-dt / FRESH_RISE * anvil)) * max(wallPulse - fresh, 0.0);
    // Rainbands add a little (their cloud is mostly lumpy and plated); overshooting tops spread
    // their own fresh anvils.
    fresh += (1.0 - exp(-dt / FRESH_RISE * min(bandSrc, 1.0))) * max(0.25 - fresh, 0.0);
    fresh = max(fresh, burstSrc);

    // Convective activity: builds up to the strength of the rainband and burst sources working
    // right now, moves with the cloud, and fades as the cloud spreads downstream and turns
    // stratiform (Houze 2010 §8a). The compose pass draws lumpy cells where it is high, so the
    // bands come out lumpy and the canopy beyond them smooth. The eyewall counts for little:
    // the dense cloud around the eye is smooth in the reference.
    conv *= exp(-dt / CONV_FADE);
    let convSrc = max(max(0.3 * ring, min(bandSrc, 1.0)), burstSrc);
    conv += (1.0 - exp(-dt / CONV_RISE)) * max(convSrc - conv, 0.0);

    // Sink: eye clearing. Sinking air inside the eyewall evaporates the cloud down to the eye
    // floor, inside the (possibly polygonal) eye.
    let eye = 1.0 - smoothstep(-0.3 * rEye, 0.1 * rEye, eyeDistance(p, rEye));
    let clear = (1.0 - exp(-dt / EYE_TAU)) * eye * U.eyeClear;
    h = mix(h, min(h, EYE_FLOOR_KM), clear);
    over *= 1.0 - clear;
    conv *= 1.0 - clear;
    fresh *= 1.0 - clear;

    textureStore(dstTex, gid.xy, vec4f(max(h, 0.0), clamp(fresh, 0.0, 1.0), clamp(conv, 0.0, 1.0), max(over, 0.0)));
}
