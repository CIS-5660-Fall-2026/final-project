import type { Engine, Ticks } from '../engine';
import type { Skeleton, TreeNode } from '../skeleton';
import type { CreatureJoint } from '../creature';
import type { Segment } from '../segment';
import { localToWorld, type Vec2, add, sub, length, sqrlength, dot, div } from '../physics';
import { clamp } from 'three/src/math/MathUtils.js';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class IKSystem implements Ticks {
  public dontTick = false;

  iterations = 10;
  tolerance = 0.01;
  IK_ANGLE_LIMIT = 50;
  solveDeltaTime = 0;
  effectorLocal: Vec2 = { x: 0, y: 0 };

  private endEffector: TreeNode | null = null;
  private elapsed = 0;

  constructor(
    private engine: Engine,
    private skeleton: Skeleton,
  ) {
    this.solveDeltaTime = engine.gui.inputs.ikDeltaTime;
    engine.miscTicks.add(this);
  }

  dispose() {
    this.release();
    this.engine.miscTicks.delete(this);
  }

  target(): Vec2 {
    const mouse = this.engine.inputs.mouseWorld();
    return { x: mouse.x, y: mouse.y };
  }

  fixedUpdate(dt: number): void {
    if (this.engine.inputs.justPressedFixed('k')) {
      this.attach();
      this.elapsed = this.solveDeltaTime;
    }
    if (this.engine.inputs.justReleasedFixed('k')) {
      this.release();
      this.elapsed = 0;
    }

    const leaf = this.endEffector;
    if (!leaf) return;

    this.elapsed += dt;
    if (this.elapsed < this.solveDeltaTime) return;
    this.elapsed = this.solveDeltaTime > 0 ? this.elapsed % this.solveDeltaTime : 0;

    const target = this.target();
    this.solve(this.buildChain(leaf), target);
  }

  // --------- Helpers ----------
  private closestLeaf(p: Vec2): TreeNode | null {
    let best: TreeNode | null = null;
    let bestD = Infinity;
    for (const leaf of this.skeleton.leafNodes) {
      if (!leaf.parent) continue;
      const t = leaf.segment.rigidBody.translation();
      const d = (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = leaf;
      }
    }
    return best;
  }

  private buildChain(leaf: TreeNode): TreeNode[] {
    const chain: TreeNode[] = [];
    let n = leaf;
    while (n) {
      chain.push(n);
      n = n.parent;
    }
    return chain.reverse();
  }

  private pivotWorld(node: TreeNode): Vec2 {
    const oj = node.parentJoint!;
    return localToWorld(
      node.parent!.segment.rigidBody,
      oj.flipped ? oj.joint.anchorB : oj.joint.anchorA,
    );
  }

  private rotateAbout(v: Vec2, p: Vec2, c: number, s: number) {
    const dx = v.x - p.x;
    const dy = v.y - p.y;
    v.x = p.x + dx * c - dy * s;
    v.y = p.y + dx * s + dy * c;
  }

  //
  private faceTarget(target: Vec2, root: Vec2, ee: Vec2): number | null {
    //shoulder
    const r_target = sub(target, root);
    const r_arm = sub(ee, root);
    if (sqrlength(r_target) < 0.0001 || sqrlength(r_arm) < 0.0001) {
      return null;
    }
    return Math.atan2(r_arm.x * r_target.y - r_arm.y * r_target.x, dot(r_arm, r_target));
  }

  private solve(chain: TreeNode[], target: Vec2) {
    const n = chain.length;
    if (n < 2) return;

    // copy of all the world positions of the joints
    const jointworldoffset = chain.map((c) => c.segment.rigidBody.rotation());
    const angles = chain
      .slice(1)
      .map((c) =>
        c.parentJoint!.flipped ? -c.parentJoint!.joint.angle : c.parentJoint!.joint.angle,
      );
    // angles.pop();//first one is aalways null
    const eff = localToWorld(chain[n - 1].segment.rigidBody, this.effectorLocal);
    const pivots: Vec2[] = chain
      .slice(1)
      .map((c, i) => this.pivotWorld(c))
      .concat([eff]);
    //root pv1, angle1, pv2, angle2, pv3, angle3, .... eff
    // CCD
    for (let it = 0; it < this.iterations; it++) {
      for (let i = n - 2; i >= 0; i--) {
        const p = pivots[i];
        const want = 0.4 * (this.faceTarget(target, p, pivots[n - 1]) ?? 0);
        const next = clamp(angles[i] + want, -this.IK_ANGLE_LIMIT, this.IK_ANGLE_LIMIT);
        const delta = next - angles[i];

        // everything downstream of joint i rotates about it
        const c = Math.cos(delta),
          s = Math.sin(delta);
        angles[i] += delta;

        for (let k = i + 1; k < n; k++) {
          this.rotateAbout(pivots[k], p, c, s);
        }
      }
      if (Math.hypot(pivots[n - 1].x - target.x, pivots[n - 1].y - target.y) < this.tolerance)
        break;
    }

    for (let i = 0; i < n - 1; i++) {
      const oj = chain[i + 1].parentJoint!;
      const rel = oj.flipped ? -angles[i] : angles[i];
      oj.joint.targetAngle = rel;
    }
  }

  private restoreTargets() {
    let seg = this.endEffector;
    while (seg && seg.parent) {
      seg.parentJoint.joint.targetAngle = seg.parentJoint.joint.restAngle;
      seg = seg.parent;
    }
  }

  private release() {
    this.restoreTargets();
    this.endEffector = null;
  }
  private attach() {
    this.endEffector = this.closestLeaf(this.target());
  }
}
