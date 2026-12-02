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
export class CreatureGenerator {
  constructor(private engine: Engine) {}

  create(startPos: Vec2) {
    const creature = this.engine.addCreature(new Creature(this.engine));
    const segs = this.createChain(creature, { x: -1, y: 0 }, 1, null, startPos);
    this.createChain(creature, { x: 0, y: -1 }, 0.4, segs[2]);
    this.createChain(creature, { x: 0, y: -1 }, 0.4, segs[5]);

    return creature;
  }

  createChain(
    creature: Creature,
    direction: Vec2,
    scale: number = 1,
    prev: Segment | null = null,
    startPos = { x: 0, y: 0 },
  ): Segment[] {
    const segmentsCreated: Segment[] = [];
    const N = 8 * scale;
    const spacing = 0.8;
    const paletteStart = 0x4ecdc4;
    const paletteEnd = 0x10330e;

    const shapeFuncs = [genRock, genElipse, genRectangle, genCircle];
    const chfunc = shapeFuncs[Math.floor(Math.random() * shapeFuncs.length)];
    for (let i = 0; i < N; i++) {
      const shape: ColliderShape = scaleShape(chfunc(), 0.5 + 0.5 * scale);
      const pos = prev ? nextPosition(prev, shape, spacing, direction) : startPos;

      const seg = this.engine.add(
        new Segment(this.engine, {
          x: pos.x,
          y: pos.y,
          shape: shape,
          color: gradientRGB(i / (N - 1), paletteStart, paletteEnd),
          density: 1,
        }),
      );

      if (prev) {
        if (length(worldWidest(seg)) > FACING_WIDTH_RATIO * length(worldThinnest(seg)))
          orientToward(seg, prev);
        connectAdjacent(this.engine, prev, seg, spacing);
      }
      creature.addSegment(seg);
      segmentsCreated.push(seg);
      prev = seg;
    }
    return segmentsCreated;
  }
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
  const prevR = boundingRadius(prev.shape);
  const nextR = boundingRadius(nextShape);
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

  // Optionally inset the anchors toward their respective centers.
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

// COLOR
function gradient(u: number, start: number, end: number): number {
  const toHSL = (color: number): [number, number, number] => {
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
  };

  const a = toHSL(start);
  const b = toHSL(end);

  // Shortest path around the hue circle
  let dh = ((b[0] - a[0] + 540) % 360) - 180;

  const h = (a[0] + dh * u + 360) % 360;
  const s = a[1] + (b[1] - a[1]) * u;
  const l = a[2] + (b[2] - a[2]) * u;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r = 0,
    g = 0,
    bl = 0;

  if (h < 60) [r, g, bl] = [c, x, 0];
  else if (h < 120) [r, g, bl] = [x, c, 0];
  else if (h < 180) [r, g, bl] = [0, c, x];
  else if (h < 240) [r, g, bl] = [0, x, c];
  else if (h < 300) [r, g, bl] = [x, 0, c];
  else [r, g, bl] = [c, 0, x];

  return (
    (Math.round((r + m) * 255) << 16) |
    (Math.round((g + m) * 255) << 8) |
    Math.round((bl + m) * 255)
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
