import * as THREE from 'three';
import { Creature } from '../creature';
import { Engine } from '../engine';
import { ColliderShape, flat } from '../entity';
import { linkSegments } from '../link';
import { length, normalize, Vec2 } from '../physics';
import { Segment } from '../segment';
import { genSegment, genTriangle } from '../systems/limbgen';
import {
  boundingRadius,
  localSupportPoint,
  localThinnest,
  localWidest,
  worldSupportPoint,
  worldThinnest,
  worldWidest,
} from './placement';
import {
  BodyTraits,
  ChainTraits,
  ColorTraits,
  LegTraits,
  NeckTraits,
  SegmentTraits,
  clamp,
  curve,
  odds,
  pick,
  samplePositive,
  sampleUnit,
  sampleVariable,
  uniform,
} from './traits';

const FACING_WIDTH_RATIO = 1.78;
const TILT_RADIANS = (40 * Math.PI) / 180;
const RANDOM_LEG_STEP_RAD = (10 * Math.PI) / 180;

interface ResolvedColorConfig {
  colorA: number;
  colorB: number;
  gradient: number;
  randomness: number;
  uniqueness: number;
}

interface LimbColorSampler {
  sample(u: number): number;
}

export class CreatureGenerator {
  constructor(private engine: Engine) {}

  create(
    startPos: Vec2,
    bodyTraits: Partial<BodyTraits> = {},
    legTraits: Partial<LegTraits> = {},
    neckTraits: Partial<NeckTraits> = {},
    colorTraits: Partial<ColorTraits> = {},
  ) {
    const creature = this.engine.addCreature(new Creature(this.engine));
    const resolvedBody = resolveBodyTraits(bodyTraits);
    const resolvedLeg = resolveLegTraits(legTraits);
    const resolvedColors = resolveColorConfig(colorTraits);

    const bodySegs = this.createBody(creature, startPos, resolvedBody, resolvedColors);
    const attachments = legAttachments(bodySegs, resolvedBody.legDown, resolvedBody.legCount);
    const lowestBodyY = Math.min(...bodySegs.map((s) => s.rigidBody.translation().y));
    const baseGroundDist = samplePositive(resolvedLeg.groundDistance, 0.5);

    for (const { seg, dir } of attachments) {
      const extraDrop = Math.max(0, seg.rigidBody.translation().y - lowestBodyY);
      this.createLeg(
        creature,
        seg,
        dir,
        resolvedLeg,
        baseGroundDist + extraDrop,
        baseGroundDist,
        resolvedColors,
      );
    }

    const neckAnchor = bodySegs[bodySegs.length - 1];
    const neckSegs = this.createNeck(
      creature,
      neckAnchor,
      { x: -0.7, y: 0.7 },
      neckTraits,
      resolvedColors,
    );
    const headAnchor = neckSegs.length > 0 ? neckSegs[neckSegs.length - 1] : neckAnchor;
    this.createHead(creature, headAnchor, { x: -0.95, y: 0.25 }, resolvedColors);

    return creature;
  }

  createBody(
    creature: Creature,
    startPos: Vec2,
    traits: Partial<BodyTraits> = {},
    colorConfig?: ResolvedColorConfig,
  ): Segment[] {
    const resolved = resolveBodyTraits(traits);
    const tiltAngle =
      resolved.angle === 'flat'
        ? 0
        : resolved.angle === 'tilted'
          ? TILT_RADIANS
          : sampleVariable(resolved.angle);
    const direction = { x: -Math.cos(tiltAngle), y: Math.sin(tiltAngle) };

    const chainTraits = bodyToChainTraits(resolved, -tiltAngle);
    return this.createChain(creature, direction, chainTraits, null, startPos, colorConfig);
  }

  createLeg(
    creature: Creature,
    prev: Segment,
    direction: Vec2 = { x: 0, y: -1 },
    traits: Partial<LegTraits> = {},
    groundDistanceOverride?: number,
    baseDistanceForSize?: number,
    colorConfig?: ResolvedColorConfig,
  ): Segment[] {
    const resolved = resolveLegTraits(traits);
    const chainTraits = legToChainTraits(resolved, groundDistanceOverride, baseDistanceForSize);
    return this.createChain(creature, direction, chainTraits, prev, { x: 0, y: 0 }, colorConfig);
  }

  createNeck(
    creature: Creature,
    prev: Segment,
    direction: Vec2 = { x: -0.7, y: 0.7 },
    traits: Partial<NeckTraits> = {},
    colorConfig?: ResolvedColorConfig,
  ): Segment[] {
    const chainTraits = neckToChainTraits(traits);
    return this.createChain(creature, direction, chainTraits, prev, { x: 0, y: 0 }, colorConfig);
  }

  spawnHead(pos: Vec2, color?: number, headShape?: ColliderShape): Segment {
    const shape =
      headShape ??
      genSegment({
        size: uniform(0.7, 1.0),
        thickness: odds(0.75, 1, uniform(0.82, 1)),
        roundness: odds(0.75, 1, uniform(0.85, 1)),
        grunge: odds(0.75, 0, uniform(0, 0.12)),
        symmetry: odds(0.75, 1, uniform(0.85, 1)),
        warp: 0,
      });
    const resolvedColor = color ?? Math.floor(Math.random() * 0xffffff);

    const headSeg = this.engine.add(
      new Segment(this.engine, {
        x: pos.x,
        y: pos.y,
        shape,
        color: resolvedColor,
        density: 1,
        bodypart: 'head',
      }),
    );

    const headRadius =
      Math.min(length(localWidest(shape)), length(localThinnest(shape))) * 0.5;
    const eyeRadius = headRadius * sampleVariable(uniform(0.28, 0.42));
    const eyeWhite = new THREE.Mesh(new THREE.CircleGeometry(eyeRadius, 24), flat(0xffffff));
    eyeWhite.position.set(0, 0, 0.3);
    headSeg.graphics.add(eyeWhite);

    const pupilRadius = eyeRadius * sampleVariable(uniform(0.45, 0.65));
    const eyePupil = new THREE.Mesh(new THREE.CircleGeometry(pupilRadius, 20), flat(0x000000));
    const pupilOffset = (eyeRadius - pupilRadius) * 0.55;
    eyePupil.position.set(-pupilOffset, 0, 0.05);
    eyeWhite.add(eyePupil);

    if (Math.random() < 0.5) {
      const beakWidth = headRadius * sampleVariable(uniform(0.45, 0.8));
      const beakLength = headRadius * sampleVariable(uniform(0.75, 1.3));
      const beakShape = genTriangle(beakWidth, beakLength);
      if (beakShape.type === 'polygon') {
        const tri = new THREE.Shape(beakShape.vertices.map(([x, y]) => new THREE.Vector2(x, y)));
        const beakMesh = new THREE.Mesh(new THREE.ShapeGeometry(tri), flat(0xf2991f));
        beakMesh.rotation.z = Math.PI / 2;
        beakMesh.position.set(-headRadius * 0.85, 0, 0.18);
        headSeg.graphics.add(beakMesh);
      }
    }

    return headSeg;
  }

  createHead(
    creature: Creature,
    prev: Segment,
    direction: Vec2 = { x: -0.95, y: 0.25 },
    colorConfig?: ResolvedColorConfig,
  ): Segment {
    const spacing = 0.85;
    const colors = colorConfig ?? resolveColorConfig();
    const sampler = createLimbColorSampler(colors);

    const headShape = genSegment({
      size: uniform(0.7, 1.0),
      thickness: odds(0.75, 1, uniform(0.82, 1)),
      roundness: odds(0.75, 1, uniform(0.85, 1)),
      grunge: odds(0.75, 0, uniform(0, 0.12)),
      symmetry: odds(0.75, 1, uniform(0.85, 1)),
      warp: 0,
    });

    const pos = nextPosition(prev, headShape, spacing, direction);
    const headSeg = this.spawnHead(pos, sampler.sample(1), headShape);

    if (length(worldWidest(headSeg)) > FACING_WIDTH_RATIO * length(worldThinnest(headSeg)))
      orientToward(headSeg, prev);
    connectAdjacent(this.engine, prev, headSeg, spacing);
    creature.addSegment(headSeg);

    return headSeg;
  }

  createChain(
    creature: Creature,
    direction: Vec2,
    traits: Partial<ChainTraits> = {},
    prev: Segment | null = null,
    startPos = { x: 0, y: 0 },
    colorConfig?: ResolvedColorConfig,
  ): Segment[] {
    const segmentsCreated: Segment[] = [];
    const spacing = traits.spacing ?? 0.8;
    const bodypart = traits.bodypart ?? 'body';
    const colors =
      colorConfig ??
      resolveColorConfig({
        colorA: traits.paletteStart,
        colorB: traits.paletteEnd,
      });
    const sampler = createLimbColorSampler(colors);
    const baseAngle = Math.atan2(direction.y, direction.x);

    const isDistanceDriven = traits.groundDistance !== undefined;
    const targetDist = isDistanceDriven ? samplePositive(traits.groundDistance!, 0.2) : 0;
    const N = isDistanceDriven
      ? 20
      : Math.max(1, Math.round(samplePositive(traits.segAmount ?? 8, 1)));
    let remaining = targetDist;
    let traveled = 0;

    for (let i = 0; i < N && (!isDistanceDriven || i === 0 || remaining > 0); i++) {
      const u = isDistanceDriven ? clamp(traveled / targetDist, 0, 1) : N > 1 ? i / (N - 1) : 0;
      const shape = buildChainShape(traits, u);
      const uAngle = isDistanceDriven
        ? clamp((traveled + boundingRadius(shape) * spacing) / targetDist, 0, 1)
        : u;
      const stepAngle =
        baseAngle + (traits.angleCurve ? sampleVariable(traits.angleCurve(uAngle)) : 0);
      const stepDir = { x: Math.cos(stepAngle), y: Math.sin(stepAngle) };
      const pos = prev ? nextPosition(prev, shape, spacing, stepDir) : startPos;

      const seg = this.engine.add(
        new Segment(this.engine, {
          x: pos.x,
          y: pos.y,
          shape,
          rotation: !prev && traits.initialRotation !== undefined ? traits.initialRotation : 0,
          color: sampler.sample(u),
          density: 1,
          bodypart,
        }),
      );

      if (prev) {
        if (length(worldWidest(seg)) > FACING_WIDTH_RATIO * length(worldThinnest(seg)))
          orientToward(seg, prev);
        connectAdjacent(this.engine, prev, seg, spacing);
      }
      creature.addSegment(seg);
      segmentsCreated.push(seg);

      if (isDistanceDriven) {
        const stepDist =
          i === 0
            ? supportExtent(seg, stepDir) * 2 * spacing
            : Math.hypot(
                seg.rigidBody.translation().x - prev!.rigidBody.translation().x,
                seg.rigidBody.translation().y - prev!.rigidBody.translation().y,
              );
        traveled += stepDist;
        remaining -= stepDist;
      }

      prev = seg;
    }

    return segmentsCreated;
  }
}

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function toCurve(v: number | curve | undefined, fallback: curve): curve {
  if (v === undefined) return fallback;
  return typeof v === 'function' ? v : () => v;
}

function resolveBodyTraits(traits: Partial<BodyTraits> = {}): BodyTraits {
  const size = traits.size ?? pickOne(['small', 'big', 'long'] as const);
  const legCount =
    traits.legCount ??
    (size === 'long'
      ? pickOne([2, 4, 6, 8] as const)
      : size === 'big'
        ? pickOne([2, 4] as const)
        : 2);
  const defaultThickness = size === 'long' ? uniform(0.4, 0.75) : uniform(0.45, 0.95);
  return {
    angle: traits.angle ?? pickOne(['flat', 'tilted'] as const),
    legCount,
    legDown: traits.legDown ?? pickOne(['even', 'wide', 'out', 'close', 'random'] as const),
    size,
    segSize: traits.segSize,
    segAmount: traits.segAmount,
    segments: {
      roundness: uniform(0.25, 0.95),
      grunge: uniform(0.05, 0.3),
      symmetry: uniform(0.55, 0.95),
      warp: uniform(0, 0.25),
      thickness: defaultThickness,
      ...traits.segments,
    },
  };
}

function bodyToChainTraits(traits: BodyTraits, initialRotation: number): ChainTraits {
  let segAmount = traits.segAmount;
  let segSize: curve;

  if (traits.size === 'small') {
    segAmount ??= 1;
    segSize = toCurve(traits.segSize, () => uniform(0.95, 1.35));
  } else if (traits.size === 'big') {
    segAmount ??= pick(1, 2);
    segSize = toCurve(traits.segSize, () => uniform(1.75, 2.45));
  } else {
    segAmount ??= uniform(5, 9);
    segSize = toCurve(traits.segSize, (u) => 0.65 + 0.25 * Math.sin(u * Math.PI));
  }

  return {
    segments: traits.segments,
    segSize,
    segAmount,
    bodypart: 'body',
    initialRotation,
  };
}

function resolveLegTraits(traits: Partial<LegTraits> = {}): LegTraits {
  return {
    thickness: traits.thickness ?? pickOne(['random', 'regular', 'skinny', 'tapered'] as const),
    placementCurve:
      traits.placementCurve ??
      pickOne(['straight', 'round', 'knee', 'storkknee', 'random'] as const),
    groundDistance: traits.groundDistance ?? uniform(1.6, 3.0),
    segAmount: traits.segAmount ?? pick(2, 3, 4),
    segSize: traits.segSize,
    segments: {
      roundness: uniform(0.15, 0.85),
      grunge: uniform(0.05, 0.25),
      symmetry: uniform(0.55, 0.95),
      warp: uniform(0, 0.2),
      ...traits.segments,
    },
  };
}

function legToChainTraits(
  traits: LegTraits,
  groundDistanceOverride?: number,
  baseDistanceForSize?: number,
): ChainTraits {
  const groundDistance = groundDistanceOverride ?? traits.groundDistance;
  const distSample = baseDistanceForSize ?? samplePositive(groundDistance, 0.5);
  const segCount = Math.max(1, Math.round(samplePositive(traits.segAmount ?? 3, 1)));
  const baseScale = clamp(distSample / segCount / 1.1, 0.3, 1.4);

  let segSize: curve;
  let thicknessCurve: curve;

  switch (traits.thickness) {
    case 'skinny':
      segSize = toCurve(traits.segSize, () => baseScale * 0.85);
      thicknessCurve = () => uniform(0.14, 0.28);
      break;
    case 'tapered':
      segSize = toCurve(traits.segSize, (u) => baseScale * (1.25 - 0.65 * u));
      thicknessCurve = (u) => 0.6 - 0.4 * u;
      break;
    case 'random':
      segSize = toCurve(traits.segSize, () => baseScale * sampleVariable(uniform(0.7, 1.25)));
      thicknessCurve = () => uniform(0.16, 0.82);
      break;
    case 'regular':
    default:
      segSize = toCurve(traits.segSize, () => baseScale);
      thicknessCurve = () => traits.segments.thickness ?? uniform(0.35, 0.55);
      break;
  }

  return {
    segments: traits.segments,
    segSize,
    segAmount: segCount,
    thicknessCurve,
    angleCurve: buildLegAngleCurve(traits.placementCurve),
    groundDistance,
    bodypart: 'leg',
  };
}

function buildLegAngleCurve(placementCurve: LegTraits['placementCurve']): curve {
  switch (placementCurve) {
    case 'straight':
      return () => 0;
    case 'round': {
      const sign = Math.random() < 0.5 ? 1 : -1;
      const span = sampleVariable(uniform(0.45, 0.9)) * sign;
      return (u) => (0.5 - u) * span;
    }
    case 'knee': {
      const bend = sampleVariable(uniform(0.35, 0.55));
      return (u) => (u < 0.5 ? -bend : bend);
    }
    case 'storkknee': {
      const bend = sampleVariable(uniform(0.35, 0.55));
      return (u) => (u < 0.5 ? bend : -bend);
    }
    case 'random': {
      let acc = 0;
      return () => {
        acc += (Math.random() * 2 - 1) * RANDOM_LEG_STEP_RAD;
        return acc;
      };
    }
  }
}

function neckToChainTraits(traits: Partial<NeckTraits> = {}): ChainTraits {
  const thicknessMode = traits.thickness ?? 'tapered';
  const placement = traits.placementCurve ?? 'round';

  let thicknessCurve: curve;
  switch (thicknessMode) {
    case 'skinny':
      thicknessCurve = () => uniform(0.15, 0.3);
      break;
    case 'tapered':
      thicknessCurve = (u) => 0.55 - 0.25 * u;
      break;
    case 'random':
      thicknessCurve = () => uniform(0.2, 0.8);
      break;
    case 'regular':
    default:
      thicknessCurve = () => traits.segments?.thickness ?? uniform(0.35, 0.55);
      break;
  }

  let angleCurve: curve;
  if (placement === 'round') {
    const span = sampleVariable(uniform(0.25, 0.6));
    angleCurve = (u) => (u - 0.5) * span;
  } else if (placement === 's') {
    angleCurve = (u) => Math.sin(u * Math.PI * 2) * 0.35;
  } else if (placement === 'random') {
    let acc = 0;
    angleCurve = () => {
      acc += (Math.random() * 2 - 1) * RANDOM_LEG_STEP_RAD;
      return acc;
    };
  } else {
    angleCurve = () => traits.angle ?? 0;
  }

  return {
    segments: {
      roundness: uniform(0.35, 0.85),
      grunge: uniform(0.05, 0.2),
      symmetry: uniform(0.65, 0.95),
      warp: uniform(0, 0.15),
      ...traits.segments,
    },
    segSize: traits.segSize ?? ((u) => 0.62 - 0.15 * u),
    segAmount: traits.segAmount ?? pick(2, 3),
    thicknessCurve,
    angleCurve,
    groundDistance: traits.length,
    bodypart: 'neck',
  };
}

function legAttachments(
  bodySegs: Segment[],
  legDown: BodyTraits['legDown'],
  legCount: number,
): Array<{ seg: Segment; dir: Vec2 }> {
  const n = bodySegs.length;
  if (n === 0 || legCount <= 0) return [];

  const entries: Array<{ idx: number; dx: number }> = [];
  for (let i = 0; i < legCount; i++) {
    const f = legCount > 1 ? i / (legCount - 1) : 0.5;
    let idx = 0;
    let dx = 0;

    switch (legDown) {
      case 'wide':
        idx = Math.round(f * (n - 1));
        dx = 0.25 * (1 - 2 * f);
        break;
      case 'out':
        idx = Math.round(f * (n - 1));
        dx = 0.55 * (1 - 2 * f);
        break;
      case 'close':
        idx = Math.round((0.35 + 0.3 * f) * (n - 1));
        dx = 0.12 * (1 - 2 * f);
        break;
      case 'random':
        idx = Math.floor(Math.random() * n);
        dx = sampleVariable(uniform(-0.35, 0.35));
        break;
      case 'even':
      default: {
        const margin = legCount <= 2 ? 0.28 : 0.08;
        const u = margin + (1 - 2 * margin) * f;
        idx = Math.round(u * (n - 1));
        dx = 0;
        break;
      }
    }

    entries.push({ idx, dx });
  }

  const byIdx = new Map<number, number[]>();
  entries.forEach((e, i) => {
    const list = byIdx.get(e.idx) ?? [];
    list.push(i);
    byIdx.set(e.idx, list);
  });

  for (const group of byIdx.values()) {
    if (group.length <= 1) continue;
    const span = Math.min(0.65, 0.22 * (group.length - 1));
    group.forEach((entryIndex, posInGroup) => {
      const t = posInGroup / (group.length - 1);
      entries[entryIndex].dx += (0.5 - t) * span;
    });
  }

  return entries.map(({ idx, dx }) => ({
    seg: bodySegs[idx],
    dir: { x: dx, y: -1 },
  }));
}

function buildChainShape(traits: Partial<ChainTraits>, u: number): ColliderShape {
  const base = traits.segments ?? {};
  const sizeMult = traits.segSize ? samplePositive(traits.segSize(u), 0.05) : 1;
  const baseSize = base.size !== undefined ? samplePositive(base.size, 0.05) : 1;
  const segTraits: Partial<SegmentTraits> = {
    ...base,
    size: baseSize * sizeMult,
  };
  if (traits.thicknessCurve) {
    segTraits.thickness = sampleUnit(traits.thicknessCurve(u));
  }
  return genSegment(segTraits);
}

function supportExtent(seg: Segment, dir: Vec2): number {
  const d = normalize(dir);
  const pos = seg.rigidBody.translation();
  const p = worldSupportPoint(seg, d);
  return Math.max(0.05, (p.x - pos.x) * d.x + (p.y - pos.y) * d.y);
}

function nextShapeExtent(shape: ColliderShape, dir: Vec2): number {
  const d = normalize(dir);
  const widest = localWidest(shape);
  const thinnest = localThinnest(shape);
  if (length(widest) > FACING_WIDTH_RATIO * length(thinnest)) {
    return Math.max(0.05, length(widest) * 0.5);
  }
  const p = localSupportPoint(shape, d);
  return Math.max(0.05, Math.abs(p.x * d.x + p.y * d.y));
}

function orientToward(seg: Segment, prev: Segment) {
  const pos = seg.rigidBody.translation();
  const prevPos = prev.rigidBody.translation();
  const dx = prevPos.x - pos.x;
  const dy = prevPos.y - pos.y;
  if (Math.hypot(dx, dy) < 1e-6) return;

  const widest = worldWidest(seg);
  if (Math.hypot(widest.x, widest.y) < 1e-6) return;

  const desiredAngle = Math.atan2(dy, dx);
  const currentAngle = Math.atan2(widest.y, widest.x);
  let delta = Math.atan2(
    Math.sin(desiredAngle - currentAngle),
    Math.cos(desiredAngle - currentAngle),
  );
  if (seg.shape.type === 'rect') {
    const ninetyDegInRad = Math.PI / 2;
    delta = Math.round(delta / ninetyDegInRad) * ninetyDegInRad;
  }
  seg.rigidBody.setRotation(seg.rigidBody.rotation() + delta, true);
}

function nextPosition(
  prev: Segment,
  nextShape: ColliderShape,
  spacing: number,
  dir = { x: -1, y: 0 },
): Vec2 {
  const prevR = supportExtent(prev, dir);
  const nextR = nextShapeExtent(nextShape, dir);
  const pos = prev.rigidBody.translation();

  const distance = (prevR + nextR) * spacing;
  dir = normalize(dir);
  return {
    x: pos.x + distance * dir.x,
    y: pos.y + distance * dir.y,
  };
}

function connectAdjacent(engine: Engine, a: Segment, b: Segment, spacing = 1) {
  const posA = a.rigidBody.translation();
  const posB = b.rigidBody.translation();

  const dx = posB.x - posA.x;
  const dy = posB.y - posA.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-6) return;

  const dir = {
    x: dx / distance,
    y: dy / distance,
  };

  const pA = worldSupportPoint(a, dir);
  const pB = worldSupportPoint(b, { x: -dir.x, y: -dir.y });

  const worldA = {
    x: posA.x + (pA.x - posA.x) * spacing,
    y: posA.y + (pA.y - posA.y) * spacing,
  };

  const worldB = {
    x: posB.x + (pB.x - posB.x) * spacing,
    y: posB.y + (pB.y - posB.y) * spacing,
  };

  linkSegments(engine, a, b, worldA, worldB);
}

function resolveColorConfig(traits: Partial<ColorTraits> = {}): ResolvedColorConfig {
  const [genA, genB] = relatedColors();
  return {
    colorA: traits.colorA ?? genA,
    colorB: traits.colorB ?? genB,
    gradient: sampleUnit(traits.gradient ?? uniform(0.4, 1.0)),
    randomness: sampleUnit(traits.randomness ?? uniform(0.0, 0.35)),
    uniqueness: sampleUnit(traits.uniqueness ?? uniform(0.0, 0.5)),
  };
}

function createLimbColorSampler(cfg: ResolvedColorConfig): LimbColorSampler {
  const hueShift = (Math.random() * 2 - 1) * 50 * cfg.uniqueness;
  const lightShift = (Math.random() * 2 - 1) * 0.14 * cfg.uniqueness;
  const mixA = Math.random() * 0.65 * cfg.uniqueness;
  const mixB = Math.random() * 0.65 * cfg.uniqueness;

  const limbStart = shiftColorHSL(gradientRGB(mixA, cfg.colorA, cfg.colorB), hueShift, lightShift);
  const limbEnd = shiftColorHSL(gradientRGB(mixB, cfg.colorB, cfg.colorA), hueShift, lightShift);
  const limbBaseT = cfg.uniqueness > 0 ? Math.random() * cfg.uniqueness + 0.5 * (1 - cfg.uniqueness) : 0.5;

  return {
    sample(u: number): number {
      const gradT = limbBaseT + (u - limbBaseT) * cfg.gradient;
      const t = clamp(gradT + (Math.random() * 2 - 1) * 0.55 * cfg.randomness, 0, 1);
      const base = gradientRGB(t, limbStart, limbEnd);
      if (cfg.randomness <= 1e-4) return base;
      const segHueJitter = (Math.random() * 2 - 1) * 35 * cfg.randomness;
      const segLightJitter = (Math.random() * 2 - 1) * 0.14 * cfg.randomness;
      return shiftColorHSL(base, segHueJitter, segLightJitter);
    },
  };
}

function relatedColors(): [number, number] {
  const h1 = Math.random() * 360;
  const offset = (Math.random() < 0.5 ? 1 : -1) * (25 + Math.random() * 65);
  const h2 = (h1 + offset + 360) % 360;
  const s1 = 0.45 + Math.random() * 0.45;
  const s2 = clamp(s1 + (Math.random() - 0.5) * 0.3, 0.3, 0.95);
  const l1 = 0.4 + Math.random() * 0.28;
  const l2 = clamp(l1 + (l1 > 0.52 ? -1 : 1) * (0.15 + Math.random() * 0.22), 0.16, 0.8);
  return [hslToRGB(h1, s1, l1), hslToRGB(h2, s2, l2)];
}

function shiftColorHSL(color: number, dh: number, dl: number): number {
  const [h, s, l] = rgbToHSL(color);
  return hslToRGB((h + dh + 360) % 360, s, clamp(l + dl, 0.08, 0.92));
}

function rgbToHSL(color: number): [number, number, number] {
  const r = ((color >> 16) & 0xff) / 255;
  const g = ((color >> 8) & 0xff) / 255;
  const b = (color & 0xff) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  const l = (max + min) / 2;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = 60 * (((g - b) / delta) % 6);
        break;
      case g:
        h = 60 * ((b - r) / delta + 2);
        break;
      case b:
        h = 60 * ((r - g) / delta + 4);
        break;
    }
  }

  return [(h + 360) % 360, s, l];
}

function hslToRGB(h: number, s: number, l: number): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return (
    (Math.round((r + m) * 255) << 16) |
    (Math.round((g + m) * 255) << 8) |
    Math.round((b + m) * 255)
  );
}

function gradientRGB(t: number, start: number, end: number): number {
  const channels = (color: number) => [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];

  const a = channels(start);
  const b = channels(end);

  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);

  return (r << 16) | (g << 8) | bl;
}
