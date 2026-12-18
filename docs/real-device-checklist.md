# Real-device checklist (SPEC section 20)

None of these could be tested without hardware. Fill in results on a real B1/B21, iPhone/iPad and Android phone.

| # | Check | If it fails | Result |
|---|---|---|---|
| 1 | B1 on Android: connect, print, correct size and direction | try the other print methods; check `rotateCw` | Needs hardware (simulated print/direction passes) |
| 2 | Is the picture centred on 50 mm and on narrower labels? | use alignment setting; add fixed offset per label size | Needs hardware (alignment shift verified in unit/browser logic) |
| 3 | Darkness of the 12 patterns and of photos | change default density; photo brightness is `gamma` in `autoLevels` | Needs hardware |
| 4 | iPhone/iPad with beacio: does filtering by name find the printer? | filter by service only, or `acceptAllDevices` | Needs iPhone + beacio |
| 5 | iPhone: do fast writes and replies work? | raise packet interval: `client.setPacketInterval(20)` | Needs iPhone |
| 6 | Does the B1 report the label size? | keep asking the parent | Needs hardware (RFID/paper code path covered) |
| 7 | Lid open, no paper and low battery give expected problems | extend `PROBLEMS` table | Automated simulator pass for all 7 problem scenes; hardware confirmation open |
| 8 | Printer switches itself off: is silent reconnect good enough? | longer auto-off via `client.setAutoShutdownTime()` | Automated silent-reconnect test passes; hardware confirmation open |
| 9 | Fill speed on a mid-range phone | half resolution (7.2) | Desktop/worker tests pass; needs mid-range phone measurement |
| 10 | Two or three children of different ages, watched without helping | change the design, not the child | Needs real children |
| 11 | Words: the keyboard opens on the first tap on iPhone and iPad (Safari and the home-screen app) | focus must happen inside the tap (`TextEditor` stays mounted; `startText`/`openText` focus first) | Needs iPhone/iPad |
| 12 | Words: the editor stays above the keyboard on Android and iPhone, and choosing a font or colour does not drop the keyboard | `visualViewport` handling in `TextEditor.tsx` | Chromium short-screen check passes; needs devices |
| 13 | Words: printed text at 3.5 and 5 mm is readable on B1 and B21, in all five fonts | raise the smallest size, or swap Pixel (Tiny5) for Handjet | Needs hardware |
| 14 | Words on a photo: readable on the sticker | widen the white edge (`EDGE_MM`) | Unit test passes (paper ring around letters); needs hardware |

Hardware checks require a real printer and devices and could not be run in this environment.

Automated pre-checks already passing (`tests/browser/device-check.mjs`): first-load JS 143.9 kB gzipped (< 250 kB), Android fullscreen call with `navigationUI: hide`, wake lock acquire / re-acquire after visibilitychange / release, live page canvas zeroed when leaving Draw and restored on return, and 56 px touch targets (except allowed 49 px sideways crayons).
