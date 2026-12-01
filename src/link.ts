// link.ts
import type { Engine } from './engine';
import type { Segment } from './segment';
import type { Vec2 } from './physics';
import { worldToLocal } from './physics';
import { Creature } from './creature';

/** Connects a and b at the given world points, merging/creating creatures as needed. */
export function linkSegments(engine: Engine, a: Segment, b: Segment, worldA: Vec2, worldB: Vec2) {
  let creature = a.creature ?? b.creature;

  if (a.creature && b.creature) {
    if (a.creature === b.creature) return null;
    const parent = a.creature.segments.size >= b.creature.segments.size ? a.creature : b.creature;
    const child = a.creature.segments.size >= b.creature.segments.size ? b.creature : a.creature;
    parent.absorb(child);
    creature = parent;
  } else if (!creature) {
    creature = new Creature(engine);
    engine.addCreature(creature);
  }

  if (!a.creature) creature.addSegment(a);
  if (!b.creature) creature.addSegment(b);

  return creature.connect(
    a,
    b,
    worldToLocal(a.rigidBody, worldA),
    worldToLocal(b.rigidBody, worldB),
    -a.rigidBody.rotation() + b.rigidBody.rotation(),
  );
}
