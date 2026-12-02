import { Creature } from '../creature';
import { Engine } from '../engine';
import { ColliderShape } from '../entity';
import { linkSegments } from '../link';
import { length, normalize, Vec2 } from '../physics';
import { Segment } from '../segment';
import { genSegment } from '../systems/limbgen';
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
  LegTraits,
  NeckTraits,
  SegmentTraits,
  clamp,
  curve,
  pick,
  samplePositive,
  sampleUnit,
  sampleVariable,
  uniform,
} from './traits';

const FACING_WIDTH_RATIO = 1.78;
const TILT_RADIANS = (40 * Math.PI) / 180;
const RANDOM_LEG_STEP_RAD = (10 * Math.PI) / 180;

export class CreatureGenerator {
  constructor(private engine: Engine) {}

  create(
    startPos: Vec2,
    bodyTraits: Partial<BodyTraits> = {},
    legTraits: Partial<LegTraits> = {},
  ) {
    const creature = this.engine.addCreature(new Creature(this.engine));
    const resolvedBody = resolveBodyTraits(bodyTraits);
    const resolvedLeg = resolveLegTraits(legTraits);

    const bodySegs = this.createBody(creature, startPos, resolvedBody);
    const attachments = legAttachments(bodySegs, resolvedBody.legDown);
    const lowestBodyY = Math.min(...bodySegs.map((s) => s.rigidBody.translation().y));
    const baseGroundDist = samplePositive(resolvedLeg.groundDistance, 0.5);

    for (const { seg, dir } of attachments) {
      const extraDrop = Math.max(0, seg.rigidBody.translation().y - lowestBodyY);
      this.createLeg(creature, seg, dir, resolvedLeg, baseGroundDist + extraDrop, baseGroundDist);
    }

    return creature;
  }

  createBody(
    creature: Creature,
    startPos: Vec2,
    traits: Partial<BodyTraits> = {},
  ): Segment[] {
    const resolved = resolveBodyTraits(traits);
    const tiltAngle =
      resolved.angle === 'flat'
        ? 0
        : resolved.angle === 'tilted'
          ? TILT_RADIANS
          : sampleVariable(resolved.angle);
    const direction = { x: -Math.cos(tiltAngle), y: -Math.sin(tiltAngle) };

    const chainTraits = bodyToChainTraits(resolved, tiltAngle);
    return this.createChain(creature, direction, chainTraits, null, startPos);
  }

  createLeg(
    creature: Creature,
    prev: Segment,
    direction: Vec2 = { x: 0, y: -1 },
    traits: Partial<LegTraits> = {},
    groundDistanceOverride?: number,
    baseDistanceForSize?: number,
  ): Segment[] {
    const resolved = resolveLegTraits(traits);
    const chainTraits = legToChainTraits(resolved, groundDistanceOverride, baseDistanceForSize);
    return this.createChain(creature, direction, chainTraits, prev);
  }

  createNeck(
    creature: Creature,
    prev: Segment,
    direction: Vec2 = { x: 0.5, y: 0.866 },
    traits: Partial<NeckTraits> = {},
  ): Segment[] {
    const chainTraits = neckToChainTraits(traits);
    return this.createChain(creature, direction, chainTraits, prev);
  }

  createChain(
    creature: Creature,
    direction: Vec2,
    traits: Partial<ChainTraits> = {},
    prev: Segment | null = null,
    startPos = { x: 0, y: 0 },
  ): Segment[] {
    const segmentsCreated: Segment[] = [];
    const spacing = traits.spacing ?? 0.8;
    const bodypart = traits.bodypart ?? 'body';
    const paletteStart = traits.paletteStart ?? 0x4ecdc4;
    const paletteEnd = traits.paletteEnd ?? 0x10330e;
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
          color: gradientRGB(u, paletteStart, paletteEnd),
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
  const defaultThickness = size === 'long' ? uniform(0.4, 0.75) : uniform(0.45, 0.95);
  return {
    angle: traits.angle ?? pickOne(['flat', 'tilted'] as const),
    legCount: traits.legCount ?? 2,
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

function bodyToChainTraits(traits: BodyTraits, tiltAngle: number): ChainTraits {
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
    initialRotation: tiltAngle,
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
      return (u) => (u < 0.5 ? bend : -bend);
    }
    case 'storkknee': {
      const bend = sampleVariable(uniform(0.35, 0.55));
      return (u) => (u < 0.5 ? -bend : bend);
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
  const placement = traits.placementCurve ?? 'straight';

  let thicknessCurve: curve;
  switch (thicknessMode) {
    case 'skinny':
      thicknessCurve = () => uniform(0.15, 0.3);
      break;
    case 'tapered':
      thicknessCurve = (u) => 0.55 - 0.3 * u;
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
    const span = sampleVariable(uniform(0.4, 0.8));
    angleCurve = (u) => (u - 0.5) * span;
  } else if (placement === 's') {
    angleCurve = (u) => Math.sin(u * Math.PI * 2) * 0.4;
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
      roundness: uniform(0.25, 0.85),
      grunge: uniform(0.05, 0.25),
      symmetry: uniform(0.6, 0.95),
      warp: uniform(0, 0.2),
      ...traits.segments,
    },
    segSize: traits.segSize ?? ((u) => 0.7 - 0.2 * u),
    segAmount: traits.segAmount ?? pick(2, 3, 4),
    thicknessCurve,
    angleCurve,
    groundDistance: traits.length,
    bodypart: 'neck',
  };
}

function legAttachments(
  bodySegs: Segment[],
  legDown: BodyTraits['legDown'],
): Array<{ seg: Segment; dir: Vec2 }> {
  const n = bodySegs.length;
  if (n === 0) return [];

  if (n === 1) {
    const spread =
      legDown === 'out'
        ? 0.55
        : legDown === 'wide'
          ? 0.35
          : legDown === 'close'
            ? 0.12
            : 0.22;
    return [
      { seg: bodySegs[0], dir: { x: spread, y: -1 } },
      { seg: bodySegs[0], dir: { x: -spread, y: -1 } },
    ];
  }

  switch (legDown) {
    case 'wide':
      return [
        { seg: bodySegs[0], dir: { x: 0.15, y: -1 } },
        { seg: bodySegs[n - 1], dir: { x: -0.15, y: -1 } },
      ];
    case 'out':
      return [
        { seg: bodySegs[0], dir: { x: 0.5, y: -1 } },
        { seg: bodySegs[n - 1], dir: { x: -0.5, y: -1 } },
      ];
    case 'close': {
      const mid = Math.floor((n - 1) / 2);
      const i0 = mid;
      const i1 = Math.min(n - 1, mid + 1);
      return [
        { seg: bodySegs[i0], dir: { x: 0.08, y: -1 } },
        { seg: bodySegs[i1], dir: { x: -0.08, y: -1 } },
      ];
    }
    case 'random': {
      const i0 = Math.floor(Math.random() * n);
      const i1 = (i0 + 1 + Math.floor(Math.random() * (n - 1))) % n;
      return [
        { seg: bodySegs[i0], dir: { x: sampleVariable(uniform(-0.35, 0.35)), y: -1 } },
        { seg: bodySegs[i1], dir: { x: sampleVariable(uniform(-0.35, 0.35)), y: -1 } },
      ];
    }
    case 'even':
    default: {
      let i0 = Math.round((n - 1) * 0.28);
      let i1 = Math.round((n - 1) * 0.72);
      if (i0 === i1) {
        i0 = 0;
        i1 = n - 1;
      }
      return [
        { seg: bodySegs[i0], dir: { x: 0, y: -1 } },
        { seg: bodySegs[i1], dir: { x: 0, y: -1 } },
      ];
    }
  }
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

function gradientRGB(t: number, start: number, end: number): number {
  const channels = (color: number) => [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];

  const a = channels(start);
  const b = channels(end);

  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);

  return (r << 16) | (g << 8) | bl;
}
