# Balanced whole-map feedback: visual review

## User review batch: 16 fresh random seeds

The current engine is unchanged for this batch. Sixteen seeds were fixed before any generation, all with identical 20-base-space settings and decoration disabled. All 16 requests are retained in [the numbered gallery](random-review-2026-12-01/index.html), with PNG/SVG/restorable JSON for every map. [Manifest](random-review-2026-12-01/manifest.json) · [Raw measurements](random-review-2026-12-01/report.json) · [Per-image visual observations](random-review-2026-12-01/self-review.html).

All sixteen full-resolution geometry PNGs were inspected against the saved Watabou reference. All pass geometry validation, but only **6/16** have estimated side excursions at or below 24 tiles. The maximum is **47.9 tiles**. Generation time ranges from **1.78 to 10.14 seconds**, median **4.98 seconds**, measured serially in separate Node processes. This batch tests one 20-space configuration, not the previously failing 24-space configurations.

Recurring visual issues include returns concentrated in one group while another arm remains long (01, 02, 13, 16), large gaps between connected groups (05, 09, 14), repeated broad galleries extending a long axis (03, 07, 15), and awkward sharp or narrow leftover gaps around hall approaches or nearby returns (03, 10, 12, 15). These are manual observations, not additional validator failures. Samples 05, 07 and 15 show why a low branch metric alone cannot certify good composition. The layout order was not sorted by quality. User feedback is pending; no seed-specific edits were made.

The previous review is preserved in [balanced-feedback/previous-review.md](balanced-feedback/previous-review.md). This iteration changes general replacement acceptance and repair budgeting. It does not remodel individual seeds. [Full protocol and results](balanced-feedback/README.md) include every failure and tradeoff.

## Preselected outputs and Watabou comparison

The first three held-out 20-space requests were selected in the manifest before generation. Settings are identical except seed. All three add two independent narrow passage nodes; broad galleries remain separate spatial roles. Their chamber trees are distinct after collapsing narrow passages: [preview measurements](balanced-feedback/preview-review.json).

I inspected these actual floor/grid PNGs against the supplied [Watabou reference](../references/watabou-review.jpg), looking at room-to-passage scale, independent circulation, branch length, returns, frontage grouping and empty gaps. **Their room arrays are unchanged from the previous generator.** They demonstrate retained behavior, not a newly improved average map quality.

- **742926808:** A real quarter-circle closes the upper-central route; a regular hexagonal distributor and two-sided gallery groups are visible. The outer left and right arms still spread the composition along one dominant axis (principal aspect 2.36). Two angled hall approaches crowd a small triangular gap beneath a terminal room. The geometry passes collision checks, but that sharp leftover gap is visually awkward. The side estimate is **32.5 tiles**, above target.
- **1378265405:** The octagonal hall links an upper return and the right-hand gallery. Occupancy is high at **49.8%**, but the long left-hand series of broad public spaces has a repetitive rhythm and extends far from the focal hall. The narrow circulation is concentrated toward the right. This demonstrates why density alone cannot certify a good plan. The side estimate is **35.6 tiles**, above target.
- **1682883558:** The central octagonal hall organizes the upper group, right-hand destinations and lower galleries. The thin left-hand return is real connected floor; overall proportions are more balanced (principal aspect 1.47). The lower terminal rooms still repeat a similar size and spacing, and the right-hand arm remains an outward extension. The side estimate is **23.9 tiles**, within the preference but not proof of aesthetic completeness.

![Held-out seed 742926808](balanced-feedback/current/geometry-742926808.png)
![Held-out seed 1378265405](balanced-feedback/current/geometry-1378265405.png)
![Held-out seed 1682883558](balanced-feedback/current/geometry-1682883558.png)

Relative to Watabou, the generator provides actual independent circulation, tile-based rectangle assemblies, regular focal halls and return routes. The reference packs frontage groups and circulation more consistently. Our outer arms, repeated gallery rhythm and awkward leftover gaps remain visible. This iteration's guard prevents some regressions; it does not yet improve those properties across arbitrary seeds.

## Known composition regressions

Two development cases were also inspected before/after, separately from the preselected previews:

- **154926808:** The previous branch-only selection created a very long upward arm and reduced occupancy to **28.1%**. The new guard retains the original, denser **46.1%** map with an octagonal hub and quarter-circle return. The price is that the side estimate returns from **20.7 to 53.8 tiles**. The long side route still needs a structural solution. [Before](balanced-feedback/baseline/geometry-154926808.png) · [Current](balanced-feedback/current/geometry-154926808.png).
- **218919407:** The previous short-branch replacement spread room groups across one long horizontal axis (principal aspect **2.77**). Retaining the original balances the spread (**1.26**) but leaves a long lower arm and raises the side estimate **32.7 → 35.8 tiles**. [Before](balanced-feedback/baseline/geometry-218919407.png) · [Current](balanced-feedback/current/geometry-218919407.png).

Both are explicit tradeoffs, not unqualified improvements. The useful compact repair for **1125744847** is retained at **17.0 tiles / 41.3% occupancy**. Function-6 remains **18.0 tiles**.

## Verification and limits

- **44/44 tests and production build passed** before source freeze. [Tests](balanced-feedback/tests.tap) · [Freeze](balanced-feedback/freeze.json).
- Six known requests: **5/6 valid**, same failure as before. Two maps reject earlier branch-only replacements; three successful room arrays remain identical.
- Twelve fresh held-out requests: **10/12 valid**, identical success/failure outcomes before and after. The two failures are 24-space requests. All ten successful room arrays and branch estimates are unchanged; only four are within 24 tiles. This is no evidence of a general branch-length improvement.
- No accepted replacement violates the new composition or repair-budget constraints. The quality evaluators and room grammar were not changed to improve the reported scores.
- Held-out repair probes fall **5.1%**, but total probes fall only **0.13%**. Local generation median changes **10.4 → 9.8 seconds**, with current maximum **25.8 seconds** including failures. Individual runs also slow down. These single observations do not establish a broad speedup. [Raw data](balanced-feedback/paired-report.json) · [Summary](balanced-feedback/summary.json) · [All-case gallery](balanced-feedback/comparison.html).
- The rebuilt browser app generates, validates and renders function-6 and both existing 24-room checks. [Browser measurements](balanced-feedback/browser.json).

The next algorithm priorities are coordinated branch/group placement and return routing, plus initial-search failure recovery and cost. Game integration remains deferred.
