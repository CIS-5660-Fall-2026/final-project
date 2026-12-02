# Geometry review against Watabou — November 30, 2026

Reference: the saved [Watabou seed 1467063380](../references/watabou-seed-1467063380.png), generated in the [original application](https://watabou.github.io/one-page-dungeon/?seed=1467063380). Review compares spatial composition; shading, room descriptions, threshold symbols and stairs are excluded from acceptance criteria.

## What the comparison exposed

The reference combines adjacent room groups with narrow passages that extend, turn and distribute circulation around/between those groups. Our previous output largely compressed the graph into touching rooms. Its occasional broad, labeled gallery did not make up for the missing connecting circulation. The old copies are preserved in [before-traffic](before-traffic/).

## Change made in this review

The existing rectangular/L/Z/U room-construction grammar is preserved. Before spatial embedding, the graph now receives an additional circulation layer: selected public links become independent two-tile-wide straight or turning passages. Where a distributor has a spare fourth branch, a terminal may attach to the passage side while the original room retains three connections. A local return connection can also meet a passage. Adjacent room groups and the existing double-loaded galleries remain available.

These passages have their own polygon geometry and graph nodes; they are additional to the 20-space base budget, not rooms relabeled after drawing. Their polygons participate in overlap rejection, reserved future frontages, tile sampling and route validation. Furnishings are excluded from these circulation spaces. The shortest-link preference now acts only on local attachments, rather than eliminating all connecting circulation.

## Observed geometry in the three fixed seeds

| Seed | Added narrow passages | Turning passages | Passage junctions | Circulation floor fraction, before → after | Longest uninterrupted circulation run |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1473 | 6 | 2 | 1 | 4.5% → 13.0% | 12 tiles |
| 5660 | 4 | 3 | 1 | 9.7% → 15.9% | 12 tiles |
| 2306 | 6 | 2 | 1 | 3.9% → 14.8% | 12.5 tiles |

The fraction measures actual gallery/passage polygon area divided by complete floor area. It is a diagnostic, not an architectural standard. The uninterrupted run projects attachments onto the actual circulation centerline; it is not the sum of every passage in a branch.

- **1473:** A narrow traffic spine separates room groups vertically, with turns leading into the hall and a side-attached destination. It no longer reads as an uninterrupted sequence of broad rooms. Some outer groups still leave large unused gaps.
- **5660:** Turning passages wrap around a room group and participate in the return network. The main hall also distributes to two shared galleries. This is the strongest of these three examples for mixed direct-room and corridor organization.
- **2306:** Narrow straight and turning links separate several local clusters, with a return connection. The distribution is more spread out than the reference, and long serial progression remains visible in parts of the graph.

The geometry-only drawings contain the actual floor boundary and unit grid, with no room labels, furniture, door symbols, stairs or stylized shading:

![Seed 1473 geometry](geometry-1473.png)
![Seed 5660 geometry](geometry-5660.png)
![Seed 2306 geometry](geometry-2306.png)

[Reference comparison](comparison-5660.html) places a cropped view of the saved reference beside seed 5660. Cropping changes only the inspection framing. No reference geometry was traced into generated output.

## Remaining spatial differences

Circulation is now geometrically distinct, but many passage stretches still serve mainly as links between groups. The reference more densely interleaves through circulation, local branches and room frontages. Side-loaded passage attachment is currently conservative; narrow passage-to-passage junctions are not a general network-routing solver. The new layer supports orthogonal straight/turning passages; arbitrary curved or oblique circulation still belongs to the retained older modes. No claim of full parity with Watabou is made.

For future structural changes, rerun the same seeds, inspect the geometry-only outputs and repeat this comparison. Preserve the approved room grammar while addressing traffic changes, unless the user changes that scope. Numerical checks alone do not establish spatial quality.

## Verification

All 25 automated tests pass, including unchanged room-construction demands, independent passage geometry, connectivity, multiple room budgets, export restoration and deliberate corruption checks. The production build passes. The isolated browser check passes preset switching, geometry stages, overlays and JSON import with no runtime errors; a failed bounded search keeps the previous map and the UI remains responsive. See [tests.tap](tests.tap) and [browser-checks.json](browser-checks.json).
