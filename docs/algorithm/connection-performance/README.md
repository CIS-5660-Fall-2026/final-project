# Connection extension timing checks

These cases ran sequentially on the same machine with Node.js 24. The final Node run completed before the isolated production-browser run started. Generation excludes validation and SVG/export; the browser measurement includes page navigation, generation, validation and rendering. System load and JIT warm-up vary, so individual differences are not a formal performance estimate.

| Seed | Base rooms | Before extension, Node | Current Node | Validation | Browser end-to-end |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1473 | 20 | — | 3.78 s | 26 ms | — |
| 5660 | 20 | — | 4.23 s | 31 ms | — |
| 2306 | 20 | — | 12.62 s | 30 ms | — |
| 1094090848 | 20 | — | 6.22 s | 26 ms | — |
| 431373316 | 20 | — | 2.30 s | 61 ms | — |
| function-6 | 20 | 2.49 s | 2.68 s | 27 ms | 2.38 s |
| large-default | 24 | 8.87 s | 11.30 s | 38 ms | 7.48 s |
| program-check-0 | 24 | 3.30 s | 3.51 s | 62 ms | 3.99 s |

Both 24-room cases retain the same selected program revision, graph-attempt count and side-branch estimate as the pre-extension baseline. Large-default also retains exactly the saved floor path. Program-check-0 replaces an orthogonal return with a shorter diagonal, preserving rooms and cycle count. These checks show that the new connection pass did not reintroduce minute-long waits in the reported cases; they do not guarantee a latency bound for every seed.

[Raw current Node results](current.json) · [Browser results](browser.json) · [Pre-extension Node baseline](../search-performance/before-connections.json). The initial exploratory `mixed-load.json` overlapped its last two Node cases with browser work; it is retained but is not used in this table.

Reproduce with `BENCH_DIRECTORY=connection-performance`, `BENCH_REVIEW=1` and `BENCH_LABEL=current` using `node scripts/benchmark-search.ts`. Wait for completion before running `node scripts/capture-review.mjs` with `BENCHMARK_UI=1`, the same directory and `REVIEW_URL=http://127.0.0.1:4173/`.
