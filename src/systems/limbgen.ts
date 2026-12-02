import { Engine } from '../engine';
import { ColliderShape } from '../entity';
import { Vec2 } from '../physics';
import { Segment } from '../segment';
import { SegmentTraits } from '../creatures/traits';
import { SEGMENT_PRESETS, SegmentGenOptions, genSegment } from './segmentgen';

export * from './segmentgen';

export function spawnSegment(engine: Engine, position: Vec2, shape: ColliderShape): Segment {
  const seg = new Segment(engine, {
    x: position.x,
    y: position.y,
    shape,
    color: Math.floor(Math.random() * 0xffffff),
  });
  engine.add(seg);
  return seg;
}

export function scaleShape(c: ColliderShape, s: number): ColliderShape {
  switch (c.type) {
    case 'circle':
      c.radius *= s;
      return c;
    case 'rect':
      c.height *= s;
      c.width *= s;
      return c;
    case 'polygon':
      c.vertices = c.vertices.map(([x, y]) => [x * s, y * s]);
      return c;
  }
}

export function genTriangle(width: number, height: number): ColliderShape {
  const hw = width / 2;
  const hh = height / 2;
  const lean = 0
  return {
    type: 'polygon',
    vertices: [
      [-hw, -hh], // bottom left
      [hw, -hh], // bottom right
      [lean*hw, hh], // apex
    ],
  };
}

export function genCircle(
  overrides: Partial<SegmentTraits> = {},
  options?: SegmentGenOptions,
): ColliderShape {
  return genSegment({ ...SEGMENT_PRESETS.circle, ...overrides }, options);
}

export function genRectangle(
  overrides: Partial<SegmentTraits> = {},
  options?: SegmentGenOptions,
): ColliderShape {
  return genSegment({ ...SEGMENT_PRESETS.rect, ...overrides }, options);
}

export function genRock(
  overrides: Partial<SegmentTraits> = {},
  options?: SegmentGenOptions,
): ColliderShape {
  return genSegment({ ...SEGMENT_PRESETS.rock, ...overrides }, options);
}

export function genWeird(
  overrides: Partial<SegmentTraits> = {},
  options?: SegmentGenOptions,
): ColliderShape {
  return genSegment({ ...SEGMENT_PRESETS.weird, ...overrides }, options);
}

export function genElipse(
  overrides: Partial<SegmentTraits> = {},
  options?: SegmentGenOptions,
): ColliderShape {
  return genSegment({ ...SEGMENT_PRESETS.ellipse, ...overrides }, options);
}
