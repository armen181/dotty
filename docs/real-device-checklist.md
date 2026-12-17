# Real-device checklist (SPEC section 20)

None of these could be tested without hardware. Fill in results on a real B1/B21, iPhone/iPad and Android phone.

| # | Check | If it fails | Result |
|---|---|---|---|
| 1 | B1 on Android: connect, print, correct size and direction | try the other print methods; check `rotateCw` | Open |
| 2 | Is the picture centred on 50 mm and on narrower labels? | use alignment setting; add fixed offset per label size | Open |
| 3 | Darkness of the 12 patterns and of photos | change default density; photo brightness is `gamma` in `autoLevels` | Open |
| 4 | iPhone/iPad with beacio: does filtering by name find the printer? | filter by service only, or `acceptAllDevices` | Open |
| 5 | iPhone: do fast writes and replies work? | raise packet interval: `client.setPacketInterval(20)` | Open |
| 6 | Does the B1 report the label size? | keep asking the parent | Open |
| 7 | Lid open, no paper and low battery give expected problems | extend `PROBLEMS` table | Open |
| 8 | Printer switches itself off: is silent reconnect good enough? | longer auto-off via `client.setAutoShutdownTime()` | Open |
| 9 | Fill speed on a mid-range phone | half resolution (7.2) | Open |
| 10 | Two or three children of different ages, watched without helping | change the design, not the child | Open |

Hardware checks require a real printer and devices and could not be run in this environment.
