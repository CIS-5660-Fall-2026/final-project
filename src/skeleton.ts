import { Creature, CreatureJoint } from "./creature";
import { Segment } from "./segment";



export class Skeleton{
    readonly segmentJoints = new Map<Segment, CreatureJoint[]>();
    constructor(protected creature: Creature){

    }
    addSegment(s :Segment){

    }
    removeSegment(s : Segment){

    }
    addJoint(j : CreatureJoint){

    }
    removeJoint(j: CreatureJoint): void;
    removeJoint(a: Segment, b: Segment): void;
    removeJoint(jOrA: CreatureJoint | Segment, b?: Segment): void {
    if (b) {
        // removeJoint(a, b)
    } else {
        // removeJoint(j)
    }
}
    absorb(other : Skeleton){

    }
}