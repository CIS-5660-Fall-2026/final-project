# Whole-generator feedback: visual review

The previous connection-only review and six maps are preserved under [before-branch-feedback](before-branch-feedback/). This iteration changes candidate evaluation and adds bounded re-planning for excessive side excursions. [Full evaluation](generalization/README.md) reports all 24 new cases, failures and timings.

## Preselected maps and reference

The first three held-out 20-room seeds were selected before inspection. All settings except seed are identical. Their actual floor-only PNGs were compared with the [Watabou reference](../references/watabou-review.jpg), inspecting room-to-passage scale, branches, return routes, grid anchors and gaps. No illustration or labels were used as evidence. Their three chamber trees are distinct even after removing passage nodes: [measurements](generalization/preview-review.json).

- **831485354:** The octagonal distributor connects visibly separate groups. Narrow passages, the central diagonal and the lower two-sided gallery are real geometry. The upper-right extension and long outward arms remain weaknesses. The longest side excursion remains **40.4 tiles**. This is a retained weak case, not a map declared aesthetically complete.
- **1328359038:** Upper distribution wings and two lower galleries form distinct groups around the octagonal hub. The right-hand diagonal closes another route, and the side excursion improves **24.4 → 21.8 tiles**. A large central void and closely parallel vertical passages remain visible.
- **1695086892:** The circular distributor connects two shared-gallery groups. Upper-left and lower returns provide alternate routes; L destinations retain their recesses. The estimate remains **22.4 tiles**. Packing is denser than the other examples, although gallery/chamber connections still have a repetitive rhythm.

![Held-out seed 831485354](generalization/final/geometry-831485354.png)
![Held-out seed 1328359038](generalization/final/geometry-1328359038.png)
![Held-out seed 1695086892](generalization/final/geometry-1695086892.png)

## A shorter branch is not a complete aesthetic score

The largest held-out travel improvement, **154926808**, was additionally inspected before and after. Its estimate falls **53.8 → 20.7 tiles**, but occupancy falls **46.1% → 28.1%**, and a long upper main-route arm remains. Return circulation improves at the cost of looser overall organization. The current score underrepresents this compactness tradeoff; this is not an unqualified visual improvement.

[Before](generalization/baseline/geometry-154926808.png) · [After](generalization/final/geometry-154926808.png). This diagnostic was chosen after evaluation for its largest measured improvement, separately from the three preselected previews.

Relative to Watabou, real circulation, functional focal halls and rectangle assemblies are present. Frontage packing, consistent spacing and route rhythm remain less reliable. Two held-out side excursions still exceed 50 tiles. No semicircle appeared in this new batch. Game integration remains deferred.

## Verification

- **40/40 tests** and the production build passed before held-out evaluation. [Test log](generalization/tests.tap).
- **23/24** new requests generated valid maps: 11/12 development and 12/12 held-out. Six paired valid cases shortened their side excursions; none lengthened them. The same development request failed before and after. [Paired report](generalization/final/comparison.json).
- All six old demonstration maps were regenerated and validated. Their room arrays remain identical to the archived versions, so these were not individually redrawn. [Comparison](generalization/fixed-regressions.json).
- Generator source was frozen before held-out inspection. The spatial-quality evaluator is byte-for-byte unchanged. [Protocol](generalization/README.md).
- Function-6 remains **18.0 tiles / 2.7 seconds** in serial Node generation. The earlier 24-room cases took **15.7 and 6.6 seconds**; browser load/generate/validate/render took **11.1 and 5.4 seconds**. The new batch contains a **28.0-second** request. These are local observations, and extra repair searches cost time. [Node](branch-performance/current.json) · [Browser](branch-performance/browser.json).

The next algorithm issue is the combined acceptance criterion: shortening a side excursion alone must not stand in for better whole-map composition. Long branches, failed searches and added search cost remain open. This iteration establishes general feedback and independent measurement; it does not mark all algorithm goals complete.

