# Impact Flight Simulator

A desktop WebGL 2 game built with React, TypeScript, Vite and Three.js. Choose from 28 aircraft and four environments. Free flight starts on the runway at the airport and airborne elsewhere. Change History also includes runway starts.

## Play locally

Use Node.js 24 and npm. Run `npm ci --include=dev` followed by `npm run dev`. Open the address Vite prints, usually [localhost:5173](http://localhost:5173).

For a first crash, start the 737 at the airport. Hold ↑ for about a second to pitch down, release and wait for impact. Once the fuselage breaks apart, [explore the crash site](evidence/freecam/explore.mp4) with WASD, drag the mouse to look around, and use Q to descend or E to ascend. The camera follows the wreckage until your first movement or drag. Press P to replay the flight at quarter speed. For a city collision, fly straight ahead from the default spawn. Try a gentle landing with gear down, wings level and a descent below 5 m/s.

For a [belly landing](evidence/trijets/belly-landing.mp4), select the Boeing 727 at the airport. Hold S to idle the engines and tap ↑ for about 0.2 seconds to lower the nose by 3–4°. Leave the wheels up and keep the wings level. The fuselage sheds panels as it slides. A faster, harder touchdown can tear out larger pieces or break up the aircraft.

| Control | Action |
| --- | --- |
| W / S | Increase / decrease throttle |
| ↑ / ↓ | Pitch down / up |
| ← / → | Bank left / right |
| Q / E | Exterior rudder left / right |
| F | Enter the cockpit or return to exterior while seated |
| Q / X | Cockpit rudder left / right |
| Drag | Look around inside the aircraft |
| E | Leave the seat or sit again near the pilot position |
| WASD | Walk relative to your view, within the available space |
| G / H | Toggle landing gear / flaps |
| B | Hold brakes |
| M | Toggle exterior mouse steering. Move toward the screen center to neutralize input |
| Drag / scroll / C | Orbit / zoom / cycle camera |
| V | Toggle landing gear camera |
| Space | Switch between normal and quarter speed |
| P | Replay the last six recorded seconds, initially at quarter speed |
| R / Esc | Restart / return to the selector |

Open **Emergencies** in Free Flight to pause and choose from 27 scenarios. Unavailable options are dimmed. Try a crosswind gust in the air, a main tire blowout while rolling on the runway, or a compressor surge with power applied. An airspeed indicator failure shows **INOP** on the HUD while the aircraft continues flying at its actual speed. Engine failure removes one engine’s thrust. Fire also consumes fuel and progressively damages the burning section. A cargo blast removes the aft fuselage and tail controls. Press Esc to dismiss the menu without triggering anything.

The Controls panel pauses flight. Sound starts muted. Replay uses the original inputs at 90 simulation steps per second and stops recording three seconds after the central fuselage breaks up. Emergency inputs are recorded with flight controls. Restart clears the recording, damage and debris.

## Change History

Choose **Change History** in the hangar. Search the 38 flights by year, location, flight or aircraft. The left aircraft type is the original variant and the right type is the playable model. Watch the 18-second captioned reconstruction or skip to take control. The source links open in another tab.

- **Initial climb** begins just after liftoff with gear up. Follow the countdown and pitch guidance. Later events are brought forward into the departure area, so the entire recovery fits in one local flight. Press G with enough time to extend the gear if landing on a runway.
- **Before takeoff** starts stationary. For KLM 4805 and Singapore Airlines 006, hold B for two seconds to stay clear. To attempt a rejected takeoff, hold W to accelerate, then release W and hold S and B together when the warning appears. Stop short of the traffic, construction or debris.
- For a runway recovery, keep the wings level, descend at no more than 5 m/s and land on the marked strip. Reduce thrust with S and hold B until your speed falls below 8 m/s.
- For water, keep the gear up and line up between the orange markers. Tap ↓ near 25 ft to raise the nose. Keep the wings level and descend at no more than 4.8 m/s. Space slows the simulation for fine adjustments.
- R restarts the departure. Esc returns to the catalog. Results offer retry, replay reconstruction, catalog and home. Free-flight emergency selection and input replay stay in free flight.

The films show the historical outcome before takeover, including impact and the immediate aftermath for crashes. The simulator animates aircraft damage and debris. Impact locations and breakup sequences are illustrative. Takeover is a fictional recovery scenario with a compressed route, simplified weather and, in some cases, less severe damage. Airport layouts, terrain, buildings and operator paint are procedural approximations. See the [scenario register and sources](evidence/history/scenarios.md) and [gameplay recording](evidence/history/flow.mp4).

## Implementation and limits

- `src/fleet.ts` builds original parametric models with sectional fuselages, wing panels, tail surfaces, engines and gear. Append a definition to the fleet table and configure any special geometry in `model`. Existing row indices select airframe details. Run `node scripts/thumbs.mjs` against the dev server to update previews.
- `src/sim.ts` models thrust, drag, lift, stall, bank and surface contact. Each section has a damage threshold and parent connection. Impacts can travel up the structure. A failed parent releases its children. Fuel damage can cause leaks, fire and an explosive flash.
- `src/fragments.ts` samples the painted surfaces of failed parts and scatters up to 1,800 instanced pieces. Fragments inherit aircraft velocity and respond to the impact normal, gravity, drag, terrain and water. Individual shards skip collisions with one another and buildings to bound simulation cost.
- `src/world.ts` builds the airport, city, mountain valley and islands. Scenery is finite. City buildings break as whole units and emit rubble. Terrain heights and contact shapes are approximate.
- `src/game.ts` handles inputs, sound, camera, the fixed simulation clock and replay. `src/effects.ts` renders instanced particles. Static scenery and aircraft details are batched. The idle selector redraws only on view changes.
- Aircraft dimensions and flight coefficients are gameplay approximations. Shared procedural shapes, simplified joint failure, collision proxies and water drag keep the simulation practical in a browser. This game is unsuitable for flight training or real accident reconstruction.

## Verification

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Use `npm run preview` to serve the production build.

With Google Chrome installed and the server running, run the scripts below. Set GAME_URL to the preview address when testing production. The default is the Vite development address.

```sh
node scripts/check.mjs
node scripts/capture.mjs
node scripts/capture.mjs --video
node scripts/capture.mjs --damage
```

The capture script drives Chrome with a controlled animation clock. The silent MP4 combines actual browser frames at 15 fps and holds the selection screens for readability. It is not a real-time performance benchmark.

## Recorded results

- [Emergency and impact recording](evidence/emergencies.mp4) · [Automated checks](evidence/damage-checks.txt)
- [Gentle landing](evidence/impact-gentle.png) · [Nose gear collapse](evidence/impact-moderate.png) · [Severe impact](evidence/impact-severe.png) · [Debris](evidence/impact-debris.png)
- [Emergencies](evidence/emergencies-menu.png) · [Wing break](evidence/wing-break.png) · [Engine failure](evidence/engine-failure.png) · [Engine fire](evidence/engine-fire.png) · [Cabin fire](evidence/cabin-fire.png) · [Cargo explosion](evidence/cargo-explosion.png) · [Replay](evidence/emergency-replay.png)

### Free-flight maps

[Selector](evidence/maps/selector.png) · [Flight video](evidence/maps/gameplay.mp4) · [Verification](evidence/maps/verification.txt)

- [Airport](evidence/maps/airport.png) has tree-lined villages outside both runway approaches.
- [City](evidence/maps/city.png) has two divided highways with [moving traffic](evidence/maps/traffic.png). The [airport](evidence/maps/city-airport.png) is 1.26 km east of spawn, with a 4.2 km runway parallel to your initial heading. Traffic is visual scenery.
- [Mountains](evidence/maps/mountains.png) mixes rolling hills with five higher peaks.
- [Islands](evidence/maps/islands.png) ranges from small sandy islets to large forested islands.

Run `GAME_URL=http://localhost:5173 node scripts/map-capture.mjs` with Vite running to reproduce the flight captures. The script uses preset starting positions and camera angles.

### Original flight controls and scenery captures

- [Gameplay video](evidence/gameplay.mp4)
- [Startup](evidence/start.png) · [Aircraft library](evidence/fleet.png) · [Map selection](evidence/selection.png) · [Controls](evidence/controls.png) · [Side view and HUD](evidence/flight-controls.png)
- [Airport](evidence/airport.png) · [City](evidence/city.png) · [Mountains](evidence/mountains.png) · [Islands](evidence/islands.png)
- [Impact](evidence/impact.png) · [Detached sections and fire](evidence/debris.png) · [Building destruction](evidence/building.png) · [Water impact](evidence/water.png) · [Slow replay](evidence/replay.png) · [Restart](evidence/restart.png)
- [Physics tests](evidence/physics.txt) · [Browser run](evidence/browser.txt) · [Type-check, lint and build](evidence/build.txt)


The history tests sample each reconstruction, load every environment and fly each recovery with simulated keyboard inputs. To reproduce browser checks, set `GAME_URL` to the running Vite server and run `node scripts/history-browser.mjs` and `node scripts/history-capture.mjs` with Chrome installed. Regenerate the register with `npx tsx scripts/history-evidence.ts`.

### Inside the aircraft

Press F during live flight. Read flight data on the HUD. Panel instruments are decorative. E releases all controls including the brakes. The last throttle setting stays in effect while fuel burns and emergencies continue. There is no autopilot, even on the ground. In larger cabins you start facing aft. Backtrack to the seat and press E to fly again. Fighters allow a small shift under the canopy and light planes have very little room. A separated flight deck or forward fuselage returns you to exterior view. Replay uses the recorded flight commands and an exterior camera.

See the [fleet layout notes and reference links](INTERIORS.md).
