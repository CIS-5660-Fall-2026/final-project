// Overshooting tops: short convective bursts that punch 1-3 km through the cirrus canopy for
// 15-60 storm minutes and launch concentric gravity waves as they collapse (Houze 2010 §4a;
// Nyassor et al. 2022). They are kept as a short event list on the CPU, carried along by the
// cloud-top wind, and uploaded to a storage buffer for the advection and compose passes.

import { omega, radialOutflow, shearWeight, shearWind, spinTime, type Params } from './params';

export const MAX_BURSTS = 64;       // must match MAX_BURSTS in common.wgsl
export const BURST_FLOATS = 8;      // floats per entry; must match `struct Burst` in common.wgsl
const RING_RANGE_KM = 150;          // must match RING_RANGE_KM in common.wgsl
// Share of bursts started in the eyewall; the rest start along the spiral rainbands.
const EYEWALL_SHARE = 0.4;

interface Burst {
    r: number;          // radius (km) at storm time `t`
    theta: number;      // angle (rad) at storm time `t`
    spin: number;       // rotation the flow has applied since the start (rad), at storm time `t`
    t: number;          // storm time the position was last advanced to (s)
    t0: number;         // storm time the burst started (s)
    life: number;       // duration of the updraft (s)
    strength: number;   // scales the overshoot height and the ring amplitude
    size: number;       // scales the mean radius
    seed: number;       // offsets the burst's surface texture
}

// Small seeded PRNG (mulberry32), so a restart with the same seed replays the same bursts.
function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function gaussian(rand: () => number): number {
    return Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
}

// Number of events in an interval with the given expected count (Knuth's method; fine for small means).
function poisson(mean: number, rand: () => number): number {
    const limit = Math.exp(-mean);
    let k = 0;
    let prod = rand();
    while (prod > limit) {
        k++;
        prod *= rand();
    }
    return k;
}

export class BurstField {
    // Packed for the GPU by pack(); entries [0, count) are valid.
    readonly data = new Float32Array(MAX_BURSTS * BURST_FLOATS);
    private bursts: Burst[] = [];
    private rand = mulberry32(1);

    reset(seed: number): void {
        this.bursts = [];
        this.rand = mulberry32(Math.round(seed) * 7919 + 1);
    }

    // Number of bursts whose updraft is still going at storm time t (the rest only have rings left).
    activeTops(t: number): number {
        return this.bursts.filter((b) => t >= b.t0 && t - b.t0 < b.life).length;
    }

    // Advances the list by one simulation tick ending at storm time t: moves every burst with the
    // flow, drops those whose rings have spread past their range, and starts new ones.
    step(p: Params, t: number, dt: number): void {
        for (const b of this.bursts) this.advance(p, b, t);

        const ringKmPerS = Math.max(p.ringSpeed, 1) / 1000;
        const ringTime = (RING_RANGE_KM + p.ringWavelengthKm) / ringKmPerS;
        this.bursts = this.bursts.filter((b) => t - b.t0 < b.life + ringTime);

        // Starts are a Poisson process. When the list is full, new bursts are skipped rather than
        // evicting old ones, so no rings ever vanish mid-flight.
        let n = poisson(p.burstRate * dt / 3600, this.rand);
        while (n-- > 0 && this.bursts.length < MAX_BURSTS) {
            const b = this.spawn(p, t - this.rand() * dt);
            this.advance(p, b, t);
            this.bursts.push(b);
        }
    }

    // Writes the bursts as seen at storm time t into `data` and returns how many were written.
    // t may lie a little after the last step(); positions are extrapolated along the flow.
    pack(p: Params, t: number): number {
        let n = 0;
        for (const b of this.bursts) {
            if (t < b.t0) continue;
            const c = { ...b };
            this.advance(p, c, t);
            const o = n * BURST_FLOATS;
            this.data[o + 0] = c.r * Math.cos(c.theta);
            this.data[o + 1] = c.r * Math.sin(c.theta);
            this.data[o + 2] = t - b.t0;
            this.data[o + 3] = b.life;
            this.data[o + 4] = b.strength;
            this.data[o + 5] = b.size;
            this.data[o + 6] = c.spin;
            this.data[o + 7] = b.seed;
            n++;
        }
        return n;
    }

    // Moves a burst with the cloud-top wind, the same wind that advects the cloud field, except
    // for the turbulence, which only exists on the GPU (a few km of drift over a burst's life).
    private advance(p: Params, b: Burst, t: number): void {
        const dt = t - b.t;
        if (dt <= 0) return;
        const turn = omega(p, b.r) * spinTime(p, b.r, t, dt);
        b.theta += turn;
        b.spin += turn;
        b.r = Math.max(b.r + radialOutflow(p, b.r) * dt / 1000, 0);
        const [sx, sy] = shearWind(p, b.r);
        if (sx !== 0 || sy !== 0) {
            const x = b.r * Math.cos(b.theta) + sx * dt / 1000;
            const y = b.r * Math.sin(b.theta) + sy * dt / 1000;
            b.r = Math.hypot(x, y);
            b.theta = Math.atan2(y, x);
        }
        b.t = t;
    }

    private spawn(p: Params, t0: number): Burst {
        // Under shear, deep convection gathers downshear-left: thin out the candidates elsewhere
        // with the same weight the shader gives the convective sources.
        const k = Math.min(Math.max(p.shearMs / 15, 0), 0.9);
        let pos = this.candidate(p);
        for (let tries = 0; tries < 8; tries++) {
            const w = shearWeight(p, pos.r * Math.cos(pos.theta), pos.r * Math.sin(pos.theta));
            if (this.rand() * (1 + k) <= w) break;
            pos = this.candidate(p);
        }
        const rand = this.rand;
        return {
            r: pos.r,
            theta: pos.theta,
            spin: 0,
            t: t0,
            t0,
            life: p.burstLifeMin * 60 * (0.6 + 0.8 * rand()),
            strength: 0.6 + 0.8 * rand(),
            size: 0.7 + 0.6 * rand(),
            seed: 100 * rand(),
        };
    }

    // Picks a start position where deep convection lives: the eyewall, or along the crests of the
    // spiral rainband source in advect.cs.wgsl. Bursts that land in clear air are harmless; the
    // shaders only raise cloud that is already deep.
    private candidate(p: Params): { r: number; theta: number } {
        const rand = this.rand;
        const rEye = p.rmaxKm * p.eyeRatio;
        let r: number;
        let theta: number;
        if (rand() < EYEWALL_SHARE) {
            r = Math.max(p.rmaxKm * (1 + 0.3 * gaussian(rand)), 1.2 * rEye);
            theta = 2 * Math.PI * rand();
        } else {
            // Band crests: theta + hemi * ln(r / Rmax) / tan(pitch) = 2 pi k / bandCount. The
            // phase jitter covers the domain warp the shader adds to the bands.
            const hemi = p.latitudeDeg >= 0 ? 1 : -1;
            const tanA = Math.tan((p.bandPitchDeg * Math.PI) / 180);
            const arms = Math.max(Math.round(p.bandCount), 1);
            const lo = 2.5 * p.rmaxKm;
            const hi = Math.max(0.7 * p.cdoRadiusKm, lo + 20);
            r = lo + rand() * (hi - lo);
            const arm = Math.floor(rand() * arms);
            theta = (2 * Math.PI * arm + 0.8 * gaussian(rand)) / arms - hemi * Math.log(r / p.rmaxKm) / tanA;
        }
        return { r, theta };
    }
}
