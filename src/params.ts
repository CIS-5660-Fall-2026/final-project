export interface Params {
    // Storm
    deltaPhPa: number;        // central pressure deficit
    latitudeDeg: number;      // negative = southern hemisphere (clockwise rotation)
    autoFromPhysics: boolean; // derive Rmax and B from deltaP and latitude (Huang et al. 2021, eqs. 7-8)
    rmaxKm: number;
    hollandB: number;
    outflowTurn: number;
    outflowSpeed: number;     // peak radial outflow at cloud top (m/s)
    cloudLifeH: number;       // e-folding decay time of cloud-top height (h)
    eyeRatio: number;
    shearMs: number;          // deep-layer vertical wind shear (m/s)
    shearDirDeg: number;      // direction the shear vector points (downshear), clockwise from screen-up
    spinVar: number;          // relative swing of the swirl speed over time (0 = steady)
    spinPeriodH: number;      // main period of that swing (h)
    // Environment
    envCover: number;         // 0..1 amount of ordinary low cloud around the storm
    envCirrus: number;        // 0..1 amount of thin cirrus around the storm
    envCellKm: number;        // size of a low cloud cell around the storm (km)
    envInfluence: number;     // 0..2 how strongly the storm's outflow carries the clouds around it
    envReachKm: number;       // distance beyond the canopy over which that influence fades (km)
    // Structure
    bandCount: number;
    bandPitchDeg: number;
    bandStrength: number;
    cdoRadiusKm: number;      // radius of the outflow cloud shield
    stormSize: number;        // scales every length of the storm's layout (see sizedParams)
    eyeClear: number;         // 0..1 strength of the eye clearing (0 = cloud-filled center)
    // Inner core
    eyeSides: number;         // corners of the polygonal eye, one mesovortex at each (3..8)
    eyeWallKm: number;        // width of the sloping eyewall face, from the eye floor to the deck (km)
    eyePolygon: number;       // 0..1 blend from a round eye to the polygon
    mesoVortexMs: number;     // peak swirl of each mesovortex (m/s)
    eyeTurb: number;          // 0..1 how ragged the eye's edge is
    eyeEllipse: number;       // largest stretch of the eye into an ellipse (aspect ratio - 1)
    // Convection
    burstRate: number;        // overshooting tops started per storm hour
    burstLifeMin: number;     // mean duration of an overshooting updraft (storm minutes)
    burstSizeKm: number;      // mean radius of an overshooting top
    overshootKm: number;      // mean height of an overshooting top above the cloud deck
    ringAmpKm: number;        // gravity-wave ring amplitude
    ringWavelengthKm: number;
    ringSpeed: number;        // outward speed of the gravity-wave rings (m/s)
    // Detail
    detailScaleKm: number;
    detailStrength: number;
    streak: number;           // length / width of the detail streaks along the flow
    streakPitchDeg: number;   // angle of the streak spiral with circles at the eyewall (degrees)
    freshSmooth: number;      // how much smoother fresh cirrus is than aged cirrus (0..1)
    freshLifeH: number;       // time for fresh cirrus to age and break up (h)
    freshRadiusKm: number;    // how far the smooth fresh cirrus spreads from the center (km)
    terrace: number;          // 0..1 blend from smooth detail to flat stepped plates
    turbMs: number;           // typical speed of the curl-noise turbulence (m/s)
    turbScaleKm: number;      // size of the largest turbulent eddies
    cellSizeKm: number;       // size of a convective "cauliflower" cell
    cellStrengthKm: number;   // height of the cells where convection is fully active
    cirrusAmpKm: number;      // amplitude of the transverse cirrus bands
    cirrusWavelengthKm: number;
    seed: number;
    // Lighting & view
    sunElevDeg: number;
    sunAzimDeg: number;
    exaggeration: number;
    reliefMix: number;
    shadows: boolean;
    viewHalfKm: number;
    relief3d: boolean;        // tilted 3D relief mesh instead of the top-down view
    tiltDeg: number;          // camera tilt away from straight down (3D relief view)
    viewHeadingDeg: number;   // direction the camera looks, clockwise from screen-up (3D relief view)
    viewCenterXKm: number;    // point the view is centered on, in the storm frame (km, +x = east)
    viewCenterYKm: number;    //   (km, +y = north, screen-up in the top-down view)
    viewMode: number;         // 0 = clouds, 1 = wind, 2 = convective activity, 3 = fresh cirrus (debug views)
    autoOrbit: boolean;       // turn the view heading slowly (3D relief view)
    // Simulation
    timeScale: number;        // storm seconds per real second
    paused: boolean;
    texSize: number;
}

export const DOMAIN_KM = 1600;
// Fixed tick of the coarse cloud simulation (storm seconds), independent of the frame rate.
export const SIM_DT = 60;
// Side length of the coarse cloud field in texels. Must match SIM_SIZE in advect.cs.wgsl.
export const SIM_SIZE = 512;

export function defaultParams(): Params {
    return {
        deltaPhPa: 60,
        latitudeDeg: 20,
        autoFromPhysics: true,
        rmaxKm: 32,
        hollandB: 1.42,
        outflowTurn: 0.7,
        outflowSpeed: 9,
        cloudLifeH: 24,
        eyeRatio: 0.35,
        // Weak shear toward the east-northeast, as under typical upper-level westerlies.
        shearMs: 4,
        shearDirDeg: 60,
        // Winds strengthen and weaken by ~10-20% over hours as the convection waxes and wanes.
        spinVar: 0.2,
        spinPeriodH: 8,
        // Fields of low cloud cells in patches, and a few cirrus sheets, around the storm.
        envCover: 0.7,
        envCirrus: 0.4,
        envCellKm: 22,
        envInfluence: 0.7,
        envReachKm: 1200,
        bandCount: 3,
        bandPitchDeg: 18,
        bandStrength: 1.0,
        cdoRadiusKm: 600,
        stormSize: 1.5,
        eyeClear: 1,
        // A slightly hexagonal eye, as in the reference.
        eyeSides: 6,
        eyeWallKm: 20,
        eyePolygon: 0.3,
        mesoVortexMs: 12,
        // A ragged eye that now and then stretches to an aspect of up to 1.2.
        eyeTurb: 0.3,
        eyeEllipse: 0.4,
        // Overshooting tops rise 1-3 km above the anvil for 15-60 min (Nyassor et al. 2022).
        burstRate: 2,
        burstLifeMin: 32,
        burstSizeKm: 20,
        overshootKm: 2,
        // Nyassor et al. measured 30-55 km wavelengths and 70-90 m/s in airglow at ~87 km altitude,
        // not at cloud top; the speed is lowered so the rings stay on screen for a few seconds.
        ringAmpKm: 0,
        ringWavelengthKm: 39,
        ringSpeed: 18,
        detailScaleKm: 18,
        detailStrength: 1.3,
        streak: 3,
        streakPitchDeg: 12,
        freshSmooth: 0.85,
        freshLifeH: 5,
        freshRadiusKm: 500,
        terrace: 0.7,
        turbMs: 1.5,
        turbScaleKm: 250,
        cellSizeKm: 14,
        cellStrengthKm: 1.2,
        cirrusAmpKm: 0.25,
        cirrusWavelengthKm: 25,
        seed: 0,
        sunElevDeg: 14,
        sunAzimDeg: 300,
        exaggeration: 8,
        reliefMix: 0.85,
        shadows: true,
        viewHalfKm: 500,
        relief3d: true,
        tiltDeg: 20,
        viewHeadingDeg: 0,
        viewCenterXKm: 0,
        viewCenterYKm: 0,
        viewMode: 0,
        autoOrbit: false,
        // 40 storm minutes per second: slower than the reference GIF (~1 h per second), so the
        // detail is easier to follow.
        timeScale: 2400,
        paused: false,
        texSize: 2048,
    };
}

// Settings a preset leaves alone: how the storm is viewed and lit, and how the simulation runs.
const KEPT_BY_PRESETS: (keyof Params)[] = [
    'sunElevDeg', 'sunAzimDeg', 'exaggeration', 'reliefMix', 'shadows', 'viewHalfKm', 'relief3d',
    'stormSize', 'tiltDeg', 'viewHeadingDeg', 'viewCenterXKm', 'viewCenterYKm', 'viewMode', 'autoOrbit', 'timeScale',
    'paused', 'texSize',
];

// Built-in storms, as changes to the defaults. Applying one resets every other storm, structure,
// convection, inner-core and detail setting to its default. Presets the user saves are kept in
// the browser (see presets.ts).
export const PRESETS: Record<string, Partial<Params>> = {
    'Default': {},
    // Intense, compact and symmetric: ~66 m/s, a small clear hexagonal eye, a wide canopy with
    // frequent overshooting tops, little shear.
    'Super typhoon': {
        deltaPhPa: 90, latitudeDeg: 18, shearMs: 2, eyeRatio: 0.55, outflowSpeed: 10,
        bandStrength: 0.8, cdoRadiusKm: 650, burstRate: 3, overshootKm: 1.6,
        eyeSides: 6, eyePolygon: 0.35,
    },
    // A large, steady "truck tire": a wide round eye inside a thick, smooth ring of cloud, with
    // almost no rainbands, little shear and few bursts (Knaff, Kossin & DeMaria 2003).
    // Rmax is set by hand (not from the pressure drop) so the eye can be wide.
    'Annular hurricane': {
        deltaPhPa: 70, autoFromPhysics: false, rmaxKm: 45, hollandB: 1.5, shearMs: 1,
        eyeRatio: 0.9, eyeWallKm: 35, eyePolygon: 0, eyeTurb: 0.15, eyeEllipse: 0.1,
        bandStrength: 0.15, cdoRadiusKm: 360, burstRate: 0.5, spinVar: 0.08,
    },
    // Strong vertical shear tilts the storm: the canopy is blown downshear, leaving the center
    // near its upshear edge; convection and bursts gather downshear-left, and the eye clouds over
    // (Corbosiero & Molinari 2002).
    'Sheared storm': {
        deltaPhPa: 35, shearMs: 18, cdoRadiusKm: 420, eyeClear: 0.3, eyeTurb: 0.8, bandStrength: 1.2,
        burstRate: 4,
    },
    // A weak, young storm: no eye yet, a small lopsided canopy with low-cloud bands curling into
    // it, and unsteady winds. Its slow swirl barely bends the deck's detail, so the detail is
    // lower and less terraced than in a mature storm, where it would stand as flat-topped plates.
    'Tropical storm': {
        deltaPhPa: 22, shearMs: 10, eyeClear: 0, bandPitchDeg: 20, bandStrength: 1.2,
        cdoRadiusKm: 220, burstRate: 4, turbMs: 2.5, detailStrength: 0.9, terrace: 0.3, spinVar: 0.3,
    },
    // South of the equator: the storm turns clockwise, its outflow curls the other way and
    // convection gathers downshear-right.
    'Southern cyclone': {
        latitudeDeg: -16, deltaPhPa: 70, shearMs: 6, shearDirDeg: 110,
    },
    // Many tall, long-lived overshooting tops and strong lumpy convection along the rainbands.
    'Convective outbreak': {
        burstRate: 10, burstLifeMin: 45, burstSizeKm: 24, overshootKm: 3, cellStrengthKm: 1.8,
        bandStrength: 1.3,
    },
    // A pentagonal eye with a strong small vortex at each corner (Schubert et al. 1999; Kossin &
    // Schubert 2001). Best zoomed in.
    'Polygonal eye': {
        deltaPhPa: 80, eyeRatio: 0.6, eyeSides: 5, eyePolygon: 1, mesoVortexMs: 25, eyeTurb: 0.1,
        eyeEllipse: 0, eyeWallKm: 15,
    },
    // A strong upper-level outflow: the canopy spreads wide and fast, curls anticyclonically at
    // its edge and carries the clouds around it far out.
    'Strong outflow': {
        outflowSpeed: 16, outflowTurn: 1, cdoRadiusKm: 700, envInfluence: 2, envReachKm: 2500,
        envCover: 0.85, envCirrus: 0.8,
    },
    // Winds that strengthen and weaken by up to half within a few hours; the corner shows the
    // swing as "spin ×".
    'Pulsing winds': {
        spinVar: 0.5, spinPeriodH: 3,
    },
};

// The settings a preset holds: everything but the view, lighting and simulation settings.
export function presetKeys(): (keyof Params)[] {
    return (Object.keys(defaultParams()) as (keyof Params)[]).filter((k) => !KEPT_BY_PRESETS.includes(k));
}

// A copy of the settings a preset holds, as they are now.
export function stormSettings(p: Params): Partial<Params> {
    const out: Record<string, unknown> = {};
    for (const key of presetKeys()) out[key] = p[key];
    return out as Partial<Params>;
}

// Resets every setting a preset holds to its default, then applies the preset's settings.
export function applyPreset(p: Params, settings: Partial<Params>): void {
    const defaults = defaultParams();
    const target = p as unknown as Record<string, unknown>;
    for (const key of presetKeys()) target[key] = defaults[key];
    Object.assign(p, settings);
}

// Coriolis parameter as written in Huang et al. (2021): f = 2 * 7.273e-5 * sin(latitude).
export function coriolis(latDeg: number): number {
    return 2 * 7.273e-5 * Math.sin((latDeg * Math.PI) / 180);
}

// Huang et al. (2021) eqs. 7-8 (after Vickery & Wadhera 2008), without the random error terms.
export function hollandFromPhysics(deltaPhPa: number, latDeg: number): { rmaxKm: number; hollandB: number } {
    const lat = Math.abs(latDeg);
    const rmaxKm = Math.exp(3.015 - 6.291e-5 * deltaPhPa * deltaPhPa + 0.0337 * lat);
    const f = Math.abs(coriolis(lat));
    const hollandB = 1.833 - 0.326 * Math.sqrt(1000 * f * rmaxKm);
    return { rmaxKm, hollandB: Math.min(Math.max(hollandB, 0.5), 2.5) };
}

// Holland (1980) gradient wind (m/s), same formula as hollandV() in common.wgsl.
export function hollandV(p: Params, rKm: number): number {
    const r = Math.max(rKm, 0.05) * 1000;
    const rm = p.rmaxKm * 1000;
    const x = Math.min(Math.pow(rm / r, p.hollandB), 80);
    const fh = 0.5 * Math.abs(coriolis(p.latitudeDeg)) * r;
    return Math.sqrt((p.hollandB * p.deltaPhPa * 100) / 1.15 * x * Math.exp(-x) + fh * fh) - fh;
}

function smoothstep(e0: number, e1: number, x: number): number {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
}

// Tangential wind at cloud-top level (m/s), same formula as cloudTopV() in common.wgsl.
export function cloudTopV(p: Params, rKm: number): number {
    const v = hollandV(p, rKm);
    const r = Math.max(rKm, 0.05) * 1000;
    const rm = p.rmaxKm * 1000;
    const f = Math.abs(coriolis(p.latitudeDeg));
    const m0 = 0.5 * (rm * hollandV(p, p.rmaxKm) + 0.5 * f * rm * rm);
    const vOut = (m0 - 0.5 * f * r * r) / r;
    const w = p.outflowTurn * smoothstep(2 * p.rmaxKm, 8 * p.rmaxKm, rKm);
    return v + (vOut - v) * w;
}

// Angular velocity of the cloud-top wind (rad/s, positive = counter-clockwise), as omega() in common.wgsl.
export function omega(p: Params, rKm: number): number {
    const hemi = p.latitudeDeg >= 0 ? 1 : -1;
    return hemi * cloudTopV(p, rKm) / (Math.max(rKm, 0.05) * 1000);
}

// Swing of the swirl speed over time, as spinFactor() and spinTime() in common.wgsl.
const SPIN_SPREAD = 20;
const SPIN_FREQ = [1.0, 1.71, 0.59];
const SPIN_AMP = [0.5, 0.3, 0.2];
const SPIN_SEED = [1.3, 2.9, 0.7];
const SPIN_OFFSET = [0.0, 2.1, 4.4];

function spinArg(p: Params, i: number, tLocal: number): number {
    return (2 * Math.PI / (p.spinPeriodH * 3600)) * SPIN_FREQ[i] * tLocal + p.seed * SPIN_SEED[i] + SPIN_OFFSET[i];
}

// Factor on the swirl at radius rKm and storm time t.
export function spinFactor(p: Params, rKm: number, t: number): number {
    const tl = t - rKm * 1000 / SPIN_SPREAD;
    let s = 0;
    for (let i = 0; i < 3; i++) s += SPIN_AMP[i] * Math.sin(spinArg(p, i, tl));
    return 1 + p.spinVar * s;
}

// Integral of spinFactor over [t - tau, t] at radius rKm (s).
export function spinTime(p: Params, rKm: number, t: number, tau: number): number {
    const tl = t - rKm * 1000 / SPIN_SPREAD;
    let s = 0;
    for (let i = 0; i < 3; i++) {
        const w = (2 * Math.PI / (p.spinPeriodH * 3600)) * SPIN_FREQ[i];
        s += SPIN_AMP[i] / w * (Math.cos(spinArg(p, i, tl - tau)) - Math.cos(spinArg(p, i, tl)));
    }
    return tau + p.spinVar * s;
}

// Radial outflow at cloud-top level (m/s), as radialV() in common.wgsl but with the noisy
// shield radius replaced by its mean.
export function radialOutflow(p: Params, rKm: number): number {
    const R = p.cdoRadiusKm;
    const up = smoothstep(p.rmaxKm * p.eyeRatio, 1.5 * p.rmaxKm, rKm);
    const down = Math.pow(Math.min(Math.max((R - rKm) / (0.75 * R), 0), 1), 1.5);
    return p.outflowSpeed * up * down;
}

// Unit vector pointing downshear (screen frame, +y up), as shearDir() in common.wgsl.
export function shearDir(p: Params): [number, number] {
    const a = (p.shearDirDeg * Math.PI) / 180;
    return [Math.sin(a), Math.cos(a)];
}

// Storm-relative wind from vertical shear at cloud-top level (m/s), as shearWind() in common.wgsl.
export function shearWind(p: Params, rKm: number): [number, number] {
    const [dx, dy] = shearDir(p);
    const s = 0.5 * p.shearMs * smoothstep(1.5 * p.rmaxKm, 6 * p.rmaxKm, rKm);
    return [s * dx, s * dy];
}

// Azimuthal weight of deep convection under shear (mean 1), as shearWeight() in common.wgsl.
export function shearWeight(p: Params, x: number, y: number): number {
    const k = Math.min(Math.max(p.shearMs / 15, 0), 0.9);
    const hemi = p.latitudeDeg >= 0 ? 1 : -1;
    const [dx, dy] = shearDir(p);
    const a = hemi * 0.25 * Math.PI;
    const mx = Math.cos(a) * dx - Math.sin(a) * dy;
    const my = Math.sin(a) * dx + Math.cos(a) * dy;
    const r = Math.max(Math.hypot(x, y), 1e-3);
    return 1 + k * (x * mx + y * my) / r;
}

// Vertices per side of the 3D relief mesh: half the height texture, at most 1024 (~2M triangles).
export function meshSize(p: Params): number {
    return Math.max(128, Math.min(p.texSize / 2, 1024));
}

export const UNIFORM_FLOATS = 66;

// Packing order must match `struct Params` in common.wgsl.
// The settings as the simulation uses them: every length of the storm's layout multiplied by
// p.stormSize. That covers Rmax (and with it the eyewall and rainbands, which are set relative to
// it), the cloud shield, the fresh-cirrus radius and the largest turbulent eddies. The eye keeps
// its size: its ratio to Rmax is divided by the same factor (capped so the eye stays inside the
// eyewall), and the eyewall face keeps its width. The cloud texture (streaks, cells, bursts,
// ripples) keeps its physical size too, as in real storms, where a large typhoon is built of the
// same cells as a small one.
export function sizedParams(p: Params): Params {
    const s = p.stormSize;
    return {
        ...p,
        rmaxKm: p.rmaxKm * s,
        eyeRatio: Math.min(p.eyeRatio / s, 0.85),
        cdoRadiusKm: p.cdoRadiusKm * s,
        freshRadiusKm: p.freshRadiusKm * s,
        turbScaleKm: p.turbScaleKm * s,
    };
}

export function packUniforms(
    out: Float32Array, base: Params, stormTime: number, aspect: number, burstCount: number,
): void {
    const p = sizedParams(base);
    const v = [
        stormTime,
        DOMAIN_KM,
        p.rmaxKm,
        p.hollandB,
        p.deltaPhPa * 100,
        coriolis(p.latitudeDeg),
        p.outflowTurn,
        p.eyeRatio,
        p.bandCount,
        p.bandPitchDeg,
        p.bandStrength,
        p.cdoRadiusKm,
        p.detailScaleKm,
        p.detailStrength,
        p.streak,
        p.seed,
        p.sunElevDeg,
        p.sunAzimDeg,
        p.exaggeration,
        p.reliefMix,
        p.shadows ? 1 : 0,
        p.viewHalfKm,
        aspect,
        p.texSize,
        p.outflowSpeed,
        p.cloudLifeH * 3600,
        SIM_DT,
        p.viewMode,
        p.terrace,
        burstCount,
        p.burstSizeKm,
        p.overshootKm,
        p.ringAmpKm,
        p.ringWavelengthKm,
        p.ringSpeed,
        p.cellSizeKm,
        p.cellStrengthKm,
        p.cirrusAmpKm,
        p.cirrusWavelengthKm,
        p.shearMs,
        p.shearDirDeg,
        p.turbMs,
        p.turbScaleKm,
        p.tiltDeg,
        p.viewHeadingDeg,
        meshSize(p),
        p.eyeClear,
        p.eyeSides,
        p.eyePolygon,
        p.mesoVortexMs,
        p.streakPitchDeg,
        p.freshSmooth,
        p.freshLifeH * 3600,
        p.freshRadiusKm,
        p.viewCenterXKm,
        p.viewCenterYKm,
        p.eyeWallKm,
        p.spinVar,
        p.spinPeriodH * 3600,
        p.envCover,
        p.envCirrus,
        p.envCellKm,
        p.envInfluence,
        p.envReachKm,
        p.eyeTurb,
        p.eyeEllipse,
    ];
    out.set(v);
}
