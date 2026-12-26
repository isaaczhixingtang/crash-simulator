# Change History departures

[Gameplay video](flow.mp4) · [38 scenarios and sources](scenarios.md) · [Test output](verification.txt) · [Browser checks](browser.txt)

The silent recording shows the Ethiopian Airlines 302 climb and trim malfunction, then the KLM 4805 reconstruction, automatic runway takeover, acceleration, rejected takeoff and return home. Playback is accelerated to about 1.8×.

| Selection and reconstruction | Player control |
|---|---|
| [![Start](start.png)](start.png) | [![Catalog](catalog.png)](catalog.png) |
| [![Ethiopian Airlines](reconstruction.png)](reconstruction.png) | [![Initial climb](climb.png)](climb.png) |
| [![Trim malfunction](emergency.png)](emergency.png) | [![Before takeoff](before-takeoff.png)](before-takeoff.png) |
| [![Reject takeoff](reject.png)](reject.png) | [![Safe stop](success.png)](success.png) |

The fixed-step tests fly each scenario with keyboard inputs. Chrome checks load each reconstruction and playable departure, test the filters, check runway and airborne failure, retry and return to free flight. Additional approach and runway landing images from the original version are retained for comparison.
