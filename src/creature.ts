import RAPIER from '@dimforge/rapier2d-compat';
import type { Engine, Ticks } from './engine';
import type { Segment } from './segment';
import type { Vec2 } from './physics';
import { Layer, groups } from './physics';
import { Skeleton } from './skeleton';
import { IKSystem } from './systems/ik';
import { RootCompensation } from './systems/rootCompensation';

const OVERROTATE_THRESHOLD = (100 * Math.PI) / 180;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface CreatureJoint {
  joint: RAPIER.ImpulseJoint;
  segA: Segment;
  segB: Segment;
  anchorA: Vec2;
  anchorB: Vec2;
  angle: number;
  prevRawAngle: number;
  restAngle: number;
  targetAngle?: number;
  stiffness: number;
  damping: number;
}

export function flipJoint(cj: CreatureJoint) {
  return {
    joint: cj.joint,
    segA: cj.segB,
    segB: cj.segA,
    anchorA: cj.anchorB,
    anchorB: cj.anchorA,
    angle: -cj.angle,
    restAngle: -cj.restAngle,
    targetAngle: -cj.targetAngle,
    stiffness: cj.stiffness,
    damping: cj.damping,
  };
}
//should be in physics but im lazy

/**
 * Creature class, holds segments and joints.
 * addSegment(Segment):Segment - modifies a segment to be part of this creature(collision)
 * removeSegment(Segment) - re-enables collisions and disconnects all joints.
 * connect(Segment, Segment, Pos1, Pos2, angle) - connect two segments in creature
 * update(dt) - called on loop, applies the torques rn
 * dispose() - destroy
 */
export class Creature implements Ticks {
  public dontTick: boolean = false;
  readonly segments = new Set<Segment>();
  readonly joints: CreatureJoint[] = [];
  readonly collisionBit: number;
  private readonly ownsCollisionBit: boolean;
  readonly skeleton: Skeleton;
  readonly ikSolver: IKSystem;
  readonly rootCompensation: RootCompensation;

  straightenStiffness = 20000.0;
  straightenDamping = 1.5;

  overrotateThreshold = OVERROTATE_THRESHOLD;

  // joint limits
  maxJointTorque = 5000.0;
  maxRelAngVel = 40.0;
  bodyAngularDamping = 10.0;

  constructor(protected engine: Engine, collisionBit?: number) {
    this.ownsCollisionBit = collisionBit === undefined;
    this.collisionBit = collisionBit ?? engine.physics.allocateCreatureGroup();
    this.skeleton = new Skeleton();
    this.ikSolver = new IKSystem(this.engine, this.skeleton);
    this.rootCompensation = new RootCompensation(this);
  }

  addSegment(seg: Segment): Segment {
    this.segments.add(seg);
    seg.creature = this;
    seg.setCollisionGroup(this.collisionBit, 0xffff & ~this.collisionBit);
    seg.rigidBody.setAngularDamping(this.bodyAngularDamping);
    this.skeleton.addSegment(seg);
    return seg;
  }

  removeSegment(seg: Segment) {
    this.segments.delete(seg);
    seg.creature = null;

    seg.setCollisionGroup(Layer.PROP, 0xffff);

    for (let i = this.joints.length - 1; i >= 0; i--) {
      const j = this.joints[i];
      if (j.segA === seg || j.segB === seg) {
        this.engine.physics.removeJoint(j.joint);
        this.joints.splice(i, 1);
      }
    }
  }
  teleport(target: Vec2) {
    const first = this.segments.values().next().value as Segment | undefined;
    if (!first) return;

    const ref = first.rigidBody.translation();
    const dx = target.x - ref.x;
    const dy = target.y - ref.y;

    for (const seg of this.segments) {
      const rb = seg.rigidBody;
      const p = rb.translation();
      rb.setTranslation({ x: p.x + dx, y: p.y + dy }, true);
      rb.setLinvel({ x: 0, y: 0 }, true);
      rb.setAngvel(0, true);
      rb.resetForces(true);
      rb.resetTorques(true);
    }
  }
  addJoint(cj: CreatureJoint) {
    this.joints.push(cj);
    this.skeleton.addJoint(cj);
  }

  connect(a: Segment, b: Segment, anchorA: Vec2, anchorB: Vec2, restAngle = 0): CreatureJoint {
    const joint = this.engine.physics.revolute(a.rigidBody, b.rigidBody, anchorA, anchorB);
    const cj: CreatureJoint = {
      joint,
      segA: a,
      segB: b,
      angle: b.rigidBody.rotation() - a.rigidBody.rotation(),
      prevRawAngle: b.rigidBody.rotation() - a.rigidBody.rotation(),
      restAngle: restAngle,
      targetAngle: restAngle,
      anchorA: anchorA,
      anchorB: anchorB,
      stiffness: this.straightenStiffness,
      damping: this.straightenDamping,
    };
    this.addJoint(cj);
    return cj;
  }

  updateJointAngles() {
    for (const j of this.joints) {
      const a = j.segA.rigidBody;
      const b = j.segB.rigidBody;
      const relativeAngle = b.rotation() - a.rotation();
      const delta = relativeAngle - j.prevRawAngle;
      const closestDelta = wrapAngle(delta);
      j.angle = j.angle + closestDelta;
      j.prevRawAngle = relativeAngle;

      // Collapse full-revolution windups once within threshold of the target angle
      const target = j.targetAngle ?? j.restAngle;
      const wrappedOffset = wrapAngle(j.angle - target);
      if (Math.abs(wrappedOffset) < this.overrotateThreshold) {
        j.angle = target + wrappedOffset;
      }
    }
  }
  fixedUpdate(dt: number) {
    if (this.dontTick || dt <= 0) return;
    const impulses = this.engine.physics.solveJoints(
      dt,
      this.joints,
      this.maxJointTorque,
      this.maxRelAngVel,
    );
    if (this.engine.gui.inputs.forceCompensation)
      this.rootCompensation.apply(this.joints, impulses);
  }

  absorb(other: Creature) {
    for (const s of other.segments) {
      this.addSegment(s);
    }
    for (const j of other.joints) {
      this.addJoint(j);
    }
    other.joints.length = 0;
    other.segments.clear();
    this.engine.removeCreature(other);
  }

  dispose(keepSegments = false) {
    this.ikSolver.dispose();
    this.skeleton.segmentJoints.clear();
    this.skeleton.setRoot(null);

    // Joints
    for (const j of this.joints) this.engine.physics.removeJoint(j.joint);
    this.joints.length = 0;

    //Segments
    for (const seg of this.segments) {
      seg.creature = null;
      if (!keepSegments) this.engine.remove(seg);
      else seg.setCollisionGroup(Layer.PROP, 0xffff);
    }
    this.segments.clear();
    if (this.ownsCollisionBit) {
      this.engine.physics.deallocateCreatureGroup(this.collisionBit);
    }
    this.engine.creatures.delete(this);
  }
}
