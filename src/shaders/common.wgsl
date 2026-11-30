// Shared by every shader module (prepended in shaders.ts).
// Each module declares its own `U` binding; WGSL module-scope declarations are order-independent.

// Must match the packing order in params.ts (packUniforms).
struct Params {
    time: f32,          // storm time (s)
    domainKm: f32,      // side length of the simulated square (km)
    rmaxKm: f32,        // radius of maximum wind (km)
    hollandB: f32,      // Holland profile shape parameter
    deltaPPa: f32,      // central pressure deficit (Pa)
    coriolis: f32,      // Coriolis parameter f (1/s), negative in the southern hemisphere
    outflowTurn: f32,   // 0..1 blend toward angular-momentum-conserving outflow
    eyeRatio: f32,      // eye radius / Rmax
    bandCount: f32,
    bandPitchDeg: f32,
    bandStrength: f32,
    cdoRadiusKm: f32,   // radius of the central dense overcast
    detailScaleKm: f32,
    detailStrength: f32,
    streak: f32,        // length / width of the detail streaks along the flow
    seed: f32,
    sunElevDeg: f32,
    sunAzimDeg: f32,
    exaggeration: f32,
    reliefMix: f32,
    shadows: f32,
    viewHalfKm: f32,
    aspect: f32,
    texSize: f32,
    outflowSpeed: f32,  // peak radial outflow at cloud-top level (m/s)
    cloudLife: f32,     // e-folding decay time of cloud-top height (s)
    simDt: f32,         // fixed simulation tick (storm s)
    viewMode: f32,      // 0 = clouds, 1 = wind, 2 = convective activity, 3 = fresh cirrus (debug views)
    terrace: f32,       // 0..1 blend from smooth detail to flat stepped plates
    burstCount: f32,    // entries of `bursts` in use
    burstSizeKm: f32,   // mean radius of an overshooting top (km)
    overshootKm: f32,   // mean height of an overshooting top above the cloud deck (km)
    ringAmpKm: f32,     // gravity-wave ring amplitude (km)
    ringLambdaKm: f32,  // gravity-wave ring wavelength (km)
    ringSpeed: f32,     // outward speed of the gravity-wave rings (m/s)
    cellSizeKm: f32,    // size of a convective "cauliflower" cell (km)
    cellStrengthKm: f32,// height of the cells where convection is fully active (km)
    cirrusAmpKm: f32,   // amplitude of the transverse cirrus bands (km)
    cirrusLambdaKm: f32,// wavelength of the transverse cirrus bands (km)
    shearMs: f32,       // deep-layer vertical wind shear (m/s)
    shearDirDeg: f32,   // direction the shear vector points (downshear), clockwise from screen-up
    turbMs: f32,        // typical speed of the curl-noise turbulence (m/s)
    turbScaleKm: f32,   // size of the largest turbulent eddies (km)
    tiltDeg: f32,       // 3D relief view: camera tilt away from straight down
    viewHeadingDeg: f32,// 3D relief view: direction the camera looks, clockwise from screen-up
    meshSize: f32,      // 3D relief view: vertices per side of the mesh
    eyeClear: f32,      // 0..1 strength of the eye clearing (0 = cloud-filled center)
    eyeSides: f32,      // corners of the polygonal eye, one mesovortex at each (3..8)
    eyePolygon: f32,    // 0..1 blend from a round eye to the polygon
    mesoVortexMs: f32,  // peak swirl of each mesovortex (m/s)
    streakPitchDeg: f32, // angle of the streak spiral with circles at the eyewall (degrees)
    freshSmooth: f32,   // how much smoother fresh cirrus is than aged cirrus (0..1)
    freshLife: f32,     // time for fresh cirrus to age and break up (s)
    freshRadiusKm: f32, // how far the smooth fresh cirrus spreads from the center (km)
    viewCenterX: f32,   // point the view is centered on, storm frame (km)
    viewCenterY: f32,
    eyeWallKm: f32,     // width of the sloping eyewall face, from the eye floor to the deck (km)
    spinVar: f32,       // relative swing of the swirl speed over time (0 = steady)
    spinPeriod: f32,    // main period of that swing (s)
    envCover: f32,      // 0..1 amount of ordinary low cloud around the storm
    envCirrus: f32,     // 0..1 amount of thin cirrus around the storm
    envCellKm: f32,     // size of a low cloud cell around the storm (km)
    envInfluence: f32,  // 0..2 how strongly the storm's circulation carries the clouds around it
    envReachKm: f32,    // distance beyond the canopy over which that influence fades (km)
    eyeTurb: f32,       // 0..1 how ragged the eye's edge is
    eyeEllipse: f32,    // largest stretch of the eye into an ellipse (aspect ratio - 1)
};

// One overshooting top, written by bursts.ts (BurstField.pack) for every simulation tick and frame.
// The advection and compose passes bind an array of these at binding 4.
struct Burst {
    center: vec2f,      // current position in the storm frame (km); it moves with the cloud-top wind
    age: f32,           // storm seconds since the updraft started
    life: f32,          // duration of the updraft (s); its rings keep spreading afterward
    strength: f32,      // ~0.6..1.4, scales the overshoot height and the ring amplitude
    size: f32,          // ~0.7..1.3, scales U.burstSizeKm
    spin: f32,          // rotation the flow has applied since the start (rad)
    seed: f32,          // offsets the surface texture
};

const TURB_OCTAVES: i32 = 3;           // octaves of curl-noise turbulence in the full wind
const MAX_BURSTS: u32 = 64u;            // must match MAX_BURSTS in bursts.ts
const RING_RANGE_KM: f32 = 150.0;       // rings fade out by here (Nyassor et al. 2022: 120-155 km); must match bursts.ts

const PI: f32 = 3.14159265;
const RHO_AIR: f32 = 1.15;          // kg/m^3
const TROPOPAUSE_KM: f32 = 16.0;
const EYE_FLOOR_KM: f32 = 1.5;

// ---------------------------------------------------------------- hashing & noise

fn pcg2d(vin: vec2u) -> vec2u {
    var v = vin * 1664525u + 1013904223u;
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v = v ^ (v >> vec2u(16u));
    v.x += v.y * 1664525u;
    v.y += v.x * 1664525u;
    v = v ^ (v >> vec2u(16u));
    return v;
}

fn hash22(p: vec2i) -> vec2f {
    return vec2f(pcg2d(bitcast<vec2u>(p))) * (1.0 / 4294967295.0);
}

// Quintic gradient noise, roughly in [-0.7, 0.7].
fn gnoise(p: vec2f) -> f32 {
    let i = vec2i(floor(p));
    let f = fract(p);
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let ga = hash22(i) * 2.0 - 1.0;
    let gb = hash22(i + vec2i(1, 0)) * 2.0 - 1.0;
    let gc = hash22(i + vec2i(0, 1)) * 2.0 - 1.0;
    let gd = hash22(i + vec2i(1, 1)) * 2.0 - 1.0;
    let va = dot(ga, f);
    let vb = dot(gb, f - vec2f(1.0, 0.0));
    let vc = dot(gc, f - vec2f(0.0, 1.0));
    let vd = dot(gd, f - vec2f(1.0, 1.0));
    return mix(mix(va, vb, u.x), mix(vc, vd, u.x), u.y);
}

fn fbm(pin: vec2f, octaves: i32) -> f32 {
    var p = pin;
    var a = 0.5;
    var s = 0.0;
    let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
    for (var i = 0; i < octaves; i++) {
        s += a * gnoise(p);
        p = rot * p * 2.03 + vec2f(17.1, -9.3);
        a *= 0.5;
    }
    return s;
}

// Gradient noise on a helix: it repeats under the shift (period, -shift), so a pattern whose x is
// an angle and whose y slides by `shift` cells per turn closes up with no seam. Lattice points are
// mapped to one canonical turn before hashing.
fn gnoiseHelix(p: vec2f, period: i32, shift: i32) -> f32 {
    let i = vec2i(floor(p));
    let f = fract(p);
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let turn0 = i32(floor(f32(i.x) / f32(period)));
    let turn1 = i32(floor(f32(i.x + 1) / f32(period)));
    let a = vec2i(i.x - turn0 * period, i.y + turn0 * shift);
    let b = vec2i(i.x + 1 - turn1 * period, i.y + turn1 * shift);
    let ga = hash22(a) * 2.0 - 1.0;
    let gb = hash22(b) * 2.0 - 1.0;
    let gc = hash22(a + vec2i(0, 1)) * 2.0 - 1.0;
    let gd = hash22(b + vec2i(0, 1)) * 2.0 - 1.0;
    let va = dot(ga, f);
    let vb = dot(gb, f - vec2f(1.0, 0.0));
    let vc = dot(gc, f - vec2f(0.0, 1.0));
    let vd = dot(gd, f - vec2f(1.0, 1.0));
    return mix(mix(va, vb, u.x), mix(vc, vd, u.x), u.y);
}

// Distance from p to the nearest point of a randomly jittered grid (Worley 1996), in [0, ~1.1].
// One minus it gives round lumps, like the cauliflower tops of deep convection.
fn worley(p: vec2f) -> f32 {
    let i = vec2i(floor(p));
    let f = fract(p);
    var d = 9.0;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let o = vec2i(x, y);
            d = min(d, length(vec2f(o) + hash22(i + o) - f));
        }
    }
    return d;
}

// Cauliflower surface of deep convection, roughly in [0, 1]: round lumps (inverted Worley) with
// smaller lumps on top, domain-warped (Quilez) so they do not sit on a visible grid. Squaring the
// big lumps makes round domes with narrow creases between them.
fn cauliflower(q: vec2f) -> f32 {
    let warp = vec2f(gnoise(0.7 * q + vec2f(3.1, 7.7)), gnoise(0.7 * q + vec2f(11.3, 1.9)));
    let qw = q + 0.6 * warp;
    let big = 1.0 - worley(qw);
    let small = 1.0 - worley(2.4 * qw + vec2f(5.2, 9.1));
    return 0.7 * big * big + 0.3 * small;
}

fn rot2(p: vec2f, a: f32) -> vec2f {
    let c = cos(a);
    let s = sin(a);
    return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

// ---------------------------------------------------------------- vortex

fn hemi() -> f32 {
    return select(-1.0, 1.0, U.coriolis >= 0.0);
}

// Holland (1980) gradient wind speed (m/s) at radius rKm.
fn hollandV(rKm: f32) -> f32 {
    let r = max(rKm, 0.05) * 1000.0;
    let rm = U.rmaxKm * 1000.0;
    let x = min(pow(rm / r, U.hollandB), 80.0);
    let fh = 0.5 * abs(U.coriolis) * r;
    return sqrt(U.hollandB * U.deltaPPa / RHO_AIR * x * exp(-x) + fh * fh) - fh;
}

// Tangential wind at cloud-top level: the Holland core blends outward into air that conserves
// absolute angular momentum M = r v + f r^2 / 2, which turns anticyclonic at large radius (Houze 2010).
fn cloudTopV(rKm: f32) -> f32 {
    let v = hollandV(rKm);
    let r = max(rKm, 0.05) * 1000.0;
    let rm = U.rmaxKm * 1000.0;
    let f = abs(U.coriolis);
    let m0 = 0.5 * (rm * hollandV(U.rmaxKm) + 0.5 * f * rm * rm);
    let vOut = (m0 - 0.5 * f * r * r) / r;
    let w = U.outflowTurn * smoothstep(2.0 * U.rmaxKm, 8.0 * U.rmaxKm, rKm);
    return mix(v, vOut, w);
}

// Angular velocity (rad/s). Positive = counter-clockwise on screen (northern hemisphere cyclonic).
fn omega(rKm: f32) -> f32 {
    return hemi() * cloudTopV(rKm) / (max(rKm, 0.05) * 1000.0);
}

// ---------------------------------------------------------------- spin variation

// A real storm's winds are not steady: they strengthen and weaken over hours as its convection
// waxes and wanes, and a change in the core spreads out through the vortex. The swirl is scaled
// by 1 + U.spinVar * pulse(t - r / SPIN_SPREAD): three sines at unrelated periods around
// U.spinPeriod, so the swing never repeats exactly, each reaching radius r a little later than the
// core. Being sines, the factor has an exact time integral (spinTime), which everything that turns
// with the flow uses in place of the elapsed time, so the detail texture, the eye and the bursts
// speed up and slow down together with the cloud deck.
const SPIN_SPREAD: f32 = 20.0;                  // speed at which a change spreads outward (m/s)
const SPIN_FREQ = vec3f(1.0, 1.71, 0.59);       // frequencies, relative to 1 / U.spinPeriod
const SPIN_AMP = vec3f(0.5, 0.3, 0.2);

fn spinArgs(tLocal: f32) -> vec3f {
    return (2.0 * PI / U.spinPeriod) * SPIN_FREQ * tLocal + U.seed * vec3f(1.3, 2.9, 0.7) + vec3f(0.0, 2.1, 4.4);
}

// Storm time as the swing reaches radius rKm (s).
fn spinLocalTime(rKm: f32) -> f32 {
    return U.time - rKm * 1000.0 / SPIN_SPREAD;
}

// Factor on the swirl at radius rKm right now.
fn spinFactor(rKm: f32) -> f32 {
    return 1.0 + U.spinVar * dot(SPIN_AMP, sin(spinArgs(spinLocalTime(rKm))));
}

// How far (in seconds of steady swirl) the flow at radius rKm has turned during the last tau
// seconds: the integral of spinFactor over [t - tau, t]. Equals tau when U.spinVar = 0.
fn spinTime(rKm: f32, tau: f32) -> f32 {
    let t = spinLocalTime(rKm);
    let w = (2.0 * PI / U.spinPeriod) * SPIN_FREQ;
    return tau + U.spinVar * dot(SPIN_AMP / w, cos(spinArgs(t - tau)) - cos(spinArgs(t)));
}

// ---------------------------------------------------------------- vertical shear

// Unit vector pointing downshear (screen frame, +y up). The heading is clockwise from screen-up.
fn shearDir() -> vec2f {
    let a = radians(U.shearDirDeg);
    return vec2f(sin(a), cos(a));
}

// How lopsided shear makes the storm: 0 without shear, 0.9 at 13.5 m/s and above.
fn shearAsym() -> f32 {
    return clamp(U.shearMs / 15.0, 0.0, 0.9);
}

// Storm-relative environmental wind at cloud-top level from vertical shear (m/s). The storm moves
// with the mid-level flow, so its top sees about half the deep-layer shear. The vortex core holds
// together against it; the canopy outside is blown downshear.
fn shearWind(rKm: f32) -> vec2f {
    return 0.5 * U.shearMs * smoothstep(1.5 * U.rmaxKm, 6.0 * U.rmaxKm, rKm) * shearDir();
}

// Azimuthal weight of deep convection under shear, with mean 1: convection gathers in the
// downshear-left quadrant, downshear-right in the southern hemisphere (Houze 2010 §4a).
fn shearWeight(p: vec2f) -> f32 {
    let quadrant = rot2(shearDir(), hemi() * 0.25 * PI);
    return 1.0 + shearAsym() * dot(p / max(length(p), 1e-3), quadrant);
}

// ---------------------------------------------------------------- turbulence

// Gradient noise whose lattice gradients turn in place over time, each at its own speed and sense
// (flow noise, Perlin & Neyret 2001), so the pattern evolves without drifting. Returns
// (value, d/dx, d/dy) with the analytic derivative (Quilez); the value is roughly in [-0.7, 0.7].
fn flowGradient(i: vec2i, turn: f32) -> vec2f {
    let h = hash22(i);
    let a = 2.0 * PI * h.x + select(-1.0, 1.0, h.y > 0.5) * (0.5 + h.y) * turn;
    return vec2f(cos(a), sin(a));
}

fn flowNoise(p: vec2f, turn: f32) -> vec3f {
    let i = vec2i(floor(p));
    let f = fract(p);
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    let ga = flowGradient(i, turn);
    let gb = flowGradient(i + vec2i(1, 0), turn);
    let gc = flowGradient(i + vec2i(0, 1), turn);
    let gd = flowGradient(i + vec2i(1, 1), turn);
    let va = dot(ga, f);
    let vb = dot(gb, f - vec2f(1.0, 0.0));
    let vc = dot(gc, f - vec2f(0.0, 1.0));
    let vd = dot(gd, f - vec2f(1.0, 1.0));
    let k = va - vb - vc + vd;
    let value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
    let grad = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
        + du * (vec2f(vb - va, vc - va) + u.yx * k);
    return vec3f(value, grad);
}

// Turbulent part of the cloud-top wind by curl noise (Bridson et al. 2007).
// Returns (psi, u.x, u.y): the stream function psi (km m/s) and the velocity u = k x grad(psi) (m/s).
// psi is a few octaves of flow noise times a radial envelope that keeps the eye and eyewall calm,
// where the strong rotation holds the vortex together. The curl includes the envelope's own
// gradient, so the velocity stays divergence-free: it stirs the cloud without piling it up or
// tearing holes. Octave speeds fall off like (eddy size)^(1/3) (Kolmogorov), and each octave's
// gradients turn at about its eddy turnover rate.
fn turbulence(p: vec2f, octaves: i32) -> vec3f {
    if (U.turbMs <= 0.0) {
        return vec3f(0.0);
    }
    let r = max(length(p), 1e-3);
    let e0 = U.rmaxKm;
    let e1 = 4.0 * U.rmaxKm;
    let t = clamp((r - e0) / (e1 - e0), 0.0, 1.0);
    let env = t * t * (3.0 - 2.0 * t);
    let dEnv = 6.0 * t * (1.0 - t) / (e1 - e0) * (p / r);    // gradient of env (1/km)

    var gradSum = vec2f(0.0);   // sum of s * grad_q N   (dimensionless)
    var psiSum = 0.0;           // sum of s * L * N      (km)
    var L = U.turbScaleKm;
    var s = 1.0;
    let off = vec2f(U.seed * 3.7 + 50.0, U.seed * -1.9 + 20.0);
    for (var o = 0; o < octaves; o++) {
        // Each octave's lattice is turned by its own angle, so the lattice axes do not line up
        // into visible horizontal and vertical streaks; the gradient is turned back to match.
        let ang = 0.9 + 1.7 * f32(o);
        let turn = U.turbMs * s / (L * 1000.0) * U.time;
        let n = flowNoise(rot2(p, ang) / L + off + f32(o) * vec2f(17.3, 9.1), turn);
        gradSum += s * rot2(n.yz, -ang);
        psiSum += s * L * n.x;
        L *= 0.5;
        s *= 0.7937;            // 0.5^(1/3)
    }
    // 0.7 makes U.turbMs roughly the RMS speed of the three octaves.
    let scale = 0.7 * U.turbMs;
    let gradPsi = scale * (env * gradSum + psiSum * dEnv);
    return vec3f(scale * env * psiSum, -gradPsi.y, gradPsi.x);
}

// ---------------------------------------------------------------- inner core: polygonal eye

// In intense storms the eyewall can roll up into a few small vortices (mesovortices) that pull it
// into a polygon with a vortex at each corner, turning slowly with the storm (Kossin & Schubert
// 2001). This is tier 1 of the plan: the polygon is prescribed, and the mesovortices are point
// vortices with analytic winds.

// Corners of the polygon.
fn eyeCorners() -> f32 {
    return round(clamp(U.eyeSides, 3.0, 8.0));
}

// Angle the polygon has turned through (rad). It turns with the storm, at half the angular speed
// of the maximum wind.
fn eyeTurn() -> f32 {
    return 0.5 * omega(U.rmaxKm) * spinTime(U.rmaxKm, U.time);
}

// Apothem (center-to-side distance) of the regular polygon with the same mean radius as a circle
// of radius rEye.
fn eyeApothem(rEye: f32, an: f32) -> f32 {
    return rEye * an / log(1.0 / cos(an) + tan(an));
}

// The eye is never a perfect circle. Small eddies make its edge ragged, and from time to time it
// stretches into a slight ellipse that turns with the storm: a wavenumber-2 vortex Rossby wave
// (Kuo et al. 1999 watched the elliptical eye of Typhoon Herb turn once every ~2.4 h). eyeFrame()
// moves a point into the frame where the eye is round; distances to the eye are measured there,
// so the whole sloping bowl of the eyewall follows the shape, not only its foot.
//  - Eddies: a domain warp by noise about an eyewall width across, turning with the inner
//    flow and changing over about an hour.
//  - Ellipse: an area-preserving stretch along an axis that turns with the polygon. The stretch
//    comes and goes with a slow noise in time, so the eye is round about half the time.
fn eyeFrame(p: vec2f) -> vec2f {
    var q = p;
    if (U.eyeTurb > 0.0) {
        let L = max(0.8 * U.eyeWallKm, U.rmaxKm * U.eyeRatio);
        let tt = U.time / 3600.0;
        let n = rot2(p, -1.5 * eyeTurn()) / L + vec2f(U.seed * 1.9, 4.7);
        let warp = vec2f(gnoise(n + vec2f(tt, 0.0)), gnoise(n + vec2f(5.2, 1.3 - tt)))
            + 0.5 * vec2f(gnoise(2.1 * n + vec2f(8.3, 0.7 * tt)), gnoise(2.1 * n + vec2f(-0.6 * tt, 2.9)));
        // The warp's slope stays below ~0.6 at full strength, so the bowl never folds over into
        // islands and holes.
        q += U.eyeTurb * 0.45 * L * warp;
    }
    if (U.eyeEllipse > 0.0) {
        let swing = smoothstep(-0.05, 0.3, gnoise(vec2f(U.time / 21600.0, U.seed * 1.7 + 3.1)));
        let aspect = 1.0 + U.eyeEllipse * swing;
        let k = sqrt(aspect);
        let axis = eyeTurn() + 0.7;
        let a = rot2(q, -axis);
        q = rot2(vec2f(a.x / k, a.y * k), axis);
    }
    return q;
}

// Signed distance (km) from p to the edge of the eye, negative inside: a circle of radius rEye,
// pulled toward a regular polygon of the same mean radius with rounded corners as U.eyePolygon
// goes from 0 to 1. The polygon's corners sit at angles eyeTurn() + k * 2 pi / N. Measured in
// eyeFrame(), so the eye is ragged and at times slightly elliptical.
fn eyeDistance(pIn: vec2f, rEye: f32) -> f32 {
    let p = eyeFrame(pIn);
    let dCircle = length(p) - rEye;
    if (U.eyePolygon <= 0.0) {
        return dCircle;
    }
    let an = PI / eyeCorners();
    let apothem = eyeApothem(rEye, an);
    let rounding = 0.25 * apothem;
    // Fold p into one sector, measured from the middle of a side: the side is the segment
    // x = a, |y| <= a tan(an) (Quilez's polygon distance), shrunk and re-grown for round corners.
    let q = rot2(p, -eyeTurn());
    let sector = 2.0 * an;
    let ang = atan2(q.y, q.x);
    let phi = ang - sector * floor(ang / sector) - an;   // 0 mid-side, +-an at the corners
    let local = length(q) * vec2f(cos(phi), abs(sin(phi)));
    let a = apothem - rounding;
    let edge = local - vec2f(a, clamp(local.y, 0.0, a * tan(an)));
    let dPolygon = length(edge) * sign(edge.x) - rounding;
    return mix(dCircle, dPolygon, U.eyePolygon);
}

// Position of mesovortex k (km): just inside a corner of the polygonal eye.
fn mesovortexCenter(k: i32, rEye: f32) -> vec2f {
    let an = PI / eyeCorners();
    let rv = 0.9 * eyeApothem(rEye, an) / cos(an);
    let th = eyeTurn() + f32(k) * 2.0 * an;
    return rv * vec2f(cos(th), sin(th));
}

// Core radius of a mesovortex (km).
fn mesovortexCore() -> f32 {
    return 0.3 * U.rmaxKm * U.eyeRatio;
}

// Wind of the mesovortices (m/s): a Lamb-Oseen vortex at each corner of the polygon, turning with
// the storm, with a peak swirl of U.mesoVortexMs. Each vortex's wind fades out within a few core
// radii, so together they add no circulation to the storm. Swirl about a point stays
// divergence-free whatever its radial profile.
fn mesovortexWind(p: vec2f) -> vec2f {
    let rEye = U.rmaxKm * U.eyeRatio;
    if (U.eyePolygon <= 0.0 || U.mesoVortexMs <= 0.0 || length(p) > 2.5 * rEye) {
        return vec2f(0.0);
    }
    let rc = mesovortexCore();
    var u = vec2f(0.0);
    for (var k = 0; k < i32(eyeCorners()); k++) {
        let d = p - mesovortexCenter(k, rEye);
        let dist = max(length(d), 1e-3);
        let x = dist / rc;
        // Lamb-Oseen profile, scaled to peak at 1 near x = 1.1, then faded out.
        let speed = 1.567 * (1.0 - exp(-x * x)) / x * exp(-x * x / 9.0);
        u += hemi() * U.mesoVortexMs * U.eyePolygon * speed * vec2f(-d.y, d.x) / dist;
    }
    return u;
}

// Everything in the cloud-top wind that is not axisymmetric (m/s): shear, turbulence and the
// mesovortices.
fn extraWind(p: vec2f, octaves: i32) -> vec2f {
    return shearWind(length(p)) + turbulence(p, octaves).yz + mesovortexWind(p);
}

// ---------------------------------------------------------------- wind field

// Edge of the outflow cloud shield (km). Low-frequency noise keeps it from being a perfect
// circle, and shear stretches it downshear.
fn shieldRadius(p: vec2f) -> f32 {
    let downshear = dot(p / max(length(p), 1e-3), shearDir());
    return U.cdoRadiusKm * (1.0 + 0.8 * fbm(p / 380.0 + vec2f(U.seed * 1.3, 5.0), 3))
        * (1.0 + 0.35 * shearAsym() * downshear);
}

// Radial outflow at cloud-top level (m/s) for a cloud shield of radius R: zero in the eye, full
// strength from the eyewall out, then a smooth taper to zero at R, so the cloud slows down and
// thins out gradually instead of piling up at a front.
fn radialVR(rKm: f32, R: f32) -> f32 {
    let rEye = U.rmaxKm * U.eyeRatio;
    let up = smoothstep(rEye, 1.5 * U.rmaxKm, rKm);
    let down = pow(clamp((R - rKm) / (0.75 * R), 0.0, 1.0), 1.5);
    return U.outflowSpeed * up * down;
}

fn radialV(p: vec2f, rKm: f32) -> f32 {
    return radialVR(rKm, shieldRadius(p));
}

// Cloud-top wind in polar form (m/s): x = tangential (positive = counter-clockwise), y = radial.
fn windPolar(p: vec2f) -> vec2f {
    let r = length(p);
    return vec2f(hemi() * cloudTopV(r) * spinFactor(r), radialV(p, r));
}

// Strength of an overshooting updraft over its life: a quick rise, a plateau, then a slower
// collapse; zero once the updraft has ended.
fn burstEnvelope(b: Burst) -> f32 {
    let x = b.age / max(b.life, 1.0);
    return smoothstep(0.0, 0.2, x) * (1.0 - smoothstep(0.6, 1.0, x));
}

// Cloud-top wind as a vector in the storm frame (m/s, +y up on screen): the vortex with its
// outflow, plus shear and turbulence.
fn windAt(p: vec2f) -> vec2f {
    let r = max(length(p), 1e-3);
    let er = p / r;
    let w = windPolar(p);
    return w.x * vec2f(-er.y, er.x) + w.y * er + extraWind(p, TURB_OCTAVES);
}
