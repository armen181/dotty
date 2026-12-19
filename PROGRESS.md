# Build progress

Tracks completion of the phases in `SPEC.md` section 19.

| Phase | Status | Commit | Notes |
|---|---|---|---|
| 1 Base | Implemented | e6d367f | Vite project, pinned versions, reference code + 18 tests, public assets, tokens, Btn, screen switching. Tests 18/18 pass; build passes; checked at 4 viewports. |
| 2 Drawing | Implemented | 5e986d0 | Draw screen, crayons, tools, brush tray, undo, big paper; layout matches 6.3 at all 6 sizes; touch drawing/fill/undo Playwright pass; vision pass. |
| 3 Home and sketches | Implemented | 5e986d0 | Home cards/gear hold, Sketches categories/grids/seasonal order, 3-tap colouring, stamps/letters/numbers; vision pass. |
| 4 Preview | Implemented | 5e986d0 | Label pipeline, margin, round/custom/six label sizes, magic wipe, copies, pencil; 9 preview unit tests; vision pass. |
| 5 Printing | Implemented | 5e986d0 | Printer service + ?sim=1, connect sheet, label question/roll memory, printing animation, all problem scenes, limits, iPhone page; dots equal preview; vision issues fixed. |
| 6 Camera | Implemented | 5e986d0 | Fake camera capture/countdown/mirror, three looks, file fallback + dark warning, photo/colour-in into Draw; vision layout issues fixed. |
| 7 Saving | Implemented | 5e986d0 | idb-keyval pictures, autosave/leave/visibility, gallery cards/tilt/throw confirm, full state, PWA offline precache, _headers; vision confirm issue fixed. |
| 8 Parents and languages | Implemented | 5e986d0 | Hold-gate + multiplication, all parent settings persisted in versioned JSON, test print, save all/delete all, four languages, i18n phrase labels, parents texts; vision pass, disabled-button contrast and gate clear key fixed. |
| 9 Joy | Implemented | f764055 | All A1-A25 animations, Web Audio S1-S14 effects, voice fallback with build-time recording manifest, Dotty moods, reduced-motion support and particles; joy Playwright suite passes. Screen wipe and wipe sparkle fixes in 95d7e5c. |
| 10 Real devices | Automated pre-checks pass; hardware remaining | | Section 17/18 pre-checks added (`device-check`): bundle budget, fullscreen, wake lock, canvas cleanup, touch targets. Hardware checklist in docs/real-device-checklist.md still requires real B1/B21, iPhone/iPad and Android devices. |
| 11 Audit fixes | Implemented | 6342b3b | 12 bugs, each with a check in `tests/browser/regressions.mjs` or a unit test. |
| 12 Sticker world | Implemented | b8a4c95 | Redesign from SPEC 5.0: living home screen with the child's own cut-out stickers, daily present, crayons with faces, Dotty next to the paper, spreading paint, sticker collection, washing line. Checks in `tests/browser/world.mjs` and `tests/world.test.ts`. Run everything with `npm run build && npm test && npm run test:browser`. |
| 13 Local network | Implemented | cb69756 | `npm run lan` serves the build over https to phones on the same Wi-Fi (SPEC section 17). Check in `tests/browser/lan.mjs`. |
| 14 GitHub Pages | Live | 423dcd6 | Relative addresses, content rules in the page, tab icon, publishing workflow. Live at https://armen181.github.io/dotty/ and checked there, online and offline. Check in `tests/browser/pages.mjs`. |
| 15 Parent feedback | Implemented | bfcc20e | Printing from Chrome on Linux through the serial port of the paired printer; always visible line thickness button. Checks in `tests/printer.test.ts` and `tests/browser/regressions.mjs`. |
| 16 Text boxes | Implemented | 1aaa6ee..888805c | Words tool in place of the thickness button (thickness stays in the brush tray): typed words that can be moved, resized, restyled (5 fonts, 5 sizes, bold, italic, 12 crayons) and deleted, stay editable after saving, and print exactly as shown with a white edge that keeps them readable on photos. Design in docs/superpowers/specs/2026-12-18-text-boxes-design.md. Checks in `tests/engine.test.ts`, `tests/textLayout.test.ts`, `tests/pipeline.test.ts`, `tests/preview.test.ts`, `tests/browser/fonts.mjs`, `tests/browser/text-picture.mjs` and `tests/browser/text.mjs`. |
| 17 Photos and quieter full screen | Implemented | 1359b8c..(this commit) | Photos button on the camera screen: pick a picture from the device, fit it (move, zoom, whole picture), then looks, drawing, words and printing; on by default. Full screen asked once per visit, never in the installed app, parents switch to turn it off. Checks in `tests/framing.test.ts`, `tests/browser/photos.mjs`, `tests/browser/regressions.mjs`. |
