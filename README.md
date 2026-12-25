# Impact Flight Simulator

A desktop WebGL 2 game built with React, TypeScript, Vite and Three.js. Choose from 22 aircraft and five environments. Every flight starts airborne.

## Play locally

Use Node.js 24 and npm. Run `npm ci --include=dev` followed by `npm run dev`. Open the address Vite prints, usually [localhost:5173](http://localhost:5173).

For a first crash, start the 737 at the airport. Hold ↑ for about a second to pitch down, release and wait for impact. Press P to replay it at quarter speed. Drag to look around the debris. For a city collision, fly straight ahead from the default spawn. Try a gentle landing with gear down, wings level and a descent below 5 m/s.

| Control | Action |
| --- | --- |
| W / S | Increase / decrease throttle |
| ↑ / ↓ | Pitch down / up |
| ← / → | Bank left / right |
| Q / E | Yaw left / right |
| G / F | Toggle landing gear / flaps |
| B | Hold brakes |
| M | Toggle mouse steering. Move toward the screen center to neutralize input |
| Drag / scroll / C | Orbit / zoom / cycle camera |
| Space | Switch between normal and quarter speed |
| P | Replay the last six recorded seconds, initially at quarter speed |
| R / Esc | Restart / return to the selector |

The Controls panel pauses flight. Sound starts muted. Replay uses the original inputs at 90 simulation steps per second and stops recording three seconds after the first component separates. Restart clears the recording.

## Implementation and limits

- `src/fleet.ts` builds original parametric models with sectional fuselages, wing panels, tail surfaces, engines and gear. Append a definition to the fleet table and configure any special geometry in `model`. Existing row indices select airframe details. Run `node scripts/thumbs.mjs` against the dev server to update previews.
- `src/sim.ts` models thrust, drag, lift, stall, bank and surface contact. Each section has a damage threshold and parent connection. Impacts can travel up the structure. A failed parent releases its children. Debris inherits velocity and spin and can strike other pieces, terrain and obstacles. Fuel damage can cause leaks, fire and an explosive flash.
- `src/world.ts` builds the airport, city, mountain valley, islands and test range. Scenery is finite. City buildings break as whole units and emit rubble. Terrain heights and contact shapes are approximate.
- `src/game.ts` handles inputs, sound, camera, the fixed simulation clock and replay. `src/effects.ts` renders instanced particles. Static scenery and aircraft details are batched. The idle selector redraws only on view changes.
- Aircraft dimensions and flight coefficients are gameplay approximations. Shared procedural shapes, simplified joint failure, collision proxies and water drag keep the simulation practical in a browser. This game is unsuitable for flight training or real accident reconstruction.

## Verification

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Use `npm run preview` to serve the production build.

With Google Chrome installed and the server running, run the scripts below. Set GAME_URL to the preview address when testing production. The default is the Vite development address.

```sh
node scripts/check.mjs
node scripts/capture.mjs
node scripts/capture.mjs --video
```

The capture script drives Chrome with a controlled animation clock. The silent MP4 combines actual browser frames at 15 fps and holds the selection screens for readability. It is not a real-time performance benchmark.

## Recorded results

- [Gameplay video](evidence/gameplay.mp4)
- [Startup](evidence/start.png) · [Aircraft library](evidence/fleet.png) · [Map selection](evidence/selection.png) · [Controls](evidence/controls.png) · [Side view and HUD](evidence/flight-controls.png)
- [Airport](evidence/airport.png) · [City](evidence/city.png) · [Mountains](evidence/mountains.png) · [Islands](evidence/islands.png) · [Sandbox](evidence/sandbox.png)
- [Impact](evidence/impact.png) · [Detached sections and fire](evidence/debris.png) · [Building destruction](evidence/building.png) · [Water impact](evidence/water.png) · [Slow replay](evidence/replay.png) · [Restart](evidence/restart.png)
- [Physics tests](evidence/physics.txt) · [Browser run](evidence/browser.txt) · [Type-check, lint and build](evidence/build.txt)
