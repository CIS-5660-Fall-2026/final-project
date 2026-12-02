# Whole-generator feedback and independent seed audit

This iteration addresses generalization beyond the six demonstration seeds. No seed-specific coordinates, room connections or branches were added to the generator. Geometry comes from the same procedural engine for every case.

## Algorithm change

1. Keep the original feasible layout as an incumbent. If its estimated side excursion exceeds 24 tiles, compare other already solved candidates **after** their actual optional connections have been generated. Previously these alternatives were discarded using a score computed before connection refinement.
2. If necessary, try at most three ordinary-budget spatial searches using `branch-coverage-v1`. This policy estimates unserved travel along the abstract room tree and prioritizes returns that reach farther down a side branch. It postpones low-value proximal closures while more useful public endpoints are unplaced, and offers another reservation opportunity before terminal-room placement.
3. Measure the repaired full geometry with the unchanged `spatialQuality` evaluator. Require a reduction greater than 0.5 tiles in the longest side excursion, with at most one point of deterioration in the combined spatial score. Otherwise retain the incumbent. Cached full evaluations avoid repeating connection refinement for the selected default result.
4. Preserve room-role interfaces, rectangle assemblies, real narrow passages, collision constraints and the optional connection controls. Both controls use the same planning comparison, so toggling them preserves room geometry. Older JSON retains its original return-plan audit through the optional policy version tag.

Nominal travel is a planning estimate, not final acceptance evidence. The final travel metric is still weighted room-graph distance from the entrance–goal tree route or any cycle, not character navigation distance. A 24-tile target is a preference; a valid map can still exceed it. More expensive search does not guarantee success.

## Protocol fixed before inspecting held-out results

- [Manifest](manifest.json): 24 unique randomly drawn decimal seeds. Twelve development cases and twelve held-out cases, each with six 20-room and six 24-room requests. All other generation parameters are identical, with props, water and secrets disabled for geometry review.
- [Original source snapshot](baseline-engine/) and [baseline report](baseline/report.json): captured before edits. Baseline held-out metrics were recorded without being displayed during development. The generator source hash is recorded per phase.
- [Final report](final/report.json) and [paired comparison](final/comparison.json): every requested case is retained, including search failures and 45-second process timeouts. The timeout is an audit safeguard, not a claimed production generation limit. Timeout timing is censored at 45 seconds in summaries, never excluded to improve latency statistics.
- Each case uses a fresh Node process; cases run serially. Generation is measured separately from validation and export. Other normal desktop activity may affect wall time; these are local single-pass observations, not a latency SLA or statistically established speedup.
- [Preview selection](preview-selection.json): the first three held-out 20-room cases were selected before looking at their outputs, not by attractiveness. Floor-only PNGs are actual SVG renderings from generated models.
- The development `candidate` and `candidate-v2` reports are rejected exploratory approaches (the latter was stopped early). `candidate-v3` was a development checkpoint. Only `final` represents the shipped implementation. Held-out cases were not used in these development iterations.

## Reproduce

PowerShell, from the repository root:

```powershell
$env:AUDIT_PHASE='baseline'
node scripts/audit-generalization.ts
$env:AUDIT_PHASE='final'
node scripts/audit-generalization.ts
node scripts/summarize-generalization.ts
npm test
npm run build
```

The runner resumes matching source-hash reports. `AUDIT_SPLIT=development` or `holdout` selects a group. Clear that environment variable to run both groups. Models, SVGs and HTML previews are saved alongside each report. `CAPTURE_ONLY=1` with `REVIEW_NAMES` selects these HTML files for `scripts/capture-review.mjs`, which uses an isolated headless Chrome profile.

## Scope and remaining work

This is the robustness work following connection expansion (item 4), including the broader verification work. It does not complete all spatial planning goals. Long branches and failed searches remain possible. Semicircle selection in ordinary maps is still unproven; arbitrary-angle circulation and actor-radius navigation are not added here. Game integration remains the final stage.

## Frozen evaluation results

| Group | Valid before → after | Excursion ≤24 before → after | Improved / regressed | Branch median before → after | Generation median before → after | Generation P95 before → after |
| --- | --- | --- | --- | --- | --- | --- |
| development (12) | 11 → 11 | 3 → 4 | 3 / 0 | 25.5 → 25.5 tiles | 5.7 → 8.5 s | 17.5 → 25.0 s |
| holdout (12) | 12 → 12 | 3 → 5 | 3 / 0 | 30.0 → 29.2 tiles | 6.6 → 10.6 s | 17.7 → 28.0 s |

Medians use the average of the two central observations for even samples; P95 is nearest-rank (the maximum for these 12-case groups). Branch statistics include valid maps; generation statistics include failures. No case timed out.

**23/24 requests generated valid maps; six improved and none of the paired valid cases regressed.** The failed development seed `284238087` failed both before and after. The held-out group remained 12/12 valid. Held-out seed `154926808` improved from 53.8 to 20.7 tiles, but the worst remaining held-out branches are 51.3 and 50.6 tiles (`475277781`, `651684747`). The 24-tile preference is not a solved universal constraint.

The extra searches have a cost: this run is slower in aggregate. Timing is not a statistically controlled speed comparison, and unchanged maps also show wall-time variation. The longest current request took about 28.0 seconds. Treat this as a measured quality/cost tradeoff, not a performance optimization.

`40/40` automated tests and the production build passed before the held-out run. The generation source hash is frozen in [freeze.json](freeze.json). The spatial-quality evaluator has the same SHA-256 hash as the original snapshot; metric definitions were not changed to manufacture improvement.

### Preselected previews

- **831485354**, 20 rooms: estimated excursion 40.4 → 40.4 tiles; generation 9.7 s. [Geometry](final/geometry-831485354.png) · [Model](final/program-831485354.json).
- **1328359038**, 20 rooms: estimated excursion 24.4 → 21.8 tiles; generation 4.6 s. [Geometry](final/geometry-1328359038.png) · [Model](final/program-1328359038.json).
- **1695086892**, 20 rooms: estimated excursion 22.4 → 22.4 tiles; generation 6.5 s. [Geometry](final/geometry-1695086892.png) · [Model](final/program-1695086892.json).

[Browse all 24 before/after maps](comparison.html), including the failed request. Of the three held-out improvements, two came from evaluating existing candidates after connection refinement; one used the new pre-placement branch-coverage policy. These are both shared algorithm stages.
