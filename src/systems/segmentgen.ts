import { ColliderShape } from '../entity';
import {
  ResolvedSegmentTraits,
  Rng,
  SegmentTraits,
  createRng,
  normal,
  odds,
  pick,
  resolveSegmentTraits,
  skew,
  uniform,
} from '../creatures/traits';

export interface PolarPoint {
  theta: number; // [0, 2π)
  r: number;
}

export interface SegmentGenOptions {
  /** Custom PRNG returning [0, 1). Overrides `seed` if provided. */
  rng?: Rng;
  /** Deterministic seed used when `rng` is omitted. */
  seed?: number;
  /** Base angular sample count for polygon contours (default 36). */
  vertexCount?: number;
  /**
   * When true (default), ultra-clean shapes (`grunge <= 0.01`, `damage <= 0.01`,
   * `symmetry >= 0.99`) may return exact `'circle'` or `'rect'` primitives.
   */
  allowPrimitives?: boolean;
}

export interface SegmentDimensions {
  halfW: number;
  halfH: number;
}

/**
 * Curated trait presets expressed with `Variable` distributions.
 * Each preset can be passed directly to `genSegment` or spread & customized.
 */
export const SEGMENT_PRESETS = {
  rock: {
    size: uniform(0.75, 1.35),
    thickness: normal(0.68, 0.16, 0.35, 1),
    roundness: uniform(0.2, 0.65),
    grunge: uniform(0.45, 0.85),
    symmetry: uniform(0.15, 0.6),
    damage: odds(0.45, uniform(0.15, 0.55), 0),
  },
  pebble: {
    size: uniform(0.5, 1.0),
    thickness: uniform(0.55, 0.95),
    roundness: uniform(0.75, 1.0),
    grunge: uniform(0.1, 0.3),
    symmetry: uniform(0.55, 0.9),
    damage: 0,
  },
  ellipse: {
    size: uniform(0.8, 1.25),
    thickness: uniform(0.25, 0.7),
    roundness: uniform(0.8, 1.0),
    grunge: uniform(0.05, 0.25),
    symmetry: uniform(0.65, 0.95),
    damage: 0,
  },
  rect: {
    size: uniform(0.7, 1.3),
    thickness: uniform(0.2, 0.8),
    roundness: 0,
    grunge: 0,
    symmetry: 1,
    damage: 0,
  },
  circle: {
    size: uniform(0.5, 1.3),
    thickness: 1,
    roundness: 1,
    grunge: 0,
    symmetry: 1,
    damage: 0,
  },
  brick: {
    size: uniform(0.8, 1.2),
    thickness: uniform(0.35, 0.65),
    roundness: uniform(0.0, 0.18),
    grunge: uniform(0.15, 0.4),
    symmetry: uniform(0.7, 0.95),
    damage: odds(0.6, uniform(0.2, 0.65), 0),
  },
  bone: {
    size: uniform(0.85, 1.35),
    thickness: uniform(0.12, 0.28),
    roundness: uniform(0.5, 0.85),
    grunge: uniform(0.05, 0.22),
    symmetry: uniform(0.6, 0.9),
    damage: odds(0.2, uniform(0.1, 0.35), 0),
  },
  shard: {
    size: uniform(0.65, 1.2),
    thickness: uniform(0.15, 0.45),
    roundness: uniform(0.0, 0.15),
    grunge: uniform(0.5, 0.9),
    symmetry: uniform(0.0, 0.35),
    damage: uniform(0.4, 0.85),
  },
  weird: {
    size: uniform(0.7, 1.4),
    thickness: pick(uniform(0.15, 0.4), uniform(0.6, 1.0)),
    roundness: uniform(0, 1),
    grunge: skew(0.2, 1.0, 0.7),
    symmetry: uniform(0, 0.5),
    damage: odds(0.5, uniform(0.25, 0.9), 0),
  },
} satisfies Record<string, SegmentTraits>;

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const normAngle = (a: number) => ((a % TAU) + TAU) % TAU;

/**
 * Computes half-extents `(halfW, halfH)` from `size` and `thickness` (0..1).
 * Higher `thickness` increases height while shortening length ("shorter means more thick").
 */
export function computeSegmentDimensions(size: number, thickness: number): SegmentDimensions {
  const aspect = lerp(0.16, 1.0, clamp(thickness, 0, 1));
  const halfW = (size * 0.5) / Math.pow(aspect, 0.3);
  const halfH = halfW * aspect;
  return { halfW, halfH };
}

/**
 * Superellipse radial distance at angle `theta` blending cleanly from
 * rectangle (`roundness = 0`) to ellipse/circle (`roundness = 1`).
 */
export function superellipseRadius(
  theta: number,
  halfW: number,
  halfH: number,
  roundness: number,
): number {
  const c = Math.abs(Math.cos(theta));
  const s = Math.abs(Math.sin(theta));
  const r = clamp(roundness, 0, 1);

  if (r <= 0.005) {
    const rx = c > 1e-9 ? halfW / c : Infinity;
    const ry = s > 1e-9 ? halfH / s : Infinity;
    return Math.min(rx, ry);
  }

  const p = 2 + 18 * Math.pow(1 - r, 2.2);
  const denom = Math.pow(Math.pow(c / halfW, p) + Math.pow(s / halfH, p), 1 / p);
  return denom > 1e-9 ? 1 / denom : Math.min(halfW, halfH);
}

/**
 * Samples the base polar contour around `(0, 0)`, injecting exact corner angles
 * when `roundness` is low so rectangular corners stay crisp.
 */
export function buildBaseContour(
  halfW: number,
  halfH: number,
  roundness: number,
  vertexCount = 36,
): PolarPoint[] {
  const n = Math.max(12, Math.round(vertexCount));
  const angles: number[] = [];

  for (let i = 0; i < n; i++) {
    angles.push((i / n) * TAU);
  }

  if (roundness < 0.45) {
    const cornerAlpha = Math.atan2(halfH, halfW);
    const corners = [
      cornerAlpha,
      Math.PI - cornerAlpha,
      Math.PI + cornerAlpha,
      TAU - cornerAlpha,
    ];
    const minSep = Math.min(0.05, (TAU / n) * 0.45);
    const filtered = angles.filter((a) =>
      corners.every((c) => Math.abs(wrapAngle(a - c)) > minSep),
    );
    filtered.push(...corners);
    filtered.sort((a, b) => a - b);
    return filtered.map((theta) => ({
      theta,
      r: superellipseRadius(theta, halfW, halfH, roundness),
    }));
  }

  return angles.map((theta) => ({
    theta,
    r: superellipseRadius(theta, halfW, halfH, roundness),
  }));
}

/**
 * Applies smooth geometric unevenness (taper, dorsal/ventral bulge, and low-order
 * organic warp) controlled by `1 - symmetry`.
 */
export function applySymmetryWarp(
  profile: PolarPoint[],
  symmetry: number,
  roundness: number,
  rng: Rng = Math.random,
): PolarPoint[] {
  const asym = 1 - clamp(symmetry, 0, 1);
  if (asym <= 0.005) return profile;

  const taperX = (rng() * 2 - 1) * 0.42 * asym;
  const bulgeY = (rng() * 2 - 1) * 0.3 * asym;
  const amp1 = 0.13 * asym * (0.4 + 0.6 * rng());
  const amp2 = 0.17 * asym * (0.4 + 0.6 * rng());
  const amp3 = 0.14 * asym * (0.4 + 0.6 * rng());
  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  const p3 = rng() * TAU;
  const rectFactor = 1 - 0.25 * clamp(roundness, 0, 1);

  return profile.map(({ theta, r }) => {
    const cx = Math.cos(theta);
    const sy = Math.sin(theta);

    const taper = 1 + taperX * cx * (0.35 + 0.65 * Math.abs(sy)) * rectFactor;
    const bulge = 1 + bulgeY * sy * (0.3 + 0.7 * Math.abs(cx));
    const harmonic =
      1 +
      amp1 * Math.cos(theta + p1) +
      amp2 * Math.cos(2 * theta + p2) +
      amp3 * Math.cos(3 * theta + p3);

    const mult = clamp(taper * bulge * harmonic, 0.3, 1.85);
    return { theta, r: r * mult };
  });
}

/**
 * Applies multi-octave radial noise, micro-roughness, and optional angular faceting.
 * Noise smoothly respects `symmetry` by blending quadrant-mirrored and free noise.
 */
export function applyGrunge(
  profile: PolarPoint[],
  grunge: number,
  symmetry: number,
  roundness: number,
  rng: Rng = Math.random,
): PolarPoint[] {
  const g = clamp(grunge, 0, 1);
  if (g <= 0.005) return profile;

  const sym = clamp(symmetry, 0, 1);
  const rness = clamp(roundness, 0, 1);

  // Even cosine harmonics over quadrant-folded angle are C^infinity smooth across axes
  const symOctaves = [2, 4, 6, 8].map((m) => ({
    m,
    amp: ((rng() * 2 - 1) * 0.2 * g) / Math.sqrt(m),
  }));

  const asymOctaves = [3, 5, 8, 13].map((k) => ({
    k,
    phase: rng() * TAU,
    amp: ((rng() * 2 - 1) * 0.24 * g) / Math.sqrt(k * 0.5),
  }));

  // Quadrant-mirrored jitter lookup table (bucketed by quadrant angle)
  const jitterAmp = Math.pow(g, 1.25) * lerp(0.18, 0.09, rness);
  const symJitterBins = 10;
  const symJitterTable = Array.from({ length: symJitterBins }, () => (rng() * 2 - 1) * jitterAmp);

  let next = profile.map(({ theta, r }) => {
    const thetaQuad = Math.atan2(Math.abs(Math.sin(theta)), Math.abs(Math.cos(theta)));

    let nSym = 0;
    for (const o of symOctaves) nSym += Math.cos(o.m * thetaQuad) * o.amp;

    let nAsym = 0;
    for (const o of asymOctaves) nAsym += Math.sin(o.k * theta + o.phase) * o.amp;

    const harmonicNoise = lerp(nAsym, nSym, sym);

    const qBin = Math.min(
      symJitterBins - 1,
      Math.floor((thetaQuad / (Math.PI * 0.5)) * symJitterBins),
    );
    const jSym = symJitterTable[qBin];
    const jAsym = (rng() * 2 - 1) * jitterAmp;
    const microJitter = lerp(jAsym, jSym, sym);

    const mult = clamp(1 + harmonicNoise + microJitter, 0.35, 1.85);
    return { theta, r: r * mult };
  });

  // Angular faceting: drop intermediate vertices when grungy & low-to-mid roundness
  const facetStrength = g * (1 - 0.65 * rness);
  if (facetStrength > 0.12 && next.length > 10) {
    const dropProb = clamp(facetStrength * 0.45, 0, 0.45);
    const dropBins = 8;
    const symDropTable = Array.from({ length: dropBins }, () => rng() < dropProb);

    const kept: PolarPoint[] = [];
    for (let i = 0; i < next.length; i++) {
      const p = next[i];
      const thetaQuad = Math.atan2(Math.abs(Math.sin(p.theta)), Math.abs(Math.cos(p.theta)));
      const qBin = Math.min(dropBins - 1, Math.floor((thetaQuad / (Math.PI * 0.5)) * dropBins));

      const drop = sym > 0.65 ? symDropTable[qBin] : rng() < dropProb;
      // Avoid dropping consecutive points or dropping below minimum vertex count
      const prevKept = kept.length > 0 && kept[kept.length - 1] === next[i - 1];
      if (!drop || !prevKept || next.length - (i + 1) + kept.length < 8) {
        kept.push(p);
      }
    }
    if (kept.length >= 6) next = kept;
  }

  return next;
}

/**
 * Carves localized damage features (concave V/U notches, cracks, and sheared planar cuts)
 * scaled by `damage` (0..1). Always preserves a positive inner radius so the polygon stays simple.
 */
export function applyDamage(
  profile: PolarPoint[],
  damage: number,
  roundness: number,
  grunge: number,
  rng: Rng = Math.random,
): PolarPoint[] {
  const dmg = clamp(damage, 0, 1);
  if (dmg <= 0.005 || profile.length < 4) return profile;

  const rness = clamp(roundness, 0, 1);
  const g = clamp(grunge, 0, 1);
  const minR = Math.min(...profile.map((p) => p.r)) * 0.25;
  const eventCount = Math.max(1, Math.round(1 + dmg * 3.0 + (rng() - 0.5)));

  let current = profile.map((p) => ({ ...p }));
  const usedAngles: number[] = [];

  for (let e = 0; e < eventCount; e++) {
    // Pick an impact angle biased away from previous hits when possible
    let thetaC = rng() * TAU;
    for (let attempt = 0; attempt < 6; attempt++) {
      const cand = rng() * TAU;
      if (usedAngles.every((u) => Math.abs(wrapAngle(cand - u)) > 0.55)) {
        thetaC = cand;
        break;
      }
    }
    usedAngles.push(thetaC);

    const shearProb = lerp(0.55, 0.25, rness);
    if (rng() < shearProb) {
      current = applyShearCut(current, thetaC, dmg, g, minR, rng);
    } else {
      current = applyConcaveNotch(current, thetaC, dmg, rness, g, minR, rng);
    }
  }

  return current;
}

function applyShearCut(
  profile: PolarPoint[],
  thetaC: number,
  damage: number,
  grunge: number,
  minR: number,
  rng: Rng,
): PolarPoint[] {
  const rAtHit = samplePolarRadius(profile, thetaC);
  const cutFrac = clamp(lerp(0.12, 0.42, damage) * (0.7 + 0.55 * rng()), 0.08, 0.55);
  const planeDist = Math.max(minR, rAtHit * (1 - cutFrac));
  const jagAmp = rAtHit * (0.02 + 0.04 * grunge) * (0.4 + 0.6 * damage);

  return profile.map(({ theta, r }) => {
    const delta = wrapAngle(theta - thetaC);
    const cosD = Math.cos(delta);
    if (cosD <= 0.2) return { theta, r };

    const maxAllowed = planeDist / cosD;
    if (r > maxAllowed) {
      const jagged = maxAllowed + (rng() * 2 - 1) * jagAmp;
      return { theta, r: Math.max(minR, Math.min(r, jagged)) };
    }
    return { theta, r };
  });
}

function applyConcaveNotch(
  profile: PolarPoint[],
  thetaC: number,
  damage: number,
  roundness: number,
  grunge: number,
  minR: number,
  rng: Rng,
): PolarPoint[] {
  const halfW = lerp(0.14, 0.4, rng()) * lerp(0.75, 1.15, damage);
  const depthFrac = clamp(lerp(0.16, 0.55, damage) * (0.7 + 0.5 * rng()), 0.1, 0.65);
  const exponent = lerp(1.15, 0.65, roundness * 0.7);

  // Inject crisp anchor vertices across the notch span
  const anchors = [
    normAngle(thetaC - halfW),
    normAngle(thetaC - halfW * 0.45),
    normAngle(thetaC),
    normAngle(thetaC + halfW * 0.45),
    normAngle(thetaC + halfW),
  ];
  const augmented = insertPolarSamples(profile, anchors);

  return augmented.map(({ theta, r }) => {
    const delta = Math.abs(wrapAngle(theta - thetaC));
    if (delta >= halfW) return { theta, r };

    const t = 1 - delta / halfW; // 0 at lip, 1 at center
    const profileDepth = Math.pow(t, exponent);
    const tooth = 1 + (rng() * 2 - 1) * (0.12 + 0.18 * grunge) * (1 - t * 0.3);
    const carved = r * (1 - depthFrac * profileDepth * tooth);
    return { theta, r: Math.max(minR, Math.max(r * 0.22, carved)) };
  });
}

function samplePolarRadius(profile: PolarPoint[], theta: number): number {
  const target = normAngle(theta);
  const n = profile.length;
  for (let i = 0; i < n; i++) {
    const a = profile[i];
    const b = profile[(i + 1) % n];
    const aT = a.theta;
    const bT = i + 1 < n ? b.theta : b.theta + TAU;
    const tNorm = target < aT ? target + TAU : target;
    if (tNorm >= aT && tNorm <= bT) {
      const span = bT - aT;
      if (span < 1e-6) return a.r;
      const u = (tNorm - aT) / span;
      return lerp(a.r, b.r, u);
    }
  }
  return profile[0].r;
}

function insertPolarSamples(profile: PolarPoint[], newAngles: number[]): PolarPoint[] {
  const out = profile.map((p) => ({ ...p }));
  const minSep = 0.015;

  for (const raw of newAngles) {
    const theta = normAngle(raw);
    const tooClose = out.some((p) => Math.abs(wrapAngle(p.theta - theta)) < minSep);
    if (!tooClose) {
      out.push({ theta, r: samplePolarRadius(out, theta) });
    }
  }

  out.sort((a, b) => a.theta - b.theta);
  return out;
}

/**
 * Converts a polar profile into a clean, centered, non-degenerate CCW polygon
 * safe for both `THREE.ShapeGeometry` and `RAPIER.ColliderDesc.convexHull`.
 */
export function finalizePolygon(profile: PolarPoint[], fallbackSize = 1): [number, number][] {
  const raw: [number, number][] = profile.map(({ theta, r }) => [
    r * Math.cos(theta),
    r * Math.sin(theta),
  ]);

  // Deduplicate near-identical consecutive vertices
  const verts: [number, number][] = [];
  const minDistSq = 1e-8;
  for (const pt of raw) {
    const prev = verts[verts.length - 1];
    if (!prev || (pt[0] - prev[0]) ** 2 + (pt[1] - prev[1]) ** 2 > minDistSq) {
      verts.push(pt);
    }
  }
  if (verts.length > 2) {
    const first = verts[0];
    const last = verts[verts.length - 1];
    if ((first[0] - last[0]) ** 2 + (first[1] - last[1]) ** 2 <= minDistSq) {
      verts.pop();
    }
  }

  if (verts.length < 3) {
    const r = Math.max(0.1, fallbackSize * 0.5);
    return [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ];
  }

  // Compute signed area & centroid via shoelace formula
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < verts.length; i++) {
    const [x0, y0] = verts[i];
    const [x1, y1] = verts[(i + 1) % verts.length];
    const cross = x0 * y1 - x1 * y0;
    twiceArea += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }

  if (Math.abs(twiceArea) < 1e-5) {
    const r = Math.max(0.1, fallbackSize * 0.5);
    return [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ];
  }

  if (twiceArea < 0) {
    verts.reverse();
    twiceArea = -twiceArea;
    cx = -cx;
    cy = -cy;
  }

  const inv = 1 / (3 * twiceArea);
  cx *= inv;
  cy *= inv;

  return verts.map(([x, y]) => [x - cx, y - cy]);
}

/**
 * Generates a `ColliderShape` and returns both the shape and the concrete
 * sampled traits used to construct it.
 */
export function genSegmentWithTraits(
  traits: Partial<SegmentTraits> = {},
  options: SegmentGenOptions = {},
): { shape: ColliderShape; traits: ResolvedSegmentTraits } {
  const rng = options.rng ?? (options.seed !== undefined ? createRng(options.seed) : Math.random);
  const resolved = resolveSegmentTraits(traits, rng);
  const allowPrimitives = options.allowPrimitives ?? true;

  const { halfW, halfH } = computeSegmentDimensions(resolved.size, resolved.thickness);

  if (
    allowPrimitives &&
    resolved.grunge <= 0.01 &&
    resolved.symmetry >= 0.99 &&
    resolved.damage <= 0.01
  ) {
    if (resolved.roundness >= 0.99 && resolved.thickness >= 0.98) {
      return {
        shape: { type: 'circle', radius: (halfW + halfH) * 0.5 },
        traits: resolved,
      };
    }
    if (resolved.roundness <= 0.01) {
      return {
        shape: { type: 'rect', width: halfW * 2, height: halfH * 2 },
        traits: resolved,
      };
    }
  }

  let profile = buildBaseContour(halfW, halfH, resolved.roundness, options.vertexCount ?? 36);
  profile = applySymmetryWarp(profile, resolved.symmetry, resolved.roundness, rng);
  profile = applyGrunge(profile, resolved.grunge, resolved.symmetry, resolved.roundness, rng);
  profile = applyDamage(profile, resolved.damage, resolved.roundness, resolved.grunge, rng);

  const vertices = finalizePolygon(profile, resolved.size);
  return {
    shape: { type: 'polygon', vertices },
    traits: resolved,
  };
}

/**
 * Generates a `ColliderShape` driven by `SegmentTraits` (all traits are
 * intermixable and support `Variable` distributions).
 */
export function genSegment(
  traits: Partial<SegmentTraits> = {},
  options: SegmentGenOptions = {},
): ColliderShape {
  return genSegmentWithTraits(traits, options).shape;
}
