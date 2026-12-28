# Cabin verification

[118 tests passed](tests.txt) with no skips. [Lint, TypeScript and the production build](checks.txt) completed successfully. Git diff whitespace check passed.

## Chrome

The production smoke test used the bundled game with Playwright routing and no server. The 737-800, A320neo, 747-400 and A380-800 opened in cockpit view. The 737 check left the seat, walked, returned and sat down again.

The [capture script](../../scripts/deck-capture.mjs) uses a separate instrumented Vite build with the same simulator and renderer. It positions the walker at each landing and sets the viewing direction. The [14-second recording](walkthrough.mp4) uses W key events with a controlled frame clock at 12 frames per second. Direction changes are cuts. The 747 descends first, then climbs. The A380 climbs first, then descends. The floor change was 2.16 deck units on each flight, returning to zero. Sampled frames showed clear landings and no visible floor or rail clipping on the recorded paths.

The browser also exercised the walker directly. Lateral movement stopped 0.435 units from the center of each 0.64 half-width stair. On each second deck the walker moved 3.7 units down a passenger aisle. Cargo explosion trimmed only the 747 main deck and both A380 decks. Both stairways remained forward of the break. The damage array in the [measurements](browser.json) records cockpit deck breached, other deck breached and stairs present, in order.

The ragdoll screenshot uses a staged in-flight release of the captain and an external camera. The seated and released models share procedural geometry, face selection and clothing. The generated textures add detail, but hair silhouettes, joints and some profiles still look stylized.

## Rendering cost

At 1280 × 720 with the full cabin populated, Chrome reported 86 draw calls and 1,050,986 triangles looking down the 747 stairs, and 127 calls and 1,776,734 triangles looking up the A380 stairs. Distant rows use simpler geometry and fewer batches. The ms field averages 20 synchronous render submissions at a fixed pose. It excludes waiting for GPU presentation and does not establish a sustained gameplay frame rate.
