# Spatial composition, focal halls and quarter-circle connections

## What failed

The reported seed **1094090848** exposed an elongated fallback: after several failed embeddings, the graph builder changed public circulation into a long chain. Local collision and connectivity checks did not reject an almost one-dimensional plan. Regular halls were also restricted too severely; the current engine did not support hexagonal face connections. Another reported seed, **431373316**, had entered a legacy layout through the UI.

## Current rules

- Every normal UI generation, including random seeds and older layout URLs, uses the current spatial-program engine. Imported historic maps retain their stored geometry.
- Later alternatives use branching trees with shallow available parents, rather than a forced chain.
- For eight or more chambers, reject bounds aspect above **2.8**, chamber-distribution principal aspect above **3.1**, or room/passage area occupancy below **20%**. The principal-axis check catches a diagonal chain even when its axis-aligned bounds look square. Composition is checked at the backtracking leaf, influences placement and candidate scores, and is recalculated independently by validation.
- These are **project heuristics**, not architectural standards or a certificate of beauty. They prevent specific failures; they do not measure every desirable spatial quality.
- Future children must have jointly compatible doorway reservations. Two children cannot claim the same opening, and reservations must obey the owner's distinct-face / opposed / turning relationships.
- The main hall can use a true circle, regular hexagon or regular octagon when its required graph distributes traffic across at least three faces and includes onward public circulation. Mixed mode searches alternative eligible hall forms when embedding fails. There is at most one focal hall per map; terminal rooms do not become a sequence of arbitrary polygons.
- Hexagonal ports are true face centres. Short angled connections approach perpendicular to those faces; rectangular components stay on the half-tile metric. Exact regular polygons clip boundary tiles.
- Optional quarter-circle returns connect nearby perpendicular public interfaces. They have two-tile width, radius 2–6 tiles, tangent straight leads, whole/half-tile anchors, outside length at most 12 tiles by default, and detour ratio at most 1.35. Clearance is checked against rooms and existing links. No arc is mandatory; switching arcs off preserves room placement.
- A worker validates the completed model before the UI accepts it. Bounded failures keep the previous map.

The approved rectangular / L / Z / U room construction remains. Public L/Z connections traverse their component bays; terminal L rooms retain a screened recess. U distributors still use the crossbar and both mirrored outer wings.

## Actual geometry review

All six maps use identical settings except seed: 20 base spaces, plus separately represented narrow passages. The files come from the repository's generator.

| Seed | Bounds aspect | Focal hall | Narrow passages | Quarter-circle returns | All return routes |
| --- | ---: | --- | ---: | ---: | ---: |
| 1094090848 | 1.55 | Circle | 4 | 0 | 0 |
| 431373316 | 1.06 | Circle | 4 | 0 | 0 |
| 1473 | 2.00 | Hexagon | 5 | 0 | 1 |
| 5660 | 1.02 | Hexagon | 4 | 1 | 2 |
| 2306 | 1.51 | Circle | 5 | 0 | 0 |
| function-6 | 1.72 | Octagon | 5 | 2 | 3 |

- **1094090848:** The former vertical chain now spreads into transverse room groups, connected through a three-way circular hall and a paired-wing junction. The plan is still a tree: no suitable return survived geometry constraints.
- **431373316:** Multiple directions and clear group separation replace the legacy shape sequence. It also has no realized return route.
- **1473:** The hexagonal hall has real face-centred angled connections. Its long right branch remains more extended than the reference. Passing the aspect limits does not make this the best composition.
- **5660:** The quarter-circle connection in the upper-right cluster is a genuine alternate route, with a consistent width and tangent transitions. The lower hall distributes to separate groups. Overall distribution remains somewhat diagonal.
- **2306:** Shape and transverse spread are valid, but a long peripheral branch and a large empty quadrant remain. This is a remaining quality gap, despite passing the current checks.
- **function-6:** An octagonal hall, two optional quarter-circle returns and a paired-wing distributor all participate in circulation. This has more route choice than the zero-loop examples, but its galleries still repeat a small family of modules.

![Reported seed corrected](geometry-1094090848.png)
![Hexagonal hall and one curved connection](geometry-5660.png)
![Octagonal hall and two curved returns](geometry-function-6.png)

I inspected these floor-only outputs, as well as 1473 and 2306, against the saved [Watabou reference](../references/watabou-review.jpg). Watabou still packs rooms around shared circulation more densely and gives its paths more consistent local rhythm. Our new constraints remove the extreme chain failure and restore focal shapes, but the finite module families and inconsistent return availability remain visible differences. [Side-by-side view](comparison-5660.html).

## Reproduction and verification

- `npm run examples`: six SVG/HTML/JSON outputs and [measured models](review-report.json).
- `node scripts/check-seeds.ts`: 25 seeds, including both reports and eight new audit seeds; all 25 generated and passed geometry, connectivity and semantic validation in this run. [Results](seed-checks.json). This finite sample is not a proof about every possible seed.
- `node --test tests/program.test.ts`: composition rejection for vertical/diagonal chains, tampered metrics, real hexagonal face ports, tangent arcs in eight orientations, unchanged rooms under the curve toggle, component roles, exports, and 4/8/12/20/24-room population checks. [Targeted test results](program-tests.tap).
- `npm test` and `npm run build`: [full test results](tests.tap).
- `node scripts/capture-review.mjs`: isolated headless browser checks presets, both reported seeds, a random seed, arc toggling, stages, grids, route tracing, JSON import and overlays. An oversized 48-room request exercises responsive bounded failure and preservation of the old map. [Browser checks](browser-checks.json).

Timing records are local smoke measurements under concurrent work, not benchmarks. Before-change outputs are preserved under [before-arcs](before-arcs/). Intermediate failed search experiments are preserved separately from the final 25-seed report.

The local working copy can be opened with `Start-Generator.cmd` (Node.js 24+ and installed dependencies required). It rebuilds and starts a localhost-only preview on port 4173. The existing development server uses 5173. Character controls, encounters and integration with the user's game demo remain subsequent work.
