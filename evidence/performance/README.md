# Flight and crash performance

Chrome 159 on Apple M2 (ANGLE Metal), production builds, baseline `72d280b`. The main comparison uses a 1440 × 900 viewport at 1.5 device scale (2160 × 1350 drawing buffer). Both builds use the same antialiasing, 2048² shadow map, particle limits, and 90 Hz physics.

Each row includes 180 real animation frame intervals. Lower times and fewer frames above 25 ms are better. The last row pools all 900 intervals. Values run from baseline to optimized.

| Scenario | FPS | Mean ms | p95 ms | Frames >25 ms |
|---|---:|---:|---:|---:|
| Airport flight | 23.9 → 29.1 | 41.8 → 34.4 | 81.8 → 79.1 | 113 → 88 |
| City | 21.7 → 32.2 | 46.1 → 31.0 | 83.4 → 80.1 | 116 → 66 |
| Mountains | 21.2 → 45.4 | 47.2 → 22.0 | 83.6 → 61.3 | 124 → 26 |
| Cargo explosion | 23.9 → 28.4 | 41.8 → 35.3 | 80.6 → 81.9 | 120 → 86 |
| Runway impact and debris | 22.7 → 23.1 | 44.0 → 43.3 | 83.3 → 83.8 | 132 → 133 |
| Combined | 22.6 → 30.1 | 44.2 → 33.2 | 83.3 → 80.1 | 605 → 399 |

This is one paired high-resolution run. Browser scheduling and system load introduce variation. High-resolution impact frame pacing was essentially unchanged and the explosion still had a large initial hitch. FPS is 1000 divided by mean wall time per interval. The browser advances game time by 1/60 second per animation frame to keep the aircraft, inputs and debris at comparable points. The [recording](gameplay.mp4) uses normal game timing and was captured separately.

## What changed

- A Node CPU profile of repeated dives placed most samples in terrain lookup and ground contact. Flat maps now compute only the transformed vertical coordinate of each tested vertex. Other maps keep the terrain sampler.
- Rendering the sky after opaque geometry avoids hidden cloud shading. The game no longer requests a retained WebGL drawing buffer. The menu, flight, debris and cargo explosion screenshots were byte-identical across builds at 960 × 600.
- Clear-flight WebGL bufferSubData traffic dropped from 206,200 bytes per frame to zero. Impact uploads averaged 225,760 → 52,829 bytes per frame. Draw counts matched across builds. Effects reuse transforms and compact particles in place. Shards with explicit origins skip surface sampling.

## Reproduction

Build each revision with `npm run build` and serve it with `npm run preview`. From the updated checkout, run the following against each preview with Chrome installed.

```sh
GAME_URL=http://localhost:4173 node scripts/performance.mjs
GAME_URL=http://localhost:4173 node scripts/performance.mjs --crash-720p
```

[Before](before.jsonl) and [after](after.jsonl) contain [interval in milliseconds, draw calls, bufferSubData bytes] for every frame. The script launches the 737, changes maps, triggers a cargo explosion, then deploys gear and pitches down into a runway crash. It checks the emergency and structural failure labels.

For the separate [simulation check](simulation.txt), the 737 deploys gear on step 0 and holds ArrowUp for the first 110 of 500 steps. The measurement covers steps 210–499 including drawFx, without WebGL. The first object on each line is baseline, the second optimized. One warm-up and three alternating-order runs matched final aircraft motion, part poses, velocities, loose flags, random seed, particle and shard state with 417 shards. These CPU times include concurrent local work and are diagnostic only.

[Browser checks](browser.txt) · [Tests, lint, type-check and production build](validation.txt)

## Additional 720p crash runs

Two fresh Chrome launches per build in optimized, baseline, baseline, optimized order at 1280 × 720 and device scale 1. Across 360 frames each, [baseline](before-crash-720p.jsonl) → [optimized](after-crash-720p.jsonl) averaged 22.9 → 24.5 FPS, 43.7 → 40.9 ms mean and 88.4 → 79.3 ms p95. Frames over 25 ms increased from 248 to 272, while frames over 50 ms fell from 120 to 106. Crash pacing remains variable despite faster simulation and fewer severe stalls at this resolution.
