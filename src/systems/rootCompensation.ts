
import type { Creature, CreatureJoint } from '../creature';
import type { TreeNode } from '../skeleton';
import { localToWorld } from '../physics';
import type { Vec2 } from '../physics';

type PathJoint = {
  joint: CreatureJoint;
  parent: TreeNode;
  child: TreeNode;
};

export class RootCompensation {
  constructor(private creature: Creature) {}

  apply(joints: CreatureJoint[], impulses: number[]) {
    const rootSegment = this.creature.skeleton.root;
    if (!rootSegment) return;

    const rootBody = rootSegment.rigidBody;
    if (!rootBody.isDynamic()) return;

    const nodes = this.creature.skeleton.nodes;
    const rootNode = nodes.get(rootSegment);
    if (!rootNode) return;

    // Find all joints belonging to the root-connected hierarchy.
    const paths = new Map<TreeNode, PathJoint[]>();
    const childByJoint = new Map<CreatureJoint, TreeNode>();
    const treeJoints = new Set<CreatureJoint>();

    for (const node of nodes.values()) {
      const path: PathJoint[] = [];
      let current = node;

      while (current.parent) {
        const joint = current.parentJoint?.joint;
        if (joint) {
          path.push({
            joint,
            parent: current.parent,
            child: current,
          });
          treeJoints.add(joint);
          childByJoint.set(joint, current);
        }
        current = current.parent;
      }

      paths.set(node, path);
    }

    const inputIndices = new Map<CreatureJoint, number>();
    joints.forEach((joint, i) => inputIndices.set(joint, i));

    const activeJoints = joints.filter(j => treeJoints.has(j));
    const n = activeJoints.length;
    if (n === 0) return;

    const jointIndices = new Map<CreatureJoint, number>();
    activeJoints.forEach((joint, i) => jointIndices.set(joint, i));

    // D: joint-space mass matrix.
    // B: coupling between root coordinates and joint coordinates.
    const D = Array.from({ length: n }, () => new Float64Array(n));
    const B = Array.from({ length: 3 }, () => new Float64Array(n));

    const rootCom = rootBody.worldCom();

    for (const node of nodes.values()) {
      const body = node.segment.rigidBody;
      if (!body.isDynamic()) continue;

      const mass = body.mass();
      const inertia = body.effectiveAngularInertia();
      if (mass <= 0) continue;

      const com = body.worldCom();

      const rx = com.x - rootCom.x;
      const ry = com.y - rootCom.y;
      const rootThetaX = -ry;
      const rootThetaY = rx;

      const jvX = new Float64Array(n);
      const jvY = new Float64Array(n);
      const onPath = new Uint8Array(n);

      for (const edge of paths.get(node)!) {
        const index = jointIndices.get(edge.joint);
        if (index === undefined) continue;

        const parentBody = edge.parent.segment.rigidBody;
        const anchor =
        edge.joint.segA === edge.parent.segment
            ? edge.joint.anchorA
            : edge.joint.anchorB;

        const pivot = localToWorld(parentBody, anchor);

        onPath[index] = 1;
        jvX[index] = -(com.y - pivot.y);
        jvY[index] = com.x - pivot.x;
      }

      for (let j = 0; j < n; j++) {
        if (!onPath[j]) continue;

        B[0][j] += mass * jvX[j];
        B[1][j] += mass * jvY[j];
        B[2][j] += mass * (rootThetaX * jvX[j] + rootThetaY * jvY[j]) + inertia;

        for (let k = 0; k < n; k++) {
          if (!onPath[k]) continue;
          D[j][k] += mass * (jvX[j] * jvX[k] + jvY[j] * jvY[k]) + inertia;
        }
      }
    }

    // Convert solver impulses into impulses for the
    // skeleton's child-relative joint coordinates.
    const J = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const joint = activeJoints[i];
      const inputIndex = inputIndices.get(joint)!;
      const child = childByJoint.get(joint)!; 

      const sign = joint.segB === child.segment ? 1 : -1;
      J[i] = sign * impulses[inputIndex];
    }

    const x = solveLinear(D, J); // joint-rate change with the root held still
    if (!x) return;

    // Impulse needed to hold the root still: lambda = +B * D^-1 * J
    const lambda = new Float64Array(3);
    for (let r = 0; r < 3; r++) {
      for (let j = 0; j < n; j++) {
        lambda[r] += B[r][j] * x[j];
      }
    }

    if (![...lambda].every(Number.isFinite)) return;

    const s = (globalThis as any).compScale ?? 1;
    rootBody.applyImpulse({ x: lambda[0] * s, y: lambda[1] * s }, true);
    rootBody.applyTorqueImpulse(lambda[2] * s, true);
  }
}

function solveLinear(
  matrix: Float64Array[],
  rhs: Float64Array,
): Float64Array | null {
  const n = rhs.length;
  const a = matrix.map((row, i) => [
    ...row,
    rhs[i],
  ]);

  let scale = 0;
  for (const row of matrix) {
    for (const value of row) scale = Math.max(scale, Math.abs(value));
  }
  if (scale === 0) return null;

  for (let col = 0; col < n; col++) {
    // Partial pivoting.
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) {
        pivot = row;
      }
    }

    if (Math.abs(a[pivot][col]) < scale * 1e-10) return null;

    [a[col], a[pivot]] = [a[pivot], a[col]];

    const divisor = a[col][col];
    for (let k = col; k <= n; k++) {
      a[col][k] /= divisor;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;

      const factor = a[row][col];
      for (let k = col; k <= n; k++) {
        a[row][k] -= factor * a[col][k];
      }
    }
  }

  return Float64Array.from(a.map(row => row[n]));
}
