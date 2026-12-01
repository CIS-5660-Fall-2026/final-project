import type { layoutQuality } from "./layout-quality.ts";
import type { spatialQuality } from "./spatial-quality.ts";
import type { SpatialProgram } from "./spatial-program.ts";
import { branchDemand } from "./branch-planning.ts";

export type Composition = ReturnType<typeof layoutQuality>;
export type SpatialQuality = ReturnType<typeof spatialQuality>;

/** Compare every replacement with the ORIGINAL footprint, preventing cumulative dilution across repairs. */
export function compositionRegressions(reference: Composition, candidate: Composition): string[] {
  const reasons: string[] = [];
  if (!candidate.accepted) reasons.push("invalid-composition");
  // Permit small packing tradeoffs, but not a short-branch map spread over much more land.
  if (candidate.occupancy + 1e-9 < reference.occupancy * 0.9) reasons.push("density-loss");
  // These are the existing preferred proportions used by the embedding score.
  if (candidate.aspectRatio > Math.max(1.7, reference.aspectRatio) + 1e-9) reasons.push("elongated-bounds");
  if (candidate.principalAspect > Math.max(1.8, reference.principalAspect) + 1e-9) reasons.push("dominant-axis");
  return reasons;
}

export function assessImprovement(
  reference: Composition,
  incumbent: SpatialQuality,
  candidate: { composition: Composition; quality: SpatialQuality },
) {
  const reasons = compositionRegressions(reference, candidate.composition);
  if (candidate.quality.maxBranchTravel >= incumbent.maxBranchTravel - 0.5) reasons.push("no-branch-gain");
  if (candidate.quality.score > incumbent.score + 1) reasons.push("spatial-score-loss");
  return { accepted: reasons.length === 0, reasons };
}

/** Cheap optimistic planning estimate for ordering repairs, never a substitute for physical acceptance. */
export function projectedBranchDemand(program: SpatialProgram) {
  const paths: number[][] = [];
  let result = branchDemand(program.rooms, program.objective);
  const available = [...program.returns.alternatives];
  for (let count = 0; count < program.returns.target && available.length; count++) {
    const ranked = available.map(intent => ({
      intent,
      demand: branchDemand(program.rooms, program.objective, [...paths, intent.treePath]),
    })).sort((a, b) => a.demand.score - b.demand.score || a.intent.id - b.intent.id);
    const best = ranked[0];
    if (best.demand.score >= result.score - 1e-9) break;
    paths.push(best.intent.treePath);
    available.splice(available.indexOf(best.intent), 1);
    result = best.demand;
  }
  return result;
}
