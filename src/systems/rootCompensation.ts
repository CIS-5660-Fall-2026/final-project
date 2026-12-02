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

    rootBody.applyTorqueImpulse(0.9 * impulses[0], true);
  }
}
