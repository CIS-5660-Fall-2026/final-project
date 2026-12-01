# Branch regression and search performance

This review fixes the function-6 regression and the two known slow 24-room cases before extending connection families. Game integration remains later work.

## Side-branch selection

The previous stopping rule accepted the first three successful embeddings. For function-6 these were revisions 1, 3 and 5, with estimated side excursions of 41.9, 36.7 and 54.2 tiles. Revision 6, just beyond the stopping point, reaches 18.0 tiles. The earlier pre-cycle map measured 22.5 tiles under the same evaluator.

Selection now prioritizes feasible candidates at or below 24 tiles of estimated side excursion. Over-budget candidates receive a quadratic excess penalty, and the optional loop-count shortfall no longer dominates branch travel. Search stops after three successes when a candidate meets this preference, otherwise after eight more alternatives following the first success. This remains bounded; other seeds can still exceed 24 tiles when no better candidate is found. Required connectivity, room count, functional interfaces, composition limits and minimum planned returns are unchanged.

The new function-6 has 20 rooms, five actual narrow passages and two returns. The new test compares its measured travel with the archived pre-cycle model, not a hard-coded selected geometry. [Before/after models](../before-search-optimization/) preserve the regression evidence. [Current floor](../geometry-function-6.png).

## Why generation was slow

The baseline CPU profile attributed most work to placement and future-frontage feasibility. Regular-room bounds were repeatedly reconstructed; the same future child attachments were rechecked against an unchanged room prefix; repeated polygon intersections and raster-based room centres added more work. Difficult near-complete plans were repaired only after trying dozens of other graphs.

- Cache ports, regular footprint bounds and search polygons for immutable search objects.
- Compile future attachments once per existing doorway/child/placement prefix; recheck them against each proposed new footprint. Joint doorway assignment remains mandatory.
- Reject disjoint polygon bounds before exact clipping. Bounding-box overlap alone never proves floor overlap.
- Use the constructed interior anchor in placement costs instead of repeatedly retrieving a raster-derived centre. Final entrance/exit navigation remains unchanged.
- Repair up to three nearly complete plans early, only after they have reserved a public return and placed at least 70% of the program. Try expanded original variants, then disclosed regional relaxation. Existing finite expansion/probe caps remain.

Final validation still independently checks continuous geometry, raster connectivity, door interfaces, room functions, planned returns and recomputed quality. This is not a reduction of the collision or validation requirements.

## Local measurements

Node.js 24, the same machine, cases run sequentially with the same parameters (`DEFAULT_PARAMETERS`, props/water/secrets zero). Generation and validation are timed separately; rendering/export is excluded. The original diagnostic baseline used Node CPU profiling, so its elapsed times include profiling overhead. These are local engineering measurements, not a controlled benchmark across machines. The earlier 124-second result under concurrent work is not used as the speedup denominator.

| Case | Base rooms | Baseline generation | Optimized generation | Graph attempts before → after |
| --- | ---: | ---: | ---: | ---: |
| function-6 | 20 | 8.45 s | 2.44 s | 6 → 7 |
| large-default | 24 | 61.90 s | 11.36 s | 46 → 14 |
| program-check-0 | 24 | 48.38 s | 4.70 s | 47 → 11 |

All three validate. The two 24-room cases retain their baseline selected revisions, quality measurements and return counts (three and one). The new search does more quality comparison for function-6 yet finishes sooner. A separate profiled repeat of large-default took 10.16 seconds. The final unprofiled repeat took **2.38 / 10.23 / 3.79 seconds** in table order. Its large-default floor path exactly matches the saved pre-optimization `repair-large.svg`; the report records this equality. Timings vary with system load.

An isolated headless Chrome check of the production build measured page navigation through generation, validation and rendered output: **1.97 / 7.27 / 3.77 seconds** in the same order. These are a separate browser run, not a direct comparison with the Node-only baseline. The UI shows 20 / 24 / 24 connected rooms and 2 / 3 / 1 returns, and function-6 reports the new 18.0-tile estimate. [Browser measurements](browser.json). Run with `BENCHMARK_UI=1` and `REVIEW_URL=http://127.0.0.1:4173/` using `node scripts/capture-review.mjs` after starting the production preview.

- [Baseline timings and attempts](baseline.json)
- [Baseline profile hotspots](profile-summary.json)
- [Optimized timings and candidate quality](optimized.json)
- [Profiled optimized large case](optimized-profile.json)
- [Final unprofiled repeat](optimized-repeat.json)
- [24-room large-default floor](geometry-large-default.png)
- [24-room program-check-0 floor](geometry-program-check-0.png)
- [Same-evaluator comparison of six saved seeds](comparison.json)

Reproduce with `node scripts/benchmark-search.ts`. Set `BENCH_LABEL` to name the output and `BENCH_SEED` to run one case. Each report saves successful candidate diagnostics and separate generation/validation times, plus actual SVG/HTML floor output. The broad 25-seed and 14-parameter checks are correctness smoke checks; their concurrent timings should not be mixed with the serial benchmark.

The large case still takes around ten seconds. Other difficult parameter combinations can take longer or exhaust the bounded search. There is no claim of an instantaneous generator or a 24-tile hard branch bound for every seed.
