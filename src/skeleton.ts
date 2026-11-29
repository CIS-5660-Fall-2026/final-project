import type { CreatureJoint } from './creature';
import type { Segment } from './segment';

interface TreeNode{
  segment: Segment
  parent: TreeNode | null
  parentJoint: CreatureJoint | null
  children: TreeNode[]
  childrenConnections: SegmentConnection[]
  rank : number
}

type Pair<T, U> = [T, U];
type SegmentConnection = Pair<CreatureJoint, Segment>;

export class Skeleton {
  readonly segmentJoints = new Map<Segment, SegmentConnection[]>();   //Changes when segments are added
  readonly nodes = new Map<Segment, TreeNode>();              //Changes when the root is changed / segments added
  root: Segment | null = null;

  constructor(){

  }

  addSegment(s: Segment) {
    if (!this.segmentJoints.has(s)) this.segmentJoints.set(s, []);
  }

  removeSegment(s: Segment) {  This shouldn't happen for now
    //Delete all the relatedJoints
    for (const j of [...(this.segmentJoints.get(s) ?? [])]) this.removeJoint(j);
    this.segmentJoints.delete(s);
    if (this.root === s) this.root = null;
    this.rebuildHierarchy();
  }

  addJoint(j: CreatureJoint) {
    //Just in case it hasn't been added yet:
    this.addSegment(j.segA);
    this.addSegment(j.segB);
    //Add to joints:
    this.segmentJoints.get(j.segA)!.push([j,j.segB]);
    this.segmentJoints.get(j.segB)!.push([j,j.segA]);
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
    
  }
}
