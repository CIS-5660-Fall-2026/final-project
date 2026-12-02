# Planned returns, spatial quality and regional organization

## What changed

The previous engine fitted a tree and then looked for accidental return opportunities. Three of the six saved examples had no loop. This iteration chooses public cycle alternatives before coordinates, reserves a feasible return before placing terminal rooms, and protects that passage from later footprints. Ordinary loop-enabled maps with eligible public paths must realize at least one planned closure. Additional returns remain a soft target; small graphs can have no eligible public cycle.

Candidate evaluation now includes estimated side-branch travel, coarse empty-block size, repeated consecutive public geometry, long serial chains and public cycle coverage. Local regional demands influence passage length, gallery orientation and clustering around the main hall. The approved rectangle/L/Z/U grammar and component-specific interfaces remain intact.

These are explicit roguelike layout heuristics, not a certificate of architectural quality. Travel is estimated on a room graph; empty blocks use a coarse conservative raster. Neither substitutes for actor-clearance checks.

## Same-parameter comparison

All six use 20 base rooms plus independent passages and identical parameters except seed. Before-images and models are preserved in [before-cycle-planning](before-cycle-planning/). [Raw before/after measurements](planning-comparison.json) use the same evaluator on both versions.

| Seed | Returns before → after | Side excursion estimate before → after (tiles) | Largest empty block before → after | New bounds aspect |
| --- | ---: | ---: | ---: | ---: |
| 1473 | 1 → 2 | 57.2 → 39.0 | 12.5% → 12.5% | 1.27 |
| 5660 | 2 → 2 | 20.1 → 21.8 | 13.9% → 10.9% | 1.14 |
| 2306 | 0 → 1 | 58.9 → 52.8 | 32.5% → 9.4% | 1.03 |
| function-6 | 3 → 2 | 22.5 → 36.7 | 12.5% → 11.8% | 1.09 |
| 1094090848 | 0 → 1 | 57.1 → 35.9 | 6.6% → 12.5% | 1.43 |
| 431373316 | 0 → 2 | 28.1 → 28.1 | 12.5% → 13.9% | 1.28 |

Five of six improve the combined heuristic score. This is not a five-of-six beauty verdict. Mean estimated side excursion decreases from 40.7 to 35.7 tiles. The function-6 regression is retained: its return count falls and its peripheral branch gets longer. No promise of per-seed monotonic improvement is made.

## Actual floor inspection against Watabou

All six rendered floor-only maps were inspected against the saved [Watabou reference](../references/watabou-review.jpg). These are actual generator outputs, not traced or generated illustrations.

- **1473:** The hexagonal distribution hall and surrounding return connections are readable. The lower left/right wings still spread apart and leave substantial open exterior space. It remains less compact than the best reference clusters.
- **5660:** A real quarter-circle route joins nearby perpendicular public interfaces. A second return creates alternate circulation through the left group. The U distributor still serves both wings. The side excursion is slightly longer than before despite a better combined score.
- **2306:** The previous large empty quadrant is substantially reduced. The hall, gallery group and lower return form a more coherent plan. The long outer branch remains the clearest weakness; a 1.03 bounds ratio alone would hide it.
- **function-6:** The octagonal hall, shared gallery and curved return participate in circulation. The upper peripheral branch is longer than the saved baseline. This is a documented regression, not a selected showcase of universal improvement.
- **1094090848:** The former vertical-chain seed remains distributed across two dimensions, now with a reserved public return. The octagonal hall anchors one side; narrow passages separate the groups. Empty exterior space increases relative to the previous compact tree.
- **431373316:** A circular hall anchors a cluster with two curved returns. The upper gallery actually serves rooms on both sides. It has useful local cycles while preserving separate terminal rooms; the outer right branch still relies on a long gallery.

![Seed 1473](geometry-1473.png)
![Seed 5660](geometry-5660.png)
![Seed 2306](geometry-2306.png)

Watabou still has denser frontage packing and a more consistent local rhythm. Our repeated parametric gallery/junction families remain visible. Global bounds, a reserved loop and a numeric score do not solve every composition problem. Expanding general oblique/curved connection families and physical actor clearance remain later work; game integration has not started.

## Reproduction and validation evidence

The final checks pass: 34 automated tests, 25 standard seeds and 14 parameter cases. Failed intermediate cases are retained as previousFailure entries in the reports. These are finite samples, not a success guarantee for every request.

The 24-room large-default case required the expanded recovery search: [actual geometry](repair-large.png), [validation and elapsed time](repair-large.json). It has three real return routes and distinct gallery groups, but still has long peripheral branches. Its measured generation/check time was about 124 seconds during concurrent work. Performance at this scale remains a limitation.

- npm run examples regenerates the six SVG/HTML/JSON models and [review report](review-report.json).
- node scripts/check-seeds.ts checks 25 deterministic 20-room cases; [results](seed-checks.json) include geometry, connectivity, roles, planned cycles and quality diagnostics.
- node scripts/check-planning.ts checks 14 combinations of room budget, shape preference, density, loops and curve toggle; [results](parameter-checks.json).
- npm test covers historic engines plus current program geometry, negative mutations, loop intentions, directional return routes, quality responses and actual regional module changes. [Results](tests.tap).
- npm run build checks TypeScript and production bundling. node scripts/capture-review.mjs uses an isolated headless Chrome, tests real UI controls, diagnostics, JSON restoration and preservation of the previous map on bounded failure. [Browser results](browser-checks.json).

Timing entries were collected locally under concurrent development workloads, not as performance benchmarks. The searchable grammar is bounded; passing these samples is not proof that every possible seed and setting succeeds. Start-Generator.cmd rebuilds the local preview at port 4173. The game in the separate dungeon directory is reserved for a later integration step.
