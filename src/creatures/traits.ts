
type variable = number
type curve = number //? this is something that is dependent on the segment number u (0-1)
type derivedvariable = number //derived from something within the same trait, im using for organization for now.
type derivedcurve = number 
export interface SegmentTraits{
    size: variable
    thickness: variable,
    roundness: variable,
    grunge: variable,
    symmetry: variable
}

export interface ChainTraits{
    segments: SegmentTraits
    segSize: curve,
    segAmount: variable,
}

export interface BodyTraits{
    angle: "flat" | "tilted" | variable,
    segments: SegmentTraits
    legCount: 1 | 2 | 4
    legDown: "even" | "wide" | "out" | "close" | "random"

    size: "small" | "big" | "long"
    segSize: derivedcurve,
    segAmount: derivedvariable,
}

export interface LegTraits{
    segments: SegmentTraits,

    thickness : "fat" | "regular" | "skinny" | "tapered",
    segSize: derivedcurve

    placementCurve: "straight" | "round" | "knee" | "storkknee" | "random"
    groundDistance: variable,
    segAmount: derivedvariable,
}

export interface CreatureTraits{
    segments: SegmentTraits,
    segmentation: variable //some factor of how many segments the limbs will have
    colors: variable[]
}

export interface NeckTraits{
    //...
}