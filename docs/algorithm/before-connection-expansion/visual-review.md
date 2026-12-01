# Branch regression and search optimization

## What changed

The earlier cycle-planning iteration lengthened function-6's side excursion from 22.5 to 36.7 tiles. Its candidate search stopped too soon and overvalued optional loop-count completion relative to branch travel. This iteration repairs selection and search performance before adding new connection families. It does not change the travel evaluator, supply seed-specific maps, or remove the approved room/traffic grammar.

Candidates within a 24-tile estimated side-excursion preference are ranked first. Excess travel receives a quadratic penalty; search continues beyond three feasible candidates when none meets that preference, within a fixed alternative budget. Repeated frontage geometry, bounds and passage polygons are cached, disjoint polygon bounds avoid clipping, and near-complete plans with a reserved return receive early bounded repair. Exact collision checks and independent model validation remain.

## Same-parameter comparison

All six use 20 base rooms plus independent passages, with identical parameters except seed. This table compares with the immediately preceding version, saved in [before-search-optimization](before-search-optimization/). The older pre-cycle models remain in [before-cycle-planning](before-cycle-planning/). [Current comparison](search-performance/comparison.json) measures both models with the same evaluator.

| Seed | Returns before → after | Side excursion estimate before → after (tiles) | Largest empty block before → after | New bounds aspect |
| --- | ---: | ---: | ---: | ---: |
| 1473 | 2 → 3 | 39.0 → 9.0 | 12.5% → 10.4% | 1.08 |
| 5660 | 2 → 2 | 21.8 → 21.8 | 10.9% → 10.9% | 1.14 |
| 2306 | 1 → 1 | 52.8 → 42.1 | 9.4% → 11.3% | 1.68 |
| function-6 | 2 → 2 | 36.7 → 18.0 | 11.8% → 3.5% | 1.72 |
| 1094090848 | 1 → 1 | 35.9 → 35.9 | 12.5% → 12.5% | 1.43 |
| 431373316 | 2 → 1 | 28.1 → 18.9 | 13.9% → 14.6% | 1.61 |

Function-6 is now also below its original pre-cycle 22.5-tile estimate, while retaining 20 rooms, five genuine narrow passages and two returns. The mean excursion estimate across these six decreases from 35.7 to 24.3 tiles. There are tradeoffs: 431373316 loses an optional loop, and 2306 has wider bounds and more empty space. No claim of universal improvement in every metric is made. Travel remains a weighted room-graph estimate from the entrance–goal tree route or any cycle, not measured player movement.

## Actual floor inspection against Watabou

All six newly rendered geometry-only outputs were inspected against the saved [Watabou reference](../references/watabou-review.jpg) and the archived outputs. No decoration or labels are used to establish circulation quality.

- **function-6:** The former upward extension is replaced by a compact central circular hall and adjacent shared galleries. Short terminal branches surround the public core; two real returns remain. Its right-hand main-route group still extends outward, so a lower side-excursion estimate does not mean every route is short. Width-two independent passages remain distinct from width-four galleries and larger rooms. Whole/half-tile orthogonal edges and the global dashed grid are preserved.
- **1473:** The octagonal distributor anchors an upper cluster with real alternate routes. Independent passages connect it to a separate lower gallery group. Its side branches are much shorter, but the two groups still leave a conspicuous exterior gap on the right. A good bounds ratio alone would not describe that gap.
- **5660:** This retains the previous physical layout: a genuine quarter-circle return, a U distributor with both wings used, and a two-sided gallery. The hexagonal hall uses an angled face connection. The lower-right group still spreads outward.
- **2306:** The long peripheral branch estimate falls from 52.8 to 42.1, but remains above the preferred budget. The new octagonal hub separates left and right groups; the U distributor still serves both sides. The lower-left run and gaps between groups remain weaknesses. It is not a finished composition merely because it validates.
- **1094090848:** Geometry remains unchanged from the previous repair. It has transverse spread rather than the reported vertical chain, with a reserved public return and a real gallery. The left branch is still relatively deep.
- **431373316:** The circular hall, gallery and left quarter-circle return remain legible. The revised plan shortens side excursions but has only one return and a long upper/right main-route arm. This is the explicit tradeoff from prioritizing branches over extra optional closures.

![Repaired function-6](geometry-function-6.png)
![Seed 1473](geometry-1473.png)
![Seed 5660](geometry-5660.png)

Watabou still has denser frontage packing and a more consistent local rhythm. Our repeated junction/gallery families remain visible, and the fixed grammar still accepts some long outer branches. The new search solves the reported function-6 regression, not the whole aesthetic problem. General oblique/curved connection expansion is the next algorithm task; actor-clearance work and game integration remain later.

## Reproduction and validation evidence

- `npm test`: 36 tests pass, including the new saved-map branch regression and exact overlap cases for concave recesses, shared walls and oblique boundaries. Historical engines, negative geometry mutations, role interfaces, regular focal geometry, deterministic regeneration and JSON restoration remain covered. [Results](tests.tap).
- `npm run examples`: regenerates six actual SVG/HTML/JSON maps with identical settings. [Report](review-report.json).
- `node scripts/check-seeds.ts`: all 25 deterministic 20-room cases generated and validated. [Results](seed-checks.json).
- `node scripts/check-planning.ts`: all 14 room-budget, shape, density, loop and curve cases generated and validated. [Results](parameter-checks.json).
- `npm run build`: TypeScript and production bundling. `node scripts/capture-review.mjs` tests an isolated headless browser, real presets, curve toggling without room movement, stages, overlays, random seeds, JSON restoration and preservation of the previous map on bounded failure. [Browser results](browser-checks.json).
- `node scripts/benchmark-search.ts`: sequential timing with search diagnostics. Two difficult 24-room cases drop from approximately 62 / 48 seconds to 10.23 / 3.79 seconds in the final repeat. The large-default floor path exactly matches its archived drawing. A separate production-browser run completes those maps in 7.27 / 3.77 seconds, including page load, validation and rendering. [Method, timings and caveats](search-performance/README.md).

The two 24-room benchmark floors were also inspected: large-default preserves its gallery groups and three returns; program-check-0 retains a circular distributor and one required return but still has a long upper/peripheral branch. These performance cases demonstrate retained structure and bounded repair, not the best aesthetic results.

Broad correctness-check timings include concurrent development work. Dedicated benchmark reports separate generation from validation and exclude rendering/export; the original diagnostic baseline includes CPU-profiling overhead. These finite samples do not guarantee success, latency or preferred branch length for every seed. No game integration was performed in this revision.
