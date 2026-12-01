# Balanced whole-map feedback

The previous branch-only acceptance rule could exchange a compact map for a much looser one just to reduce side travel. This iteration protects composition while retaining bounded branch repair. It changes shared search and acceptance rules, not seed-specific geometry. Room grammar, connection primitives and the spatial-quality evaluator are unchanged.

## Acceptance and search

- Every replacement must retain at least 90% of the **original incumbent's** occupancy. Repeated replacements cannot accumulate density losses.
- Bounds aspect may not exceed max(1.7, original aspect); principal aspect may not exceed max(1.8, original principal aspect). These soft proportions come from the existing placement score. Existing elongated layouts may improve without being required to become square immediately.
- The unchanged branch evaluator must improve by more than 0.5 tile, and the combined spatial score may worsen by at most one. Existing hard geometry/role checks still apply.
- Reject composition regressions before expensive optional connection refinement. Measure both candidates with identical connector capabilities so toggles still preserve room contours.
- Order up to three repair programs by optimistic abstract cycle coverage. They share **1.5 million probes** rather than each receiving one million. Each attempt gets at most 80 expansions / one million probes, scaled down if the shared budget is nearly spent. Quick failures leave budget for subsequent programs.
- `program.branchRepair` records before/after composition, acceptance, rejection reasons and actual repair probes. The shared budget covers additional improvement searches, **not the entire initial embedding/recovery search**.

The initial development trial simply capped attempts at two. It missed an otherwise feasible, more compact repair. That trial is preserved in [two-attempt-trial.json](two-attempt-trial.json); the final algorithm uses remaining shared budget for the third program as well. The known regression was part of development, not held-out evaluation.

## Reproducible evaluation

[Manifest](manifest.json) fixes six known regressions and twelve fresh held-out seeds, split evenly between 20 and 24 base spaces. All other parameters match, with decoration disabled. Narrow passage nodes are additional to the base room count. The first three held-out 20-room seeds are preselected for visual inspection; the sample is not filtered for attractive output.

[baseline-engine](baseline-engine/) contains the previous shipped source, copied before this iteration. [freeze.json](freeze.json) records the final source hash before held-out generation. A changed hash prevents the held-out runner from continuing. Each before/after pair runs sequentially in separate Node processes, alternating order by manifest index. Generation time excludes validation and file rendering. The 45-second timeout and failed searches remain in the dataset. Timings are single local observations, not a hardware-independent speed guarantee.

Run from the repository root with Node 24+:

```powershell
$env:AUDIT_SPLIT='regression'
node scripts/audit-balanced.ts
# Held-out phase requires freeze.json to match the current source hash.
$env:AUDIT_SPLIT='holdout'
node scripts/audit-balanced.ts
node scripts/summarize-balanced.ts
```

Completed cases resume from the source-matched report. [Paired raw measurements](paired-report.json), [summary](summary.json) and the [all-case comparison gallery](comparison.html) include failures and tradeoffs. [Visual review](../visual-review.md) compares actual geometry with the supplied Watabou reference. [Previous review](previous-review.md) is retained.

## Known regression outcomes

| Seed | Side estimate, previous → current | Composition outcome |
| --- | --- | --- |
| 154926808 | 20.7 → 53.8 tiles | Rejects the diluted alternative; occupancy returns from 28.1% to 46.1%. The long branch remains unresolved. |
| 218919407 | 32.7 → 35.8 tiles | Rejects a long-axis alternative; principal aspect improves from 2.77 to 1.26. Occupancy changes from 44.1% to 41.0%. |
| 1125744847 | 17.0 → 17.0 tiles | Preserves the successful repair: 41.3% occupancy and three loops. |
| function-6 | 18.0 → 18.0 tiles | Same room geometry; no added repair search. |
| large-default, 24 rooms | 27.4 → 27.4 tiles | Same room geometry; still above the preferred branch budget. |
| 284238087, 24 rooms | Fails → fails | No feasible embedding found; retained as a failure. |

These are tradeoffs, not six universal improvements. In particular, the first two branch estimates increase relative to the previous shipped version because their replacements fail the new composition guard. Known-case generation times range from 2.7 to 19.9 seconds in this paired run. The three successful unchanged maps retain identical room arrays. **44/44 tests and the production build passed before the held-out source freeze.**

## Held-out outcomes

| Fixed group | Valid, previous → current | Generation median, previous → current | Current maximum |
| --- | --- | --- | --- |
| 6 new 20-space requests | 6/6 → 6/6 | 6.14 → 6.41 s | 22.51 s |
| 6 new 24-space requests | 4/6 → 4/6 | 16.99 → 16.82 s | 25.81 s |
| All 12 new requests | 10/12 → 10/12 | 10.41 → 9.83 s | 25.81 s |

Timings include failed requests. There were no 45-second timeouts. Both failures, **1017667156** and **230489406**, fail in both versions. All ten successful room arrays and branch estimates are unchanged; four meet the preferred 24-tile branch budget. One previously useful repair remains accepted. There is **no measured general improvement in branch length** in this held-out sample.

Additional-repair probes fall **2,529,965 → 2,401,242 (5.1%)**; total probes fall **97,140,030 → 97,011,307 (0.13%)**. Initial layout search dominates, so these measurements do not support a broad speedup claim. Every current valid result satisfies the new original-composition guard and repair-budget check. These checks report zero violations, not universal architectural quality.

The first three held-out previews are **742926808**, **1378265405**, and **1682883558**, with estimated branches **32.5**, **35.6**, and **23.9 tiles**. Their [visual review](../visual-review.md) records long outer arms, repeated gallery rhythm and an awkward gap near angled hall approaches as remaining weaknesses.

The production browser smoke checks also pass: function-6 **1.97 s**, large-default (24 rooms) **7.76 s**, program-check-0 (24 rooms) **4.32 s**, including page load, generation, validation and rendering. The last case still warns about relaxed regional preferences and a return-count shortfall. [Browser report](browser.json). These are a different measurement from the serial Node generation audit.

## Limits and project stage

The algorithm is in whole-map quality and stability verification after the connection-extension stage. Protecting composition is not a universal aesthetic test. A rejected short-branch layout may leave a longer branch in the retained map. Graph-based travel remains an estimate rather than a playable character's navigation distance. Initial graph embedding can still fail or dominate generation time. Semicircles remain a validated primitive without a demonstrated default-map selection.

Next algorithm work must address long branches **without sacrificing packing**, and improve failure recovery under a bounded initial-search cost. Game/art/character integration remains deferred.
