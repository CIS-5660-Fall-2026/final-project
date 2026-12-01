import test from "node:test";
import assert from "node:assert/strict";
import { assessImprovement, compositionRegressions, projectedBranchDemand } from "../src/layout-improvement.ts";
import { makeProgram } from "../src/spatial-program.ts";
import { DEFAULT_PARAMETERS } from "../src/types.ts";

const composition = { occupancy: 0.46, aspectRatio: 1.16, principalAspect: 1.25, accepted: true, issues: [] };
const quality = { maxBranchTravel: 54, largestEmptyFraction: 0.06, repetition: 0, serialRun: 4, cycleCoverage: 0.5, score: 25 };
const shorter = { ...quality, maxBranchTravel: 21, score: 3 };

test("shorter branches cannot buy a severely diluted or elongated whole map", () => {
  assert.ok(assessImprovement(composition, quality, { quality: shorter, composition: { ...composition, occupancy: 0.28 } }).reasons.includes("density-loss"));
  assert.ok(compositionRegressions(composition, { ...composition, aspectRatio: 2 }).includes("elongated-bounds"));
  assert.ok(compositionRegressions(composition, { ...composition, principalAspect: 2.8 }).includes("dominant-axis"));
  assert.ok(assessImprovement(composition, quality, { quality: shorter, composition: { ...composition, occupancy: 0.44, principalAspect: 1.6 } }).accepted);
  assert.ok(!assessImprovement(composition, quality, { quality, composition }).accepted);
});

test("packing tolerance does not compound and existing stretched maps may improve", () => {
  const first = { ...composition, occupancy: 0.42 };
  assert.deepEqual(compositionRegressions(composition, first), []);
  assert.ok(compositionRegressions(composition, { ...composition, occupancy: first.occupancy * 0.91 }).includes("density-loss"));
  const stretched = { ...composition, aspectRatio: 2.4, principalAspect: 2.7 };
  assert.deepEqual(compositionRegressions(stretched, { ...stretched, aspectRatio: 2, principalAspect: 2.5 }), []);
});

test("repair ordering uses nominal cycle coverage and keeps the underlying program immutable", () => {
  for (const seed of ["coverage-demand-a", "coverage-demand-b"]) {
    const p = makeProgram({ ...DEFAULT_PARAMETERS, seed }, 0, true, true, "branch-coverage-v1");
    const before = structuredClone(p);
    const cyclic = projectedBranchDemand(p);
    const tree = projectedBranchDemand({ ...p, returns: { ...p.returns, target: 0 } });
    assert.ok(cyclic.max <= tree.max && cyclic.score <= tree.score);
    assert.deepEqual(p, before);
  }
});
