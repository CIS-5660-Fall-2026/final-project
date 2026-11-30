import type { Engine, Ticks } from '../engine';
import type { Skeleton, TreeNode } from '../skeleton';
import type { CreatureJoint } from '../creature';
import type { Segment } from '../segment';
import { localToWorld, type Vec2 } from '../physics';
import { Vector3 } from 'three';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class IKSystem implements Ticks {
  public dontTick = false;

  iterations = 10;
  tolerance = 0.01;
  effectorLocal: Vec2 = { x: 0, y: 0 };

  private endEffector: TreeNode | null = null;

  constructor(
    private engine: Engine,
    private skeleton: Skeleton,
  ) {
    engine.miscTicks.add(this);
  }

  dispose() {
    this.release();
    this.engine.miscTicks.delete(this);
  }

  target() : Vec2{
    const mouse = this.engine.inputs.mouseWorld();
    return { x: mouse.x, y: mouse.y };
  }

  fixedUpdate(_dt: number): void {
    if(this.engine.inputs.justPressedFixed('k')){
      this.attach();
    }
    if(this.engine.inputs.justReleasedFixed('k')){
      this.release();
    }
    
    const target = this.target();
    let leaf = this.endEffector;
    if (!leaf) return;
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
    while (n){ 
      chain.push(n);
      n = n.parent;
    };
    return chain.reverse();
  }

  private pivotWorld(node: TreeNode): Vec2 {
    const oj = node.parentJoint!;
    return localToWorld(
      node.parent!.segment.rigidBody,
      oj.flipped ? oj.joint.anchorA : oj.joint.anchorB,
    );
  }

  private solve(chain: TreeNode[], target: Vec2) {
    const n = chain.length;
    if (n < 2) return;

    // copy of all the world positions of the joints
    const angles = chain.map((c) => c.segment.rigidBody.rotation());
    const pivots: Vec2[] = chain.map((c, i) => (i === 0 ? { x: 0, y: 0 } : this.pivotWorld(c)));
    const eff = localToWorld(chain[n - 1].segment.rigidBody, this.effectorLocal);

    const rotateAbout = (v: Vec2, p: Vec2, c: number, s: number) => {
      const dx = v.x - p.x;
      const dy = v.y - p.y;
      v.x = p.x + dx * c - dy * s;
      v.y = p.y + dx * s + dy * c;
    };

    // CCD
    for (let it = 0; it < this.iterations; it++) {
      for (let i = n - 1; i >= 1; i--) {
        const p = pivots[i];
        const ex = eff.x - p.x, ey = eff.y - p.y;
        const tx = target.x - p.x, ty = target.y - p.y;
        if (ex * ex + ey * ey < 1e-12 || tx * tx + ty * ty < 1e-12) continue;

        const delta = wrap(Math.atan2(ty, tx) - Math.atan2(ey, ex));
        const c = Math.cos(delta), s = Math.sin(delta);

        // everything downstream of joint i rotates about it
        for (let k = i; k < n; k++) {
          angles[k] += delta;
          if (k > i) rotateAbout(pivots[k], p, c, s);
        }
        rotateAbout(eff, p, c, s);
      }
      if (Math.hypot(eff.x - target.x, eff.y - target.y) < this.tolerance) break;
    }

    // convert world angles to joint angles
    for (let i = 1; i < n; i++) {
      const oj = chain[i].parentJoint!;
      
      const rel = oj.flipped ? angles[i] - angles[i - 1] : angles[i - 1] - angles[i];

      oj.joint.targetAngle = wrap(rel);
    }
  }

  private restoreTargets() {
    let seg = this.endEffector;
    while(seg && seg.parent){
      seg.parentJoint.joint.targetAngle = seg.parentJoint.joint.restAngle;
      seg = seg.parent;
    }
  }

  private release() {
    this.restoreTargets();
    this.endEffector = null;
  }
  private attach(){
    this.endEffector = this.closestLeaf(this.target());
  }
}