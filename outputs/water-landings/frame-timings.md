# Crash frame timings

Three alternating baseline and updated Chrome runs on the same Apple M2 MacBook Air at 1280 × 720 and DPR 1. Chrome 159.0.8154.113 ran headless against production builds. The baseline is commit `e609aee`. The test flies the default 737 on each map with the same inputs and a fixed 60 Hz simulation timeline.

All timings are milliseconds. Each cell reports the median of three per-run measurements. Frames over 25 ms are the median per-run count within the window.

| Scenario | Window | Peak before → after | p95 before → after | Frames over 25 ms before → after |
| --- | --- | ---: | ---: | ---: |
| City | Impact | 107.1 → 104.7 | 107.1 → 104.7 | 1 → 1 |
| City | Initial breakup | 201.1 → 130.9 | 19.2 → 18.3 | 1 → 1 |
| City | Later settling | 21.2 → 20.2 | 20.1 → 19.0 | 0 → 0 |
| Islands water | Impact | 162.2 → 129.5 | 162.2 → 129.5 | 4 → 2 |
| Islands water | Initial breakup | 30.4 → 34.9 | 29.4 → 18.6 | 56 → 1 |
| Islands water | Later settling | 29.7 → 18.8 | 29.2 → 18.0 | 24 → 0 |

The impact window spans eight samples on either side of the first crash HUD update. Initial breakup covers the next 112 samples and settling covers the following 120. The short impact window makes its nearest-rank p95 equal to its maximum. The JSON Lines file includes individual runs, frame intervals, WebGL draw counts and uploaded bytes.

Baseline browser CPU profiles pointed to repeated terrain tests, subdivision of skin triangles outside cutouts, and first-use shader work. The updated build uses direct vertex reads for flat terrain, keeps untouched skin triangles intact, and skips terrain scans for wreckage over open water. Debris keeps its settled transforms between frames.

Reproduce with `GAME_URL=<production-build-url> node scripts/performance.mjs --impacts` on each build.
