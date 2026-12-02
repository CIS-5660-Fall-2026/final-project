import { BodyPartTypes } from '../bodypart';
import { Rng, Variable, samplePositive, sampleUnit } from './variable';

export * from './variable';
export type variable = Variable;
export type curve = (u:number) => Variable; //? this is something that is dependent on the segment number u (0-1)
type derivedvariable = number; //derived from something within the same trait, im using for organization for now.
type derivedcurve = number;

export interface SegmentTraits {
  size: variable; // overall scale of this segment
  thickness: variable; // overall height of this segment. shorter means more thick (0-1)
  roundness: variable; // generally if the collidershape is more rectangular or more round (0-1)
  grunge: variable; // how noisy it could be (0-1)
  symmetry: variable; // how even it could be (0-1)
  warp: variable; // low-frequency wavy displacement; higher means higher frequency (0-1)
}

export interface ResolvedSegmentTraits {
  size: number;
  thickness: number;
  roundness: number;
  grunge: number;
  symmetry: number;
  warp: number;
}

export const DEFAULT_SEGMENT_TRAITS: SegmentTraits = {
  size: 1,
  thickness: 0.5,
  roundness: 0.7,
  grunge: 0.15,
  symmetry: 0.85,
  warp: 0,
};

/**
 * Samples all `SegmentTraits` (filling missing fields from `DEFAULT_SEGMENT_TRAITS`)
 * into concrete numbers clamped to their valid ranges.
 */
export function resolveSegmentTraits(
  traits: Partial<SegmentTraits> = {},
  rng: Rng = Math.random,
): ResolvedSegmentTraits {
  const merged = { ...DEFAULT_SEGMENT_TRAITS, ...traits };
  return {
    size: samplePositive(merged.size, 0.05, rng),
    thickness: sampleUnit(merged.thickness, rng),
    roundness: sampleUnit(merged.roundness, rng),
    grunge: sampleUnit(merged.grunge, rng),
    symmetry: sampleUnit(merged.symmetry, rng),
    warp: sampleUnit(merged.warp, rng),
  };
}

export interface ChainTraits {
  segments: Partial<SegmentTraits>;
  segSize: curve;
  segAmount: variable;
  thicknessCurve?: curve;
  angleCurve?: curve;
  groundDistance?: variable;
  bodypart?: BodyPartTypes;
  spacing?: number;
  initialRotation?: number;
  paletteStart?: number;
  paletteEnd?: number;
}

export interface BodyTraits {
  angle: 'flat' | 'tilted' | variable;  //is the body flat and wide or rotated 40 degrees so the front legs are longer
  segments: Partial<SegmentTraits>;
  legCount: 1 | 2 | 4 | 6 | 8;
  legDown: 'even' | 'wide' | 'out' | 'close' | 'random';  //where roughly do the legs come out of.

  size: 'small' | 'big' | 'long'; //one medium sized body, a large one or two segments, or many small segments in a row.
  segSize?: derivedcurve | curve;
  segAmount?: derivedvariable | variable;
}

export interface LegTraits {
  segments: Partial<SegmentTraits>;

  thickness: 'random' | 'regular' | 'skinny' | 'tapered';  //thickness basically,
  segSize?: derivedcurve | curve;

  placementCurve: 'straight' | 'round' | 'knee' | 'storkknee' | 'random'; //do the legs get placed straight downwards or do they curve, bend once, bend once backwards, or randomly curve +- 10 deg
  groundDistance: variable; //lenght of the leg in total basically, can be estimated via subtracting the bounding cricles as we go.
  segAmount?: derivedvariable | variable; //how many segments is it split into roughly.
}

export interface CreatureTraits {
  segments: SegmentTraits;
  segmentation: variable; //some factor of how many segments the limbs will have
  colors: variable[];
}

export interface NeckTraits {
  segments?: Partial<SegmentTraits>;
  angle?: variable;
  placementCurve?: 'straight' | 'round' | 's' | 'random';
  length?: variable;
  thickness?: 'random' | 'regular' | 'skinny' | 'tapered';
  segSize?: curve;
  segAmount?: variable;
}

export interface ColorTraits {
  colorA?: number;
  colorB?: number;
  gradient: variable;
  randomness: variable;
  uniqueness: variable;
}
