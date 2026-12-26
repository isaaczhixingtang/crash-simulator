# Change History departures

[Gameplay video](flow.mp4) · [38 scenarios and sources](scenarios.md) · [Test output](verification.txt) · [Browser checks](browser.txt)

The silent recording shows both historical outcomes before control passes to the player. Ethiopian Airlines 302 strikes terrain, then the player takes over in the climb. KLM 4805 collides with Pan Am 1736, then the player rejects the takeoff and returns home. Playback is accelerated to about 1.4×. The animations are illustrative and the breakup physics are approximate.

[Terrain impact](terrain-impact.png) · [Runway collision](collision.png) · [Aftermath](aftermath.png)

| Selection and reconstruction | Player control |
|---|---|
| [![Start](start.png)](start.png) | [![Catalog](catalog.png)](catalog.png) |
| [![Ethiopian Airlines](reconstruction.png)](reconstruction.png) | [![Initial climb](climb.png)](climb.png) |
| [![Trim malfunction](emergency.png)](emergency.png) | [![Before takeoff](before-takeoff.png)](before-takeoff.png) |
| [![Reject takeoff](reject.png)](reject.png) | [![Safe stop](success.png)](success.png) |

The fixed-step tests fly each scenario with keyboard inputs. Chrome checks load each reconstruction and playable departure, test the filters, check runway and airborne failure, retry and return to free flight. Additional approach and runway landing images from the original version are retained for comparison.
