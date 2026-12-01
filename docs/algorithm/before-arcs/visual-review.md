# Shape and circulation review — November 30, 2026

Reference: the saved [Watabou seed 1467063380](../references/watabou-seed-1467063380.png). Review concerns actual floor geometry, traffic, branches and room grouping. The previous circulation review and outputs are preserved in [before-room-function](before-room-function/); the older touching-room baseline is in [before-traffic](before-traffic/).

## Failure found

The previous grammar classified rooms but did not consistently make their geometry serve that classification. Large destinations became U/C outlines with one entrance and two unused wings. Public L/Z rooms constrained connection directions without ensuring that traffic crossed their different components. This was a mismatch between shape and realized route, not a missing label.

## Rules now realized in geometry

| Space | Geometric reason and constraint |
| --- | --- |
| Rectangular destination | Larger area uses a larger rectangle; it does not automatically justify a notch or two wings. |
| L destination | The entrance is in the main bay. The other bay provides a screened recess; tests verify that some floor area is hidden from the entrance. |
| Public L room | The approach and onward connection use different bays, with a right-angle change of direction. |
| Public Z room | Required traffic enters the first bay and leaves the far offset bay. A purely decorative fourth recess was removed. |
| U/C distributor | Only a secondary junction with two comparable onward public branches is eligible. Approach enters the crossbar; both outer wings have mirrored required connections. One such composition at most; none is mandatory. |
| Regular focal hall | Only the principal hall is eligible. Actual required connections must distribute public traffic over at least three faces. No sequence of small round destinations is generated. |
| Shared gallery / narrow passage | Existing side-loaded gallery and two-tile straight/turning passage rules remain. They retain their own floor geometry and connectivity. |

`spatial.portLayout` reserves component interfaces before placement. Placement and forward checks use those interfaces; the independent audit rejects a required route that fails to reach its assigned component. Optional returns may still use compatible unused wall faces. These are explicit rules of this roguelike generator, not universal rules for all real buildings. Local paired distribution does not imply a globally symmetric level.

## Actual outputs

All four examples use the same settings and a 20-space base budget. Passage nodes are additional. Counts are from the exported model, not visual guesses.

| Seed | Previous terminal U/C → current | Current functional U/C | Narrow passages | Return routes | Circulation floor fraction |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1473 | 3 → 0 | 0 | 6 | 2 | 13.2% |
| 5660 | 2 → 0 | 0 | 4 | 1 | 15.5% |
| 2306 | 2 → 0 | 0 | 6 | 2 | 13.6% |
| function-6 | additional check | 1 | 5 | 1 | 17.8% |

- **1473:** Simpler outer destinations, a distinct hall, and connections through the offset rooms. Two actual returns remain. Its long outward branch still spreads the plan out.
- **5660:** The previous terminal U rooms are replaced by simpler destinations. The hall and shared galleries remain legible. There is one return, down from two; this is a spatial-search tradeoff, not an improvement in every metric.
- **2306:** The U-shaped endpoints are gone while narrow links remain. This seed still has considerable serial progression. Its bounded search reports that it simplified the branching brief after eight unsuccessful alternatives.
- **function-6:** The U/C room above the focal hall distributes from its crossbar to two mirrored outer-wing connections. It demonstrates retained functional wing geometry instead of deleting that shape globally. The whole layout is still rather spread out; one shared circulation run reaches 16 tiles.

![Seed 1473](geometry-1473.png)
![Seed 5660](geometry-5660.png)
![Seed 2306](geometry-2306.png)
![Functional wings](geometry-function-6.png)

[Reference comparison](comparison-5660.html) places the saved Watabou reference beside current seed 5660. The reference still integrates passages with room frontages more densely. Our whole-plan compactness, branching variety and route pacing remain less consistent. This change improves the relationship between room shape and traffic; it does not establish parity with the reference.

## Design sources and scope

[Dormans, Adventures in Level Design](https://pcgworkshop.com/archive/dormans2010adventures.pdf) distinguishes abstract progression from its spatial realization. [Ludomotion's level-generation account](https://www.ludomotion.com/blogs/level-generation/) describes refining a high-level plan through graph and tile grammars. These support the method of specifying a spatial purpose, realizing it geometrically and checking the result. The exact U/L/Z socket rules above are this project's implementation decisions, not rules claimed by those sources. The saved Watabou plan supplies a separate visual comparison.

Round corner connectors, vertical circulation and broader wing arrangements are not newly implemented here. Existing orthogonal circulation stays in the new solver; arbitrary arcs/oblique passages remain in the older modes. No staircase symbol is counted as a spatial feature.

## Verification

All 27 tests, the production build and isolated browser checks pass. The suite checks actual component traversal, bilateral wing use, screened L destinations, topology, tile metrics, navigation, exports and mutation rejection. Current programs carry `interfaceRules = component-ports-v1`; old saved files retain their earlier validation rules and restore without geometric changes. See [tests.tap](tests.tap), [browser-checks.json](browser-checks.json) and [review-report.json](review-report.json) for completed results and measurements.
