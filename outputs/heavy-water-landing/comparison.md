# Water landing simulations

Each run used fleet[0] on map 3 for 180 physics ticks. The baseline was acb4917.
Hard landings started at 8 m with 120 m/s forward and 35 m/s down.
The gentle run started at 2 m with 1 m/s forward and 5 m/s down.
After early water contact, throttle moved to idle or to 80% for the below-20% case.

Peak pieces count fragments plus visible, independently moving sections other than the core.
A wing assembly counts once even when it carries several panels. The cockpit is part of the nose.
Pitch is the starting angle in radians. Section lists describe the peak frame.

| Throttle | Approach | Peak before → after | Sections before → after | Nose before → after | Independent sections after |
|---|---|---:|---:|---|---|
| 19.9% | level | 3 → 3 | 0 → 0 | on core → on core | none |
| 20% | level | 198 → 241 | 4 → 11 | on detached forward hull → on core | hull, tail, wing ×6, stabilizer ×2, fin |
| 30% | -0.18 | 212 → 238 | 5 → 9 | free → free | nose, hull ×2, wing ×6 |
| 30% | 0.18 | 60 → 103 | 7 → 13 | on detached forward hull → on core | hull, tail, wing ×6, stabilizer ×2, engine ×2, fin |
| 40% | level | 198 → 241 | 4 → 11 | on detached forward hull → on core | hull, tail, wing ×6, stabilizer ×2, fin |
| 40.1% | level | 198 → 198 | 4 → 4 | on detached forward hull → on detached forward hull | hull ×2, wing ×2 |
| 30% | gentle | 0 → 0 | 0 → 0 | on core → on core | none |
