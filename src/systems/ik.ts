import type { Engine, Ticks } from '../engine';
import type { Skeleton, TreeNode } from '../skeleton';
import type { CreatureJoint } from '../creature';
import type { Segment } from '../segment';
import { Layer, groups, localToWorld, type Vec2, add, sub, length, sqrlength, dot, div } from '../physics';
import { clamp } from 'three/src/math/MathUtils.js';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class IKSystem implements Ticks {
  public dontTick = false;

  iterations = 10;
  tolerance = 0.01;
  IK_ANGLE_LIMIT = 50;
  solveDeltaTime = 0;
  legSampleInterval = 0.15;
  effectorLocal: Vec2 = { x: 0, y: 0 };

  private endEffector: TreeNode | null = null;
  private elapsed = 0;
  private legSampleElapsed = 0.15;
  private legTargets = new Map<Segment, Vec2>();

  constructor(
    private engine: Engine,
    private skeleton: Skeleton,
  ) {
    this.solveDeltaTime = engine.gui.inputs.ikDeltaTime;
    engine.miscTicks.add(this);
  }

  dispose() {
    this.release();
    this.clearLegTargets();
    this.engine.miscTicks.delete(this);
  }

  target(): Vec2 {
    const mouse = this.engine.inputs.mouseWorld();
    return { x: mouse.x, y: mouse.y };
  }

  clearLegTargets() {
    for (const seg of this.legTargets.keys()) {
      const node = this.skeleton.nodes.get(seg);
      if (node) this.restoreChainTargets(node);
    }
    this.legTargets.clear();
    this.legSampleElapsed = this.legSampleInterval;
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

    const legIKEnabled = this.engine.gui.inputs.legIK;
    if (!legIKEnabled && this.legTargets.size > 0) {
      this.clearLegTargets();
    }

    if (legIKEnabled) {
      this.legSampleElapsed += dt;
      if (this.legSampleElapsed >= this.legSampleInterval) {
        this.legSampleElapsed %= this.legSampleInterval;
        this.sampleLegTargets();
      }
    }

    const leaf = this.endEffector;
    const hasLegTargets = legIKEnabled && this.legTargets.size > 0;
    if (!leaf && !hasLegTargets) return;

    this.elapsed += dt;
    if (this.elapsed < this.solveDeltaTime) return;
    this.elapsed = this.solveDeltaTime > 0 ? this.elapsed % this.solveDeltaTime : 0;

    if (leaf) {
      this.solve(this.buildChain(leaf), this.target());
    }
    if (hasLegTargets) {
      for (const [seg, target] of this.legTargets) {
        const node = this.skeleton.nodes.get(seg);
        if (node) this.solve(this.buildChain(node), target);
      }
    }
  }

  // --------- Helpers ----------
  private closestHead(p: Vec2): TreeNode | null {
    let best: TreeNode | null = null;
    let bestD = Infinity;
    for (const node of this.skeleton.nodes.values()) {
      if (!node.parent || node.segment.bodypart !== 'head') continue;
      const t = node.segment.rigidBody.translation();
      const d = (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
    return best;
  }

  private computeCom(): Vec2 {
    let totalMass = 0;
    let cx = 0;
    let cy = 0;
    for (const seg of this.skeleton.nodes.keys()) {
      const rb = seg.rigidBody;
      const m = rb.mass();
      const p = rb.translation();
      totalMass += m;
      cx += p.x * m;
      cy += p.y * m;
    }
    return totalMass > 0 ? { x: cx / totalMass, y: cy / totalMass } : { x: 0, y: 0 };
  }

  private sampleLegTargets() {
    const legLeaves: TreeNode[] = [];
    for (const leaf of this.skeleton.leafNodes) {
      if (leaf.parent && leaf.segment.bodypart === 'leg') {
        legLeaves.push(leaf);
      }
    }
    if (legLeaves.length === 0) return;

    const com = this.computeCom();
    let avgFootX = 0;
    for (const leaf of legLeaves) {
      avgFootX += leaf.segment.rigidBody.translation().x;
    }
    avgFootX /= legLeaves.length;

    const comOffsetX = clamp(-(com.x - avgFootX) * 0.35, -0.45, 0.45);
    const groundMask = groups(0xffff, Layer.GROUND);

    for (const leaf of legLeaves) {
      const chain = this.buildChain(leaf);
      if (chain.length < 2) continue;

      const footPos = leaf.segment.rigidBody.translation();
      const hipPos = chain[0].segment.rigidBody.translation();
      const rayOrigin = { x: footPos.x, y: footPos.y + 0.5 };
      const hitDist = this.engine.physics.castRay(rayOrigin, { x: 0, y: -1 }, 12, groundMask);
      if (hitDist === null) continue;

      const groundY = rayOrigin.y - hitDist;
      this.legTargets.set(leaf.segment, {
        x: hipPos.x + comOffsetX,
        y: groundY + 0.1,
      });
    }
  }

  private buildChain(leaf: TreeNode): TreeNode[] {
    const chain: TreeNode[] = [];
    let n: TreeNode | null | undefined = leaf;
    const legOnly = leaf.segment.bodypart === 'leg';
    while (n) {
      chain.push(n);
      if (legOnly && n.segment.bodypart !== 'leg') break;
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

  private restoreChainTargets(leaf: TreeNode | null) {
    let seg = leaf;
    const legOnly = leaf?.segment.bodypart === 'leg';
    while (seg && seg.parent) {
      seg.parentJoint.joint.targetAngle = seg.parentJoint.joint.restAngle;
      if (legOnly && seg.parent.segment.bodypart !== 'leg') break;
      seg = seg.parent;
    }
  }

  private restoreTargets() {
    this.restoreChainTargets(this.endEffector);
  }

  private release() {
    this.restoreTargets();
    this.endEffector = null;
  }
  private attach() {
    const p = this.target();
    const candidate = this.closestHead(p);
    if (!candidate) {
      this.endEffector = null;
      return;
    }
    const t = candidate.segment.rigidBody.translation();
    const myDist = (t.x - p.x) ** 2 + (t.y - p.y) ** 2;
    for (const c of this.engine.creatures) {
      if (c.ikSolver === this) continue;
      for (const node of c.skeleton.nodes.values()) {
        if (!node.parent || node.segment.bodypart !== 'head') continue;
        const nt = node.segment.rigidBody.translation();
        if ((nt.x - p.x) ** 2 + (nt.y - p.y) ** 2 < myDist) {
          this.endEffector = null;
          return;
        }
      }
    }
    this.endEffector = candidate;
  }
}
