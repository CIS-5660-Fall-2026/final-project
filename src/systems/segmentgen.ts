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
    grunge: uniform(0.0, 0.1),
    symmetry: 0,
    warp: uniform(0.0, 0.8),
  },
  pebble: {
    size: uniform(0.5, 1.0),
    thickness: uniform(0.55, 0.95),
    roundness: uniform(0.75, 1.0),
    grunge: uniform(0.1, 0.3),
    symmetry: uniform(0.55, 0.9),
    warp: 0,
  },
  ellipse: {
    size: uniform(0.8, 1.25),
    thickness: uniform(0.25, 0.7),
    roundness: uniform(0.8, 1.0),
    grunge: uniform(0.05, 0.25),
    symmetry: uniform(0.65, 0.95),
    warp: 0,
  },
  rect: {
    size: uniform(0.7, 1.3),
    thickness: uniform(0.2, 0.8),
    roundness: 0,
    grunge: 0,
    symmetry: 1,
    warp: 0,
  },
  circle: {
    size: uniform(0.5, 1.3),
    thickness: 1,
    roundness: 1,
    grunge: 0,
    symmetry: 1,
    warp: 0,
  },
  brick: {
    size: uniform(0.8, 1.2),
    thickness: uniform(0.35, 0.65),
    roundness: uniform(0.0, 0.18),
    grunge: uniform(0.15, 0.4),
    symmetry: uniform(0.7, 0.95),
    warp: odds(0.35, uniform(0.1, 0.35), 0),
  },
  bone: {
    size: uniform(0.85, 1.35),
    thickness: uniform(0.12, 0.28),
    roundness: uniform(0.5, 0.85),
    grunge: uniform(0.05, 0.22),
    symmetry: uniform(0.6, 0.9),
    warp: odds(0.3, uniform(0.1, 0.4), 0),
  },
  shard: {
    size: uniform(0.65, 1.2),
    thickness: uniform(0.15, 0.45),
    roundness: uniform(0.0, 0.15),
    grunge: uniform(0.5, 0.9),
    symmetry: uniform(0.0, 0.35),
    warp: uniform(0.2, 0.65),
  },
  weird: {
    size: uniform(0.7, 1.4),
    thickness: pick(uniform(0.15, 0.4), uniform(0.6, 1.0)),
    roundness: uniform(0, 1),
    grunge: skew(0.2, 1.0, 0.7),
    symmetry: uniform(0, 0.5),
    warp: uniform(0.3, 1.0),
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
    const corners = [cornerAlpha, Math.PI - cornerAlpha, Math.PI + cornerAlpha, TAU - cornerAlpha];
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
 * Applies low-frequency, wavy radial displacement.
 * Higher `warp` increases the wave frequency (and gently scales amplitude).
 */
export function applyWarp(
  profile: PolarPoint[],
  warp: number,
  symmetry: number,
  rng: Rng = Math.random,
): PolarPoint[] {
  const w = clamp(warp, 0, 1);
  if (w <= 0.005) return profile;

  const sym = clamp(symmetry, 0, 1);
  const freqFloat = lerp(2.0, 6.0, w);
  const kLow = Math.floor(freqFloat);
  const kHigh = Math.ceil(freqFloat);
  const frac = freqFloat - kLow;

  const p1 = rng() * TAU;
  const p2 = rng() * TAU;
  const amp = lerp(0.08, 0.22, Math.pow(w, 0.75));

  const mLow = Math.max(1, Math.round(freqFloat * 0.5));
  const mHigh = mLow + 1;
  const s1 = rng() < 0.5 ? -1 : 1;
  const s2 = rng() < 0.5 ? -1 : 1;

  return profile.map(({ theta, r }) => {
    const waveAsymPrimary =
      (1 - frac) * Math.sin(kLow * theta + p1) + frac * Math.sin(kHigh * theta + p1);
    const waveAsymSecondary = 0.45 * Math.sin((kLow + 1) * theta + p2);
    const waveAsym = waveAsymPrimary + waveAsymSecondary;

    const thetaQuad = Math.atan2(Math.abs(Math.sin(theta)), Math.abs(Math.cos(theta)));
    const waveSym =
      s1 * ((1 - frac) * Math.cos(2 * mLow * thetaQuad) + frac * Math.cos(2 * mHigh * thetaQuad)) +
      0.4 * s2 * Math.cos(2 * (mLow + 1) * thetaQuad);

    const wave = lerp(waveAsym, waveSym, sym * 0.85);
    const mult = clamp(1 + wave * amp, 0.35, 1.75);
    return { theta, r: r * mult };
  });
}

/**
 * Applies multi-octave radial noise and micro-roughness.
 * Above `grunge = 0.6`, randomly erases vertices with increasing probability,
 * never removing more than half of the original points.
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
    amp: ((rng() * 2 - 1) * 0.13 * g) / Math.sqrt(m),
  }));

  const asymOctaves = [3, 5, 8, 13].map((k) => ({
    k,
    phase: rng() * TAU,
    amp: ((rng() * 2 - 1) * 0.16 * g) / Math.sqrt(k * 0.5),
  }));

  // Quadrant-mirrored jitter lookup table (bucketed by quadrant angle)
  const jitterAmp = Math.pow(g, 1.4) * lerp(0.13, 0.06, rness);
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

    const mult = clamp(1 + harmonicNoise + microJitter, 0.4, 1.75);
    return { theta, r: r * mult };
  });

  // Above grunge = 0.6, erase vertices at an increasingly random chance, up to half of original points
  if (g > 0.6 && next.length > 4) {
    const eraseT = clamp((g - 0.6) / 0.4, 0, 1);
    const eraseProb = lerp(0.1, 0.85, eraseT);
    const maxErased = Math.min(Math.floor(next.length * 0.5), next.length - 4);

    const order = next.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }

    const removed = new Set<number>();
    for (const idx of order) {
      if (removed.size >= maxErased) break;
      if (rng() < eraseProb) removed.add(idx);
    }

    next = next.filter((_, i) => !removed.has(i));
  }

  return next;
}

/**
 * Projects concave inward vertices toward the convex hull boundary.
 * `maxConcavity = 0` produces a strictly convex contour; `1` leaves concavities untouched.
 */
export function enforceConvexity(profile: PolarPoint[], maxConcavity: number): PolarPoint[] {
  const c = clamp(maxConcavity, 0, 1);
  if (c >= 0.999 || profile.length < 3) return profile;

  const pts: [number, number][] = profile.map(({ theta, r }) => [
    r * Math.cos(theta),
    r * Math.sin(theta),
  ]);
  const hull = convexHull2D(pts);
  if (hull.length < 3) return profile;

  return profile.map(({ theta, r }) => {
    const dx = Math.cos(theta);
    const dy = Math.sin(theta);
    const rHull = rayConvexHullRadius(dx, dy, hull);
    if (rHull <= r) return { theta, r };
    return { theta, r: lerp(rHull, r, c) };
  });
}

function convexHull2D(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: [number, number][] = [];
  for (const pt of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0)
      lower.pop();
    lower.push(pt);
  }
  const upper: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const pt = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0)
      upper.pop();
    upper.push(pt);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function rayConvexHullRadius(dx: number, dy: number, hull: [number, number][]): number {
  let bestT = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i];
    const [bx, by] = hull[(i + 1) % hull.length];
    const ex = bx - ax;
    const ey = by - ay;
    const denom = dx * ey - dy * ex;
    if (Math.abs(denom) < 1e-9) continue;
    const t = (ax * ey - ay * ex) / denom;
    const u = (ax * dy - ay * dx) / denom;
    if (t > 0 && u >= -1e-5 && u <= 1 + 1e-5 && t < bestT) {
      bestT = t;
    }
  }
  return Number.isFinite(bestT) ? bestT : 0;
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
    resolved.warp <= 0.01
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
  profile = applyWarp(profile, resolved.warp, resolved.symmetry, rng);
  profile = applyGrunge(profile, resolved.grunge, resolved.symmetry, resolved.roundness, rng);

  const extremeWarp = clamp((resolved.warp - 0.75) / 0.25, 0, 1);
  const extremeGrunge = clamp((resolved.grunge - 0.75) / 0.25, 0, 1);
  const maxConcavity = Math.pow(Math.max(extremeWarp, extremeGrunge), 1.5);
  // profile = enforceConvexity(profile, maxConcavity);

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
