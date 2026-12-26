# Change History evidence

[Watch the gameplay recording](flow.mp4) · [Scenario register and sources](scenarios.md) · [Automated checks](verification.txt) · [Chrome checks](browser.txt)

The silent recording follows US Airways 1549 through selection, all three scenes, automatic takeover, a flare with the down arrow, a safe ditching, the catalog and home. The video runs at about 1.39× speed.

| Selection | Flight |
|---|---|
| [![Start menu](start.png)](start.png) | [![Flight catalog](catalog.png)](catalog.png) |
| [![Reconstruction](reconstruction.png)](reconstruction.png) | [![Hudson takeover](emergency.png)](emergency.png) |
| [![Ditching result](success.png)](success.png) | [![Failed approach](failure.png)](failure.png) |
| [![Heathrow](approach-1.png)](approach-1.png) | [![Runway result](runway-success.png)](runway-success.png) |

## Other aircraft and settings

| Flight | Reconstruction | Recovery |
|---|---|---|
| British Airways 38 | [777](livery-1.png) | [Heathrow](approach-1.png) |
| Air France 4590 | [Concorde](livery-4.png) | [Paris](approach-4.png) |
| Aloha 243 | [737](livery-5.png) | [Maui](approach-5.png) |
| China Airlines 605 | [747](livery-9.png) | [Kai Tak](approach-9.png) |
| Southwest 1380 | [737](livery-14.png) | [Philadelphia](approach-14.png) |
| Air India Express 812 | [737](livery-19.png) | [Mangaluru](approach-19.png) |
| Garuda Indonesia 421 | [737](livery-23.png) | [Bengawan Solo](approach-23.png) |

The simulation tests use keyboard inputs at fixed time steps to complete all 32 approaches. The Chrome checks load each reconstruction and skip to each playable aircraft. They exercise failure, retry, braking and runway success at Heathrow, then check that free flight and its emergency picker still work. Frame rate is a two-second headless Chrome sample on the Heathrow approach. It is hardware-dependent.
