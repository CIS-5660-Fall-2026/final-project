import type { CreatureJoint } from './creature';
import type { Segment } from './segment';

export interface TreeNode{
  segment: Segment
  parent: TreeNode | null
  parentBoneLength: number
  parentJoint: CreatureJoint | null
  children: TreeNode[]
  rank : number
}

type Pair<T, U> = [T, U];
type SegmentConnection = {joint: CreatureJoint,segment: Segment};

export class Skeleton {
  readonly segmentJoints = new Map<Segment, SegmentConnection[]>();   //Changes when segments are added
  readonly nodes = new Map<Segment, TreeNode>();              //Changes when the root is changed / segments added
  readonly leafNodes = new Set<TreeNode>;
  root: Segment | null = null;

  constructor(){

  }

  addSegment(s: Segment) {
    if (!this.segmentJoints.has(s)) this.segmentJoints.set(s, []);
    if(!this.root){
      this.setRoot(s);
    }
  }

  addJoint(j: CreatureJoint) {
    //Just in case it hasn't been added yet:
    this.addSegment(j.segA);
    this.addSegment(j.segB);
    //Add to joints:
    this.segmentJoints.get(j.segA)!.push({joint:j,segment:j.segB});
    this.segmentJoints.get(j.segB)!.push({joint:j,segment:j.segA});
    this.rebuildHierarchy();
  }


  setRoot(s: Segment | null) {
    this.root = s;
    this.rebuildHierarchy();
  }

  absorb(skeleton:Skeleton){
    for(const p of skeleton.segmentJoints.keys()){
      this.segmentJoints.set(p, skeleton.segmentJoints.get(p));
    }
  }

  rebuildHierarchy() {
    //technically i dont need to reclear every time but ill just eat the time complexity for now.
    this.nodes.clear();
    this.leafNodes.clear();
    if(!this.root){
      return;
    }
    const rootNode : TreeNode = {segment:this.root, parent: null, parentJoint: null, children:[], rank:0};
    this.nodes.set(this.root, rootNode);
    const pool = [rootNode];

    // console.log(this);
    while(pool.length > 0){
      const node = pool.pop();
      for(const childConnection of this.segmentJoints.get(node.segment)){
        if(node.parent && childConnection.segment === node.parent.segment)
          continue;
        if (this.nodes.has(childConnection.segment)) {
          console.error("Cyclic loop?")
          continue;
        }
        const childNode : TreeNode = {
          segment: childConnection.segment,
          parent: node,
          parentJoint: childConnection.joint,
          rank: node.rank+1,
          children:[]
        }
        node.children.push(childNode);
        pool.push(childNode);
        this.nodes.set(childConnection.segment, childNode);
      }
      if(node.children.length === 0){
        this.leafNodes.add(node);
      }

    }
  }
}
