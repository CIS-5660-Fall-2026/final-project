# Connection expansion: actual floor review

## Changes and acceptance rules

The previous branch/performance repair is preserved in [before-connection-expansion](before-connection-expansion/). This iteration expands connections after the selected spatial embedding, so approved room outlines, role interfaces and independent passage modules remain unchanged. The ordinary placement/backtracking search is not expanded.

- Ordinary public rooms and passages now accept a short 45-degree connector between two normal doorway leads. This is a continuous two-tile-wide floor polygon, not a diagonal line drawn over a grid.
- An orthogonal return can be replaced through the same wall interfaces only if a collision-free diagonal route is at least 0.25 tiles shorter. Already tangent quarter-circle returns remain intact.
- A new shortcut requires at least three graph edges between its endpoints, meaningful estimated travel saving, available real wall ports and a clear three-tile envelope around its two-tile floor. The selector prioritizes reduction of side excursions, refreshes graph distances after acceptance and never increases the estimated longest side excursion. At most 96 candidate checks and the existing optional-loop budget bound the pass.
- Same-facing ports can also propose an exact tangent semicircle. Independent tests verify eight orientations, equal-width offsets, half-tile anchors, analytic samples and travel metrics. **No semicircle passed the full selector in the 25 standard plus 12 extra default-seed cases.** This is a restrictive candidate capability, not a demonstrated common map feature. No example contains a forced semicircle.
- Both curve and 45-degree controls preserve room locations. Actual connection families have separate UI counts. JSON retains their curves, paths, widths and clipped tile polygons.

## Six identical-parameter maps

Each map has 20 base spaces plus narrow passages. Every setting except seed is identical. [Machine-readable comparison](connection-comparison.json) independently remeasures both versions, asserts identical room geometry and checks current validity.

| Seed | Rooms unchanged | Returns before → after | Side excursion before → after (tiles) | New 45-degree connectors |
| --- | --- | ---: | ---: | ---: |
| 1473 | yes | 3 → 3 | 9.0 → 9.0 | 0 |
| 5660 | yes | 2 → 2 | 21.8 → 21.8 | 0 |
| 2306 | yes | 1 → 2 | 42.1 → 33.2 | 1 |
| function-6 | yes | 2 → 3 | 18.0 → 18.0 | 2 |
| 1094090848 | yes | 1 → 1 | 35.9 → 35.9 | 0 |
| 431373316 | yes | 1 → 2 | 18.9 → 10.3 | 1 |

Across the 25-seed regression set, no estimated side branch length increases and two decrease. It contains 14 diagonal connectors in total. The longest remaining estimate is 51.2 tiles in seed 70001; 2306 and 1094090848 also remain above the 24-tile preference. These are unresolved composition/branch issues, not hidden by reporting only the best three maps. The estimate uses the same weighted room graph as before and is not physical player path length.

## Visual inspection against Watabou

The new floor-only maps were compared with the archived versions and the saved [Watabou reference](../references/watabou-review.jpg). Inspection covered actual room-to-passage scale, branches, loops, group separation, grid anchors and detours; labels or stair art were not used as evidence.

- **function-6:** The circular hub and all 20 room positions are retained. The west return is a cleaner diagonal instead of a longer rectangular offset. A new short eastern diagonal joins the outlying passage back into the public core. It creates a third cycle while the worst remaining side excursion stays 18.0. The long right-hand main-route arm is still visible, so more cycles do not imply every route is compact.
- **2306:** The new diagonal at the lower-left group closes a useful route to the junction above. Its door leads meet the walls normally; the two-tile strip is clearly narrower than the rooms. It reduces the long branch estimate to 33.2, but the lower outward arm and empty separation between groups remain weaknesses. The U room continues to serve both wings.
- **431373316:** The left quarter-circle is retained. A new diagonal on the upper-right side closes a route between the long gallery group and the central circulation. The side-excursion estimate drops from 18.9 to 10.3. The two distinct connector types coexist without altering the circle, L rooms or gallery frontages.
- **5660:** Geometry and the quarter-circle remain unchanged. The selector does not replace a suitable arc merely because a diagonal is marginally shorter. Both wings of its U room remain used; the lower-right group still protrudes.
- **1473 / 1094090848:** Room geometry and connections remain unchanged where no eligible new route is selected. The latter's long left-side branch remains. The feature is not mandatory on every seed.

![Function-6: west offset shortcut and new east return](geometry-function-6.png)
![2306: new diagonal return at the left group](geometry-2306.png)
![431373316: retained quarter-circle and new diagonal return](geometry-431373316.png)

Relative to Watabou, this adds a genuine connection vocabulary and useful alternate circulation. It does not yet match the reference's dense frontage packing and consistent spatial rhythm. Arbitrary-angle networks and actor-radius navigation remain outside this change. Semicircle selection remains unproven in natural default layouts despite the verified primitive/audit. Game integration has not started.

## Reproduction and checks

- `npm test`: **39 tests pass**. These include diagonal/semicircle geometry in eight orientations; mutated direction, arc sweep and travel metrics; room-geometry invariance; nonincreasing saved-map branches; JSON restoration; and rejection of overlapping passages. Existing historical and functional-room tests remain.
- `node scripts/check-seeds.ts`: **25/25** default 20-room seeds validate. [Report](seed-checks.json). A separate finite sample of 12 additional seeds also validates; [report](connection-extra-seeds.json).
- `node scripts/check-planning.ts`: **14/14** parameter cases validate, including 24 rooms, shape modes, low/high compactness and disabled curves. [Report](parameter-checks.json).
- `npm run build`: TypeScript and production bundle pass. An isolated headless Chrome verifies both connection toggles without room movement, presets, random seed generation, diagnostics, JSON import, stages, overlays and preservation of the previous map on bounded failure. [Browser checks](browser-checks.json).
- `npm run examples` regenerates the six SVG/HTML/JSON sets. `node scripts/review-connections.ts` compares them with the archived baseline and independently validates them.
- For serial timings, set `BENCH_DIRECTORY=connection-performance`, `BENCH_REVIEW=1`, then run `node scripts/benchmark-search.ts`. [Current report](connection-performance/current.json) separates generation/validation from rendering. [Pre-extension baseline](search-performance/before-connections.json) uses the same Node process settings without CPU profiling. Broad correctness-run timings include concurrent work and are not used as controlled timing evidence.

The final serial run measured function-6 / 2306 / 431373316 at **2.7 / 12.6 / 2.3 seconds** for generation. The two 24-room cases measured **11.3 / 3.5 seconds** in Node and **7.5 / 4.0 seconds** from production-browser page load through rendering. Search revisions and attempt counts for these 24-room cases are unchanged. [Timing table and method](connection-performance/README.md) distinguish the serial final run from an earlier mixed-load measurement.

This remains bounded search over a finite spatial grammar. No universal latency, branch-length or semicircle-frequency guarantee is implied by the sample.
