import type { CreatureJoint } from './creature';
import type { Segment } from './segment';

export interface SkeletonNode {
  segment: Segment;
  parent: SkeletonNode | null;
  parentJoint: CreatureJoint | null;
  children: SkeletonNode[];
}

export class Skeleton {
  readonly segmentJoints = new Map<Segment, CreatureJoint[]>();
  readonly nodes = new Map<Segment, SkeletonNode>();

  constructor(){

  }

  root: Segment | null = null;

  addSegment(s: Segment) {
    if (!this.segmentJoints.has(s)) this.segmentJoints.set(s, []);
  }

  removeSegment(s: Segment) {
    for (const j of [...(this.segmentJoints.get(s) ?? [])]) this.removeJoint(j);

    this.segmentJoints.delete(s);

    if (this.root === s) this.root = null;

    this.rebuildHierarchy();
  }

  addJoint(j: CreatureJoint) {
    this.addSegment(j.segA);
    this.addSegment(j.segB);

    this.segmentJoints.get(j.segA)!.push(j);
    this.segmentJoints.get(j.segB)!.push(j);

    this.rebuildHierarchy();
  }

  removeJoint(j: CreatureJoint): void;
  removeJoint(a: Segment, b: Segment): void;
  removeJoint(jOrA: CreatureJoint | Segment, b?: Segment) {
    const joints = b ? (this.segmentJoints.get(jOrA as Segment) ?? []) : [jOrA as CreatureJoint];

    for (const j of joints) {
      if (b && j.segA !== b && j.segB !== b) continue;

      this.segmentJoints.get(j.segA)?.splice(this.segmentJoints.get(j.segA)!.indexOf(j), 1);

      this.segmentJoints.get(j.segB)?.splice(this.segmentJoints.get(j.segB)!.indexOf(j), 1);
    }

    this.rebuildHierarchy();
  }

  setRoot(s: Segment | null) {
    this.root = s;
    this.rebuildHierarchy();
  }

  rebuildHierarchy() {
    this.nodes.clear();

    if (!this.root || !this.segmentJoints.has(this.root)) return;

    const rootNode: SkeletonNode = {
      segment: this.root,
      parent: null,
      parentJoint: null,
      children: [],
    };

    this.nodes.set(this.root, rootNode);

    const queue = [rootNode];

    for (let i = 0; i < queue.length; i++) {
      const node = queue[i];

      for (const j of this.segmentJoints.get(node.segment) ?? []) {
        const childSegment = j.segA === node.segment ? j.segB : j.segA;

        if (this.nodes.has(childSegment)) continue;

        const child: SkeletonNode = {
          segment: childSegment,
          parent: node,
          parentJoint: j,
          children: [],
        };

        node.children.push(child);
        this.nodes.set(childSegment, child);
        queue.push(child);
      }
    }
  }
}
