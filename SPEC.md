# Dotty: a drawing app for children that prints stickers

Build specification and handover document. Version 1, 17 December 2026.

Children aged 4 to 8 draw, colour in a ready-made sketch, or take a photo on a phone or tablet. The app shows exactly how it will look as a label, then prints it over Bluetooth on a NIIMBOT B1 or B21 label printer.

"Dotty" is a working name for the app and its mascot, a small friendly label printer. Keep the name in one constant, `APP_NAME`.

---

## 0. How to use this document (read this first)

You are the developer. Work through the phases in section 19, in order. For each phase, read only the sections it lists.

**Tested code is already written. Copy it first instead of writing your own.** It covers the parts that are easy to get wrong. You may change it later where a phase needs it, as long as its tests stay green and you add a test for the change.

| Path | What it is | How it was checked |
|---|---|---|
| `reference/src/inks.ts` | 12 crayons and their print patterns | unit tests |
| `reference/src/printPipeline.ts` | drawing to black/white label dots | unit tests, viewed at print size |
| `reference/src/floodFill.ts` | tap-to-fill that does not leak through gaps | unit tests, measured on all sketches |
| `reference/src/fillWorker.ts`, `fillClient.ts` | runs the fill in a Web Worker | used in the browser check |
| `reference/src/photoLooks.ts` | three photo styles | unit test, viewed on a real photo |
| `reference/src/paintEngine.ts` | brushes, fill, stamps, eraser, undo | real touch events in headless Chrome |
| `reference/src/printerService.ts` | connect, print, progress, errors, reconnect | tests against a simulated B1 |
| `reference/src/simulatedPrinter.ts` | fake B1, so you can build without a printer | used by those tests |
| `reference/src/phrases.ts` | every child-facing phrase in 4 languages | type-checked; needs a native-speaker read |
| `reference/layout.css` | screen layout for phone and tablet | measured at 6 screen sizes |
| `reference/test/*.test.ts` | 18 tests, all passing | Vitest 5.1.2, TypeScript 7.0.2 strict |
| `assets/sketches/*.svg`, `assets/sketches.json` | 139 line drawings with categories | viewed |
| `assets/icons/*.svg` | colour icons for buttons | viewed |
| `assets/dotty.svg` | mascot, with element ids for animation | viewed |
| `docs/mockups/*.png` | screenshots of the first layout | old look, see 5.0 |

**Not tested: a real printer, a real iPhone, and the beacio extension.** See section 20.

Rules for the developer:

1. Keep the app free of network calls after loading. No analytics, no accounts, no third-party scripts, no remote fonts.
2. Never show a child a text-only message. Every message has a picture, a movement and, where a recording or device voice exists, a spoken line.
3. The preview and the print must use the same `Bitmap1`. The only change allowed after the preview is turning it and the parents' alignment shift (section 10).
4. Do not add features that are not in this document. List ideas at the end of your report.

---

## 1. Product decisions

| Topic | Decision |
|---|---|
| Audience | Children 4 to 8. Adults only set up the printer and the options. |
| Devices | Phones first, tablets second. Touch first, stylus supported. Desktop works but is not designed for. |
| Printer | NIIMBOT B1 and B21 family (about 48 mm print width). Default label 50 x 30 mm. |
| Android | Full support in Chrome and Samsung Internet. Firefox can draw but not print. |
| iPhone, iPad | Drawing works everywhere. Printing needs the free "beacio" Safari extension, installed once by a parent. |
| Languages | Armenian, English, Russian, German. |
| Colour | The screen is colourful. The label is black on white, so each crayon prints as its own pattern. |
| Privacy | Everything stays on the device. |

**Approaches considered for Apple devices**

| Approach | Good | Bad | Result |
|---|---|---|---|
| Website plus beacio extension | one codebase, free | parent setup; must stay in a Safari tab | **chosen** |
| Android only | simplest | iPhones cannot print | rejected |
| Native wrapper with Capacitor | most reliable on iOS | Mac, Xcode, developer account, app review | possible later; the printer code accepts another client (section 11.6) |

**Not in version 1:** accounts, sharing between devices, cloud saving, social features, multi-page printing, purchases, D11/D110 strip labels.

**The app has failed if:** a 4-year-old cannot make a first mark within 10 seconds of opening it, a child loses a drawing, or the label looks different from the preview.

---

## 2. Facts that shape the design

Checked in December 2026.

### 2.1 Printer library

- `@mmote/niimbluelib` **0.50.0** (6 December 2026), MIT licence. Pin the exact version.
- 0.50.0 removed `instantiateClient`, `Utils.getAvailableTransports`, `NiimbotCapacitorBleClient` and `PrinterModelMeta.printheadPixels`. The NiimBlue website still uses 0.49.1, so **its connection code does not work with 0.50.0**. Use `reference/src/printerService.ts`.
- `isHeartbeatStarted()` returns the opposite of what its name says. Do not use it.
- While waiting for a print to finish, the library polls forever if the printer stays on page 0. The reference service adds its own time limit.
- The encoder burns every pixel that is not exactly `#FFFFFF`. Semi-grey edge pixels would print black. The reference code passes pure black and white.
- Rows are sent one by one, about 12 ms each. A full 50 x 30 mm label took 3.3 s in the simulator. Plan the sending animation for 2 to 5 s.

### 2.2 Printers

| Model | Dots per mm | Head width | Print method (chosen automatically) |
|---|---|---|---|
| B1 | 8 (203 dpi) | 384 | `B1` |
| B21 | 8 | 384 | `B21_V1` |
| B21 C2B | 8 | 384 | `B1` (some units: `B21_V1`) |
| B1 Pro, B21 Pro | 11.81 (300 dpi) | 576 | `D110M_V4` |

The printer reports battery, lid state, the roll's barcode and how many labels are left. A B21 Pro also reports the label size in the library's recorded data. The recorded B1 data contains no label size, so **expect to ask the parent for it**, then remember it for that roll's barcode.

### 2.3 Browsers

| Feature | Android Chrome | iPhone Safari | iPad Safari |
|---|---|---|---|
| Web Bluetooth | yes | only with beacio, iOS 18+ | only with beacio, iPadOS 18+ |
| Web Serial | not needed | no | no |

**Computers.** Chrome on Windows, macOS and ChromeOS has Web Bluetooth. **Chrome on Linux does not** (only behind a flag), but it has Web Serial: a printer paired in the computer's own Bluetooth settings, or on a USB cable, is a serial port there. niim.blue uses the same way. So the app uses `serialLink()` wherever Web Bluetooth is missing and Web Serial exists.
| Full screen for web pages | yes | **no** | yes, but with a permanent overlay button, and swiping down exits it. Do not use. |
| Reconnect after page reload without the chooser | behind a flag | not confirmed | not confirmed |
| Vibration | yes | no | no |
| Keep screen awake | yes | 16.4+ | 16.4+ |
| Lock orientation | in full screen | no | no |
| `getCoalescedEvents` | yes | 18.2+ | 18.2+ |
| Canvas `filter` | yes | behind a flag. Do not use. | behind a flag |

beacio facts, from its own site: free, no account, works only in **Safari tabs over HTTPS**, not in apps added to the home screen and not in in-app browsers. `navigator.bluetooth` appears without any code change.

**So on iPhone and iPad: never suggest "Add to Home Screen".** It would break printing.

Safari also deletes a site's stored data after about 7 days of browser use without a visit. Section 16 covers this.

### 2.4 Children

- Nielsen Norman Group recommends touch targets of about 2 x 2 cm for young children. Five tools cannot fit a phone at that size. Compromise: main choices are huge, tools are at least 56 px (about 9 mm), and never more than 6 tools are visible. Phones narrower than 380 px get 53 px tools, because six do not fit otherwise.
- Tap, swipe and drag are easy. Pinch, double-tap, long-press and two-finger gestures are not. **Do not use them for children.** (Holding the gear is for adults on purpose.)
- Do not require exact dropping of dragged things.
- Most children under 6 cannot read. Use icons, voice and movement.
- Errors must be kind and must show what to do.

Sources: [niimbluelib](https://github.com/MultiMote/niimbluelib), [NiimBlue](https://github.com/MultiMote/niimblue), [printer models](https://printers.niim.blue/hardware/models/), [beacio setup](https://beacio.com/setup), [beacio docs](https://beacio.com/docs.html), [MDN compatibility data](https://github.com/mdn/browser-compat-data), [NN/g on children](https://www.nngroup.com/articles/children-ux-physical-development/), [Google: building for kids](https://developers.google.com/building-for-kids/designing-engaging-apps).

---

## 3. Technology and structure

| Package | Version | Why |
|---|---|---|
| react, react-dom | 19.3.1 | UI |
| zustand | 5.1.0 | small app state |
| vite, @vitejs/plugin-react | 8.4.4, 6.3.1 | build |
| typescript | 7.0.2 | strict |
| @mmote/niimbluelib | 0.50.0 | printer |
| perfect-freehand | 1.2.3 | smooth strokes |
| idb-keyval | 6.3.0 | saving pictures |
| vite-plugin-pwa | 2.0.0 | offline, Android install |
| @fontsource-variable/nunito | 5.3.1 | Latin and Cyrillic |
| @fontsource-variable/noto-sans-armenian | 5.3.1 | Armenian (Nunito has none) |
| @fontsource-variable/noto-serif, @fontsource-variable/noto-serif-armenian, @fontsource-variable/tiny5, @fontsource/pangolin, @fontsource/rubik-bubbles | 5.3.1, 5.3.1, 5.3.2, 5.3.1, 5.3.1 | text box fonts (7.5) |
| @types/w3c-web-serial | 1.0.9 | types for printing over a serial port |
| vitest, playwright-core, @types/web-bluetooth, @types/node | 5.1.2, 1.66.0, 0.0.22, 26.6.12 | tests and types |
| @types/react, @types/react-dom | 19.x | types |

No UI kit, no router library, no animation library. CSS and the Web Animations API are enough.

```
public/            sketches/ icons/ voice/<lang>/ dotty.svg
src/
  core/            copied from reference/src (no React in here)
  app/             App.tsx  store.ts  nav.ts  device.ts
  screens/         Home Sketches Draw Camera Looks Preview Printing Gallery Parents
  ui/              Btn Crayon Card Sheet Dotty Tray Gate Confetti
  audio/           sounds.ts  voice.ts
  storage/         pictures.ts  settings.ts
  styles/          tokens.css  layout.css  motion.css
tests/
```

The reference files import each other with `.ts` endings. Keep `allowImportingTsExtensions` on, as in `reference/tsconfig.json`, and add `"jsx": "react-jsx"`.

**Screens are a state machine, not URLs:** `home | sketches | draw | camera | looks | preview | printing | gallery | parents`. Push one `history` entry when leaving home, so the Android back button returns to home instead of closing the app.

**URL switches for development:** `?sim=1` uses the simulated printer, `?lang=hy` forces a language.

---

## 4. Page and label geometry

All drawing happens in label millimetres at **24 pixels per mm** (`DOC_PX_PER_MM`), whatever the screen or printer. That is 3 times the B1 resolution.

### 4.1 Orientation: the page follows the device

A 50 x 30 mm label is wide. On an upright phone, a wide page would be tiny. So:

- Device upright when a new picture starts: the page is **tall** (30 x 48 mm).
- Device sideways: the page is **wide** (48 x 30 mm).
- The orientation is fixed once the picture exists. If the device turns later, the page is scaled to fit and nothing is lost.
- Before printing, a tall page is turned 90 degrees with `rotateCw()`.

General rule: if the page width equals the print width, do not rotate. Otherwise rotate.

### 4.2 Sizes

The print head covers 48 mm, so a 50 mm label has 1 mm that cannot be printed on each side. The preview shows the whole label, with this margin in white. In `layout.css` the variables `--pw` and `--ph` set the printable share: 96 % on the 50 mm side.

| Label (mm) | Page upright (px) | Page sideways (px) | Dots at 203 dpi | Dots at 300 dpi |
|---|---|---|---|---|
| **50 x 30 (default)** | 720 x 1152 | 1152 x 720 | 384 x 240 | 560 x 354 |
| 40 x 30 | 720 x 960 | 960 x 720 | 320 x 240 | 472 x 354 |
| 50 x 50 | 1152 x 1200 | 1152 x 1200 | 384 x 400 | 560 x 590 |
| 40 x 60 | 960 x 1440 | 1440 x 960 | 320 x 480 | 472 x 708 |
| 50 x 80 | 1152 x 1920 | 1920 x 1152 | 384 x 640 | 560 x 944 |
| 50 round | 1152 x 1200, masked to a circle | same | 384 x 400 | 560 x 590 |

Dots across = `floor(min(width, 48) * dpmm / 8) * 8`, and never more than `headDots`. Dots along = `floor(height * dpmm)`. Parents can also enter a custom size (width 20 to 50, height 10 to 120).

### 4.3 Which label size is used

There is always one **current label**. It is chosen in this order:

1. The size reported by the printer (`paperMm`).
2. The size remembered for this roll's barcode.
3. The size chosen last.
4. 50 x 30 mm.

- **Asking.** If a printer connects and neither 1 nor 2 is known, the connect sheet shows one more step: Dotty says `whichSticker` above six large label shapes in true proportion, each with its size in small print. One tap saves it for this roll, or as the general choice if the roll has no readable barcode. A child can do this, and a parent can correct it later.
- **New pictures** use the current label.
- **Old pictures on another label** are never cut or changed. For printing they are scaled to fit inside the current label and centred, with white around them. Use whichever orientation (turned or not) gives the bigger picture. Call `renderLabel` with the scaled size in dots, then `placeOn`. The preview shows exactly this.
- **Printer connected from the preview screen.** Calculate the preview again with the real resolution and label size. If size and resolution are unchanged, print at once. If anything changed, show the new preview, say `preview`, and wait for another tap on Print.

### 4.4 Layers, bottom to top

| Layer | Contents | Eraser |
|---|---|---|
| paper | white | no |
| photo | photo as dots, only when the photo or comic look was chosen | no |
| `paint` | strokes and fills | **yes** |
| `live` | the stroke being drawn | - |
| `lines` | sketch outlines, stamps, "colour me in" photo lines | no |
| `text` | typed words with a thin white edge, drawn from the picture's text boxes (7.5) | no |

Outlines sit on top, so a child can scribble over a lion and the lion stays visible, even during the stroke. Eraser and fill never damage outlines. Undo does cover stamps. Words sit above everything; brush, fill and eraser never change them.

---

## 5. Look and feel

Style: **a bright toy box made of stickers.** Chunky white-edged buttons with a solid lower edge that press down like toys. Flat saturated colours, soft white dots in the background (a nod to printing), dark plum outlines. No gradients, no glass effects, no thin lines, no grey text.

### 5.0 Sticker world (redesign of 17 December 2026)

The product owner found the first version too plain. **Where this section and older text differ, this section wins.** The mockups in `docs/mockups/` show the old look, `docs/look/` the current one. All of it is in `src/styles/world.css`, loaded last.

Idea: the app is a small living world made of stickers, and the child's own drawings live in it. That, not points or streaks, is the reason to come back.

| Where | What | Code |
|---|---|---|
| Home, sky | sun, clouds and rainbow by day, orange sky 6-8 and 18-20 h, moon and stars at night. Snow, petals or leaves by season. | `HomeWorld.tsx`, `world.ts` |
| Home, hills | big Dotty with arms, waves, eyes follow the finger. Every poke is another trick (jump, giggle, spin, paper heart) with hearts. | `Home.tsx`, `Dotty.tsx`, `gaze.ts` |
| Home, residents | the 5 newest drawings, **cut out of the page like real stickers**. Animal friends fill free places. A tap makes them hop, each with its own note. | `stickers.ts`, `cutout.ts` |
| Home, present | one surprise sketch per calendar day. Nothing is lost by staying away. | `world.ts` |
| Home, cards | 397 px from the top at 412 x 915 (positions in `home-sketches.mjs`). Each picture shows what happens behind the card: a crayon draws, colour runs over the lion, the camera prints a photo. | `HomeArt.tsx` |
| Home, printer button | printer with a green lamp when connected, with "Zzz" when not | `Home.tsx` |
| Sketches | coloured category buttons with a progress bar. A sketch the child has coloured shows the child's own version with a star. | `Sketches.tsx` |
| Draw | crayons with faces (the chosen one is awake), coloured tools in a violet toy box, Dotty looks over the paper and cheers. Paint spreads from the finger, stamps drop onto the page. | `Crayon.tsx`, `Companion.tsx`, `drawEffects.ts` |
| Camera | theatre curtain opens | `world.css` |
| Printing | Dotty eats the colours; when done it holds up the label the way the child drew it, friends hop, two paper cannons | `Printing.tsx` |
| Gallery | pictures hang on a washing line and swing | `Gallery.tsx` |
| Titles | chunky white letters with an ink outline, one by one a little crooked | `Word.tsx` |

Rules that keep it fast and kind:

- **While a finger draws, all decoration pauses** (`data-busy` on the Draw screen). The line comes first.
- Loops move only by `transform` and `opacity`, each part as its own element. Moving parts inside one SVG or `stroke-dashoffset` loops kept a 6 times slowed processor 99 % busy; now it is about 30 %.
- At most 140 particles, and only the touched part of their canvas is cleared.
- With `prefers-reduced-motion` nothing loops (`world.mjs` checks this).
- No streaks, no countdowns, no pressure to return.

### 5.1 Each place has its own colour

Children who cannot read still know where they are.

| Screen | Background `--world` |
|---|---|
| Home | `#4FC3F7` sky |
| Sketches | `#22C98B` mint |
| Draw | `#FFC93C` sun |
| Camera, looks | `#FF8A7A` coral |
| Preview, printing | `#9C8CFF` lavender |
| Gallery | `#FF9FCB` pink |
| Parents | `#FFF6E5` cream, calm |

Background dots: `radial-gradient(rgba(255,255,255,.28) 3px, transparent 3.5px)`, 28 x 28 px.

### 5.2 Tokens

| Token | Value |
|---|---|
| ink (text, outlines) | `#2B2440` |
| button face / lower edge | `#FFFFFF` / `#C9C2DD` |
| go (print, confirm) face / edge | `#2FD07A` / `#1B9A57` |
| stop (throw away) face / edge | `#FF6B5E` / `#C23F34` |
| selected button | face `#FFF3B0`, border ink, raised 4 px |
| radius: button / card / page / dialog | 22 / 34 / 18 / 34 px |
| button border | 4 px white |
| button lower edge | `box-shadow: 0 6px 0 <edge>` |
| page shadow | `0 0 0 6px #fff, 0 10px 0 6px rgba(43,36,64,.16)` |
| font | `"Nunito Variable", "Noto Sans Armenian Variable", system-ui` |
| weights | 800 normal, 900 titles |
| sizes | card title `clamp(22px, 6vmin, 40px)`, print button 30 px, small labels 16 px. Never below 16 px. |

White text on the coloured cards needs `text-shadow: 0 2px 0 rgba(43,36,64,.35)`.

### 5.3 Crayons

| Id | Name | Screen colour | Printed pattern |
|---|---|---|---|
| 1 | black | `#2B2440` | solid |
| 2 | red | `#FF3B4E` | diagonal stripes |
| 3 | orange | `#FF8A1F` | big dots |
| 4 | yellow | `#FFD21F` | tiny far-apart dots |
| 5 | green | `#2FBF4A` | grass dashes |
| 6 | teal | `#17C3B2` | waves |
| 7 | blue | `#2E7BFF` | stripes |
| 8 | purple | `#9B4DFF` | net |
| 9 | pink | `#FF6FB5` | hearts |
| 10 | brown | `#9A5B2E` | bricks |
| 11 | peach | `#FFC59E` | fine dots |
| 12 | grey | `#9AA3B2` | checks |

Every coloured shape also gets a black rim of 2 dots. Thin strokes therefore print as solid black lines, and large areas print as patterns. Tell children this as a secret: say `secret` the first time they see the preview.

### 5.4 Icons

From `assets/icons/`, used as `<img alt="">` inside labelled buttons.

| Use | File | Use | File |
|---|---|---|---|
| draw card | `1F58D` | brush | `1F58C` |
| colour-in card | `1F981` | fill | `1FAA3` |
| camera | `1F4F7` | stamps | `2B50` |
| gallery | `1F5BC` | eraser | `1F9FD` |
| print, printer | `1F5A8` | undo, back | `21A9` |
| parents | `2699` | home | `1F3E0` |
| edit again | `270F` | yes / no | `2705` / `274C` |
| throw away | `1F5D1` | flip camera | `1F504` |
| sound | `1F50A` | lock | `1F512` |
| surprise sketch | `1F3B2` | rainbow brush | `1F308` |
| marker brush | `1F58A` | star brush | `1FA84` |
| battery | `1F50B` | asleep | `1F4A4` |
| too hot | `1F321` | lid open | `1F6AA` |
| no paper | `1F9FB` | party | `1F389` |

**Big paper** needs its own icon: two arrows pointing to opposite corners, ink colour, 6 px round strokes. The mockups show `2194` as a stand-in. The button that leaves big paper uses the same arrows pointing inwards.

### 5.5 Dotty, the mascot

`assets/dotty.svg`, inlined so its parts can move: `#bulb`, `#eyes`, `#eyes-asleep`, `#smile`, `#paper`, `#body`.

| Mood | How |
|---|---|
| happy | default |
| asleep (not connected) | hide `#eyes`, show `#eyes-asleep`, bulb grey `#B9B4C7` |
| working | `#bulb` blinks, `#body` shakes |
| proud | jumps, `#paper` slides out |
| needs help | leans, plus one problem icon in a bubble |

---

## 6. Screens

Copy `reference/layout.css`. Its grids were measured, not guessed. Positions below are x, y, width, height in CSS pixels.

Common to all screens: 8 px top and bottom padding plus safe areas, 12 px at the sides (20 px on tablets), `height: var(--app-h)`, nothing scrolls except where stated. `--app-h` is the window height, except that a small shrink (up to 120 px, same width) is ignored for 4 s: that is Android showing its bars after Back or Home, and following it would make the whole page jump (`steadyHeight.ts`, 19 December 2026).

**Going back** (19 December 2026): the top-left button always goes back one step (on the camera it sits bottom left, in the row with the shutter). Back buttons show a plain left arrow; the hooked arrow ↩ means only Undo on the drawing screen. Android's Back does exactly what the top-left button does, but first closes the newest open pop-up (tray, text editor, big paper, printer sheet, delete question, throw-away mode, grown-up gate). While the printer works, Back does nothing. On the website, Back on the home screen still leaves the site; the planned Android app turns the side Back swipe off, so these buttons are the way back there.

### 6.1 Home

```
 upright                         sideways
+---------------------------+   +--------------------------------------+
| [gear]          [pics][Dt]|   | [gear]                    [pics][Dt] |
| +-----------------------+ |   | +----------+ +----------+ +--------+ |
| |   crayon    Draw      | |   | |  crayon  | |   lion   | | camera | |
| +-----------------------+ |   | |   Draw   | | Colour in| | Camera | |
| +-----------------------+ |   | +----------+ +----------+ +--------+ |
| |   lion      Colour in | |   +--------------------------------------+
| +-----------------------+ |
| +-----------------------+ |
| |   camera    Camera    | |
| +-----------------------+ |
+---------------------------+
```

| Element | Position at 412 x 915 | Behaviour |
|---|---|---|
| Gear | top left, 56 x 56 | **hold 2 s** to open the parent gate. A short tap only wiggles it and plays a soft click. |
| My pictures | top right, second from the edge | opens the gallery |
| Dotty button | top right corner | face of Dotty: awake = connected, asleep = not. Opens the connect sheet (11.2). |
| Draw card | 12, 78, 388 x 261 | `#FFB300`, edge `#C98700`. New blank page. |
| Colour in card | below, 16 px gap | `#22C98B`, edge `#148A5E`. Opens sketches. |
| Camera card | below | `#FF6B5E`, edge `#C23F34`. Hidden if parents turned the camera off; the other two grow. |

At 390 x 664 the cards are 366 x 177. At 1180 x 746 they are 369 x 618, side by side.

The first tap on this screen also unlocks sound, and on Android enters full screen (once per visit, see section 17). Dotty says `hello` once per visit, after that first tap.

### 6.2 Sketches

- Top: back button left, then a row of 10 category buttons, 72 px high, each with one sketch as its picture. The row scrolls sideways, with the last button half visible as a hint. Tapping speaks the category name.
- Below: grid of white square tiles that scrolls up and down. 2 columns on an upright phone, 4 on a sideways phone, 4 on an upright tablet, 6 on a sideways tablet. Gap 14 px. The sketch fills 80 % of the tile.
- First tile in every category: **surprise** (dice icon), picks a random sketch.
- Tapping a tile opens Draw with the sketch centred on the `lines` layer. Its size is the short page side minus 40 px. Crayon = orange, tool = **fill**, because tapping to colour is the quickest success for a 4-year-old.

### 6.3 Draw (the most important screen)

```
 upright phone                    sideways phone
+---------------------------+   +--------------------------------------------+
| [home][undo]     [ PRINT ]|   |[home][undo]+--------------------+[ PRINT  ]|
| +-----------------------+ |   |[brush][fill]|                   | o  o  o  |
| |                       | |   |[stamp][erase|      page         | o  o  o  |
| |                       | |   |[Aa][big]    |                   | o  o  o  |
| |         page          | |   |            +--------------------+ o  o  o  |
| |                       | |   +--------------------------------------------+
| |                       | |
| +-----------------------+ |     sideways tablet: tools in one column on the
|  o   o   o   o   o   o    |     left, crayons in two columns on the right,
|  o   o   o   o   o   o    |     home/undo and PRINT in a bar on top
|[br][fill][st][er][Aa][big] |
+---------------------------+
```

Measured positions:

| Screen | Page | Crayons | Tools | Print button |
|---|---|---|---|---|
| Android phone 412 x 915 | 12, 82, 388 x 621 | 2 rows of 6, from y 713, 56 high | from y 843, 60 x 60 | 294, 12, 106 x 56 |
| iPhone in Safari 390 x 664 | 59, 82, 271 x 434 | 1 sliding row, y 526 | y 592, 56 x 56 | 272, 12, 106 x 56 |
| Small phone 360 x 560 | 76, 82, 209 x 334 | 1 sliding row, y 426 | y 492, 53 x 53 | 242, 12, 106 x 56 |
| Sideways phone 844 x 340 | 141, 8, 518 x 324 | 3 columns, from x 668 | 2 columns, from x 12, 56 x 56 | 726, 8, 106 x 56; Dotty stands left of it |
| Sideways tablet 1180 x 746 | 120, 153, 864 x 540 | 2 columns, from x 1000 | 1 column, x 20, 84 x 84 | 1000, 8, 160 x 84 |
| Upright tablet 820 x 1106 | 162, 112, 496 x 794 | 1 row of 12, y 922 | y 1014, 84 x 84 | 640, 10, 160 x 84 |

On screens under 720 px high, the crayons become one sliding row. The sixth crayon is cut in half at the edge on purpose, to show there are more.

Elements:

| Element | Behaviour |
|---|---|
| Home | saves and goes home. No question asked. |
| Undo | one step back, up to 20. Faded to 40 % when there is nothing to undo. |
| PRINT (green) | goes to Preview. If the page is empty: shake the page, say `emptyPage`. |
| Brush | selects. A second tap opens the brush tray (7.1). |
| Fill | selects, speaks its name |
| Stamps | selects and opens the stamp tray (7.3) |
| Eraser | selects. Second tap: same three sizes. |
| Words | selects the text tool (7.5). The icon shows the first letter of the child's alphabet, upper and lower case ("Aa", "Աա", "Аа"). Line thickness is chosen with the second tap on the brush (brush tray) or the eraser, and in big paper. |
| Big paper | see below |
| Crayon | selects. If the eraser was active, switches back to the last brush. |

**Big paper (full-screen drawing).** Bars slide out and the page grows to fill the screen. Keep 12 px free at the left and right edge. On a 390 x 664 iPhone, the page grows from 271 x 434 to 366 x 586, about 1.8 times the area. Four buttons stay, floating over the corners at 90 % opacity: current crayon (64 px, bottom left, opens a 4 x 3 crayon sheet), line thickness (56 px, next to it), undo (64 px, bottom centre), leave big paper (64 px, bottom right). They fade to 25 % while a finger is drawing and ignore touches during a stroke.

Autosave: 1.5 s after the last change, when leaving the screen, and on `visibilitychange` to hidden.

### 6.4 Camera

- Live picture fills the page shape (same ratio as the label) in the centre, with rounded corners and a thick white frame. Everything outside is coral, so the child sees exactly what will be on the label.
- Bottom centre: shutter, 96 px, white ring with a coral centre. Bottom left: back, then Photos (🖼, opens the device's pictures; parents can switch it off). Bottom right: flip camera.
- On a sideways device these three sit in a column on the right.
- Shutter: says `smile`, big numbers 3-2-1 over the picture, white flash, then Looks.

Details in section 9.

### 6.5 Photo looks

- Large preview of the chosen look on top, shown as a label like in 6.6: 69, 109, 275 x 458 at 412 x 915.
- Below, three pictures of the child's own photo in the three styles. The chosen one has an ink border. Tapping speaks the name; no words are shown.
- Green tick button, 84 px high: continue to Draw, with the photo in place and the brush active.
- Back button: take the photo again.
- **A picture picked from the device** can be fitted here: drag the big preview to move it, − and + to zoom, from the whole picture (white around it) to 4 times the filled view. It starts filled and centred. The big preview shows the dots while moving; the three small looks follow when the finger lifts. Design: `docs/superpowers/specs/2026-12-19-photos-and-full-screen-design.md`.

### 6.6 Preview: "this is how your sticker will look"

```
+---------------------------+
| [pencil]                  |
|   +===================+   |   beige = backing paper of the label roll
|   |  +-------------+  |   |
|   |  |   exact     |  |   |
|   |  |   printed   |  |   |
|   |  |   dots      |  |   |
|   |  +-------------+  |   |
|   +===================+   |
|        [-]  1  [+]        |
| [      printer Print!    ]|
+---------------------------+
```

- The label is drawn on beige backing paper (`#E9DCC3`, 14 px wider on each side) so it looks like a real sticker. Round labels are shown round.
- The canvas holds exactly the printed dots (`Bitmap1`) with `image-rendering: pixelated`, and sits inside the label with the white margins from 4.2 and 10.
- **Magic wipe:** on entry the colourful drawing is shown for 600 ms, then a sparkling line moves across and turns it into the printed version. Tapping the label wipes back to the colours, and tapping again returns to the printed version. Dotty says `preview`.
- Copies: minus, number, plus. From 1 to the parents' limit (default 3). One small sticker per copy is also shown, because some children cannot read numbers yet.
- Pencil: back to drawing.
- Print button, up to 360 x 84 px (68 px high on low screens). With no printer connected it still works, and opens the connect sheet first.
- A tall picture is shown tall. Do not show the rotation.

Positions at 412 x 915: label 39, 122, 334 x 556; button at the bottom. On sideways devices the label is on the left (phone 844 x 340: 51, 27, 475 x 285) and the controls are in a column on the right.

### 6.7 Printing

Dotty fills the middle (60 % of the short side). No other buttons: cancelling half-way jams labels and confuses children.

1. **Sending** (progress 0 to 0.6): small coloured dots fly from a miniature of the drawing into Dotty. Voice: `sending`.
2. **Printing** (0.6 to 1): the label slides out of Dotty's slot, its visible length equal to the progress. It shows the real printed dots. Voice: `printing`.
3. **Done**: section 12, animation A16. Voice: `done`. Two buttons appear after 1.2 s: "again" (back to Preview) and home.

On failure, Dotty changes to "needs help" (11.4).

### 6.8 My pictures

- White cards with slight random tilt (-2 to 2 degrees), newest first. 2 columns on an upright phone, 3 sideways, 4 on tablets. The page scrolls.
- Tap: the card grows into Draw.
- A small trash button (56 px) at the top switches to "throw away" mode: the cards wobble and show a red cross. Tapping one asks `throwAway` with two large pictures: trash, and heart (keep). The heart is larger.
- From 60 pictures on, the gallery asks for room: leaving Draw opens it in throw-away mode and Dotty says `galleryFull`. A drawing is **never refused, dropped or deleted silently**, so there can be more than 60 for a while.
- A sketch the child only looked at is not saved.
- Empty: Dotty holding an empty frame and a big "Draw" card.

### 6.9 Parents

See section 15.

---

## 7. Drawing tools

Implemented in `paintEngine.ts`, including everything in 7.2 and 7.4. The trays, effects and letter images are yours to build.

```ts
const engine = new PaintEngine({ paint, lines, live });   // three canvases of the same page size
const detach = engine.attach(pageElement);                // the element that holds them: photo, paint, live, lines
engine.runFill = fillInWorker();                          // from fillClient.ts
engine.tool = "brush" | "fill" | "sticker" | "eraser" | "text";  // "text": the engine ignores the page (7.5)
engine.brush = "crayon" | "marker" | "rainbow" | "stars";
engine.ink = INKS[n]; engine.size = 0 | 1 | 2; engine.sticker = imageElement;
engine.maxFillShare = 1;                                  // 0.5 on photo and comic pages
engine.onChange = () => {};  engine.onEffect = (kind, x, y) => {};  engine.undo(); engine.canUndo;
engine.pushUndo(() => { /* put a text box back */ });     // non-pixel undo steps share the 20-step limit
```

Canvas width and height are page pixels; CSS scales them. Do not multiply by `devicePixelRatio`.

### 7.1 Brush tray

Slides up from the tool. Two rows: four brushes, three sizes shown as dots. One tap chooses and closes it. Tapping outside also closes it.

| Brush | Effect |
|---|---|
| Crayon (default) | smooth line, slightly thinner when fast |
| Marker | fat, even line |
| Rainbow | changes colour as it goes |
| Stars | row of little stars in the current colour |

Sizes on the label: 0.9, **1.8 (default)** and 3.6 mm. The marker is 1.5 times and the eraser 1.6 times as wide.

### 7.2 Fill

- Closes gaps in outlines up to about 3 mm wide. Without this, tapping the cat floods the page: with a plain fill, only 58 of the 139 sketches hold the paint.
- Creeps slightly under the outlines and fills small leftover corners, so no white slivers show.
- A tap exactly on a line counts for the nearest free point within 1 mm. If there is none, the engine reports `blocked` (animation A12).
- Filling a filled area changes its colour.
- **On photo and comic pages** set `maxFillShare = 0.5`. A child can then fill a hat they drew on the photo, but one tap on the background cannot hide the whole photo. Such a tap reports `blocked`.
- `onEffect("fill")` fires at once and the colour follows when the worker answers. On the development computer that took 97 ms for the cat and 158 ms for the background. If it takes over 300 ms on a mid-range phone, calculate at half resolution and scale the result up.

### 7.3 Stamps

Tray with tabs: the 10 sketch categories, then letters, then numbers.

- Choose a stamp, then tap the page. Each tap places one more. No dragging, turning or resizing.
- Sizes 9, 14 and 20 mm, using the same three dots.
- Letters use the alphabet of the current language (`ALPHABETS`), drawn in Nunito or Noto Sans Armenian at weight 900, as an outline that can be coloured in. This lets 6 to 8-year-olds make name labels.
- Letters are spoken only if a recording exists.

### 7.4 Hands

- One finger draws, fills or stamps. Extra fingers and a resting palm are ignored.
- The eraser removes paint only. Outlines, stamps and photo stay visible while erasing.
- After a stylus is used, fingers are ignored for drawing for 10 s.
- A stroke that leaves the page continues when it comes back.
- If the system interrupts a stroke, keep what was drawn.

### 7.5 Text

Added on 18 December 2026 at the product owner's request. Full design: `docs/superpowers/specs/2026-12-18-text-boxes-design.md`.

Words are kept as data (`picture.texts`), so they stay editable for ever, also after reopening a picture from My pictures. One layout function (`textLayout.ts`) draws them for the screen, the thumbnails, sharing and the print, so the sticker wraps exactly like the screen.

- **Write:** tap Words, then tap the page. A panel opens at the top with the keyboard: a typing field in the real style, five fonts, five sizes, bold, italic, the 12 crayons and ✓. Tapping ✓ or the dimmed page finishes. Empty words remove the box and go back to the last brush.
- **On the page** (Words tool on): every box has a faint dashed outline. Tap a box to choose it: a dashed frame, a delete button (top right) and a resize handle (bottom right), both 48 px, always whole and on screen. Drag the box to move it. The handle changes the width; the words re-wrap and the height follows. Tap the chosen box to change its words. Tap beside it: the frame goes and the brush comes back.
- **Crayons below the page** with Words on: recolour the chosen box, or set the colour of the next one. Words stay chosen.
- **Undo:** adding, one editing session, one move, one resize, a recolour and delete are one step each.
- **Fonts:**

  | Font | Latin, Cyrillic | Armenian |
  |---|---|---|
  | Round | Nunito | Noto Sans Armenian |
  | Classic | Noto Serif | Noto Serif Armenian |
  | Pixel | Tiny5 | Tiny5 |
  | Hand | Pangolin | falls back to Round |
  | Bubbles | Rubik Bubbles | falls back to Round |

  The samples show "Aa", "Аа" or "Աա". In Armenian, Hand and Bubbles show "Aa", because they have no Armenian letters. Bold and italic are made by the browser where a font has no such face. Pixel uses weights 400 and 600 (heavier fills its letters in).
- **Sizes:** 3.5, 5, 7, 10 and 14 mm. New box: 5 mm, 90 % of the page wide, centred on the tap; Round, the current crayon. The next new box starts with the style of the last one.
- **Rules:** at most 120 characters, line breaks allowed. Wrapping at spaces and after hyphens; a word wider than the box breaks between letters. Box width 10 mm to the page width; at least 8 mm of a box stays on the page.
- **White edge:** every letter has a 0.5 mm white edge. On the print it leaves paper under and around the letters, so words stay readable on photos and colours.
- Big paper shows the words but has no Words tool; choosing big paper with Words on switches to the last brush.
- The typing field shows a placeholder ("Type here") in the current language: the only visible words besides the home cards and the print button (section 14), because whoever types can read.
- Offline, the fonts keep their Latin, Latin-extended, Cyrillic and Armenian files (not Cyrillic-extended, Greek or Vietnamese).

---

## 8. Sketches

139 drawings from OpenMoji, listed in `assets/sketches.json` as `{ id, category, file }`. Black outlines, transparent background.

| Category | Count | Contents |
|---|---|---|
| animals | 29 | cat, dog, rabbit, bear, panda, fox, lion, tiger, cow, pig, mouse, monkey, frog, koala, unicorn, horse, hedgehog, elephant, giraffe, turtle, penguin, owl, two chicks, duck, bee, butterfly, snail, ladybird |
| sea | 11 | three fish, octopus, whale, dolphin, shark, crab, seal, mermaid, sailing boat |
| dino | 6 | long-neck, T-rex, two dragons, volcano, egg |
| vehicles | 14 | car, fire engine, police car, ambulance, bus, tractor, van, racing car, train, helicopter, plane, bicycle, scooter, UFO |
| space | 12 | rocket, two stars, moon, moon face, sun, planet, two aliens, robot, astronaut, satellite |
| food | 16 | two ice creams, cupcake, cake, doughnut, biscuit, lollipop, pizza, burger, strawberry, apple, banana, melon, cherries, pineapple, carrot |
| nature | 13 | sunflower, tulip, blossom, mushroom, cactus, two trees, rainbow, cloud, snowflake, snowman, clover, drop |
| fairy | 11 | castle, crown, princess, prince, fairy, wand, wizard, ghost, pumpkin, gem, heart |
| party | 17 | balloon, popper, gift, teddy, kite, yo-yo, trophy, music, guitar, drum, two balls, Christmas tree, Santa, puzzle, crayon, palette |
| myWorld | 10 | two houses, tent, umbrella, key, school, books, glasses, T-shirt, hat |

Category ids are also phrase keys in `phrases.ts`.

Load them as images and draw them onto the canvas at the needed size. All together they are about 60 kB compressed, so store them for offline use.

To add more: take any file from the `black/svg` folder of OpenMoji, look at it, and add a line to the JSON.

Seasonal touch: in December show `party` first, in October `fairy` first.

---

## 9. Camera and photos

1. Ask for the camera only when the child opens the camera screen.
   `getUserMedia({ video: { facingMode: { ideal: "user" }, width: { ideal: 1280 } }, audio: false })`
2. `<video playsinline muted autoplay>`, with `object-fit: cover` in the page shape. Mirror the front camera on screen **and** in the captured picture, so the photo matches what the child saw.
3. On capture: crop the centre to the page ratio and draw it once into a canvas of **page dots** (for example 240 x 384) with `imageSmoothingQuality = "high"`.
4. Run `photoToBits(imageData, look, dpmm)` for the three looks (about 30 ms each on the development computer).
5. Stop all camera tracks when leaving the screen.

| Look | Result | Goes to |
|---|---|---|
| `photo` | fine dots, like a newspaper photo | photo layer |
| `comic` | bold outlines and big dots | photo layer |
| `colourIn` | outlines only, for colouring | **lines layer**, scaled up without smoothing |

Keep the captured grey picture with the saved drawing. If the connected printer has a different resolution, the look is calculated again.

If the camera is refused or missing: Dotty closes the eyes and says `cameraClosed`, with a button that opens `<input type="file" accept="image/*" capture="user">`, and the Photos button.

**Pictures from the device** (Photos button, allowed by default, parents can switch it off): the file is scaled to at most 2048 px on its long side and fitted on the Looks screen (6.5); the fitted page-dot picture then goes the same way as a camera photo. A file the browser cannot read: Dotty says `oops`, nothing else happens. If parents switch the camera off but allow photos, the Camera card stays and opens only Photos and back.

If the photo is very dark (average below 60 of 255), show a sun icon and say `tooDark`. Do not block.

---

## 10. From drawing to label

```ts
// 1. Dots in the orientation the child sees. This is the preview.
let page = renderLabel({ paint, lines, text, clear, photoBits, width, height, dpmm });  // text, clear: drawTexts() "letters" and "clear"
page = placeOn(page, labelWidth, labelHeight);                    // only if the picture was made for another label (4.3)
page = trimEdges(page, Math.round(1 * dpmm), label.round);         // 1 mm safety margin, round labels
show(bitmapToRgba(page));

// 2. The same dots, turned and shifted for the printer.
const turned = page.width === dotsAcross ? page : rotateCw(page);
await printer.print(shift(turned, dx, dy), { copies, density, method, onProgress });
```

How it works, so you can debug it:

1. Every page pixel is matched to the nearest crayon. Transparent means paper.
2. Pixels are grouped into print dots by vote. A dot is inked from 40 % cover, so thin lines survive.
3. Words: under `clear` (letters and their white edge) everything becomes paper; the letters then take their crayon.
4. Each crayon area gets its pattern and a black rim.
5. The photo shows only where nothing was drawn and no word's edge lies.

Measured: 22 to 30 ms for one label on the development computer.

Why each extra step is there:

- **Safety margin:** labels can shift slightly in the printer, so nothing important may touch the edge.
- **Alignment shift:** corrects a printer that prints off-centre. It comes last, after turning, so "left" always means the same side of the printer. It is not shown in the preview, because the real label will then be centred like the preview.
- **Very dark pictures:** if `coverage()` is above 0.55, reduce the density by 1. Large black areas print slowly and get hot.

---

## 11. Printer

### 11.1 Service

```ts
const link = params.has("sim") ? simulatedLink() : bluetoothSupported() ? bluetoothLink() : serialSupported() ? serialLink() : undefined;
export const printer = new PrinterService(link);       // one instance for the whole app
useSyncExternalStore(printer.subscribe, printer.getState);
await printer.connect();                               // call directly in the tap handler, nothing awaited before it
await printer.connect(true);                           // same, but lists every Bluetooth device
await printer.restore();                               // after a reload, where the browser allows it; otherwise false
```

States: `unsupported`, `off`, `connecting`, `ready`, `printing`, `asleep` (known printer, connection lost).

A connection attempt is given up after 20 s. The service also handles density limits, the print method, label type, progress from 0 to 1, time limits, error translation and silent reconnecting.

### 11.2 Connect sheet

Rises from the bottom, 70 % of the screen. Dotty asleep on top, voice `connect`.

1. A big picture: a finger pressing the printer's power button.
2. One big green button with Dotty's face. Tapping it opens the browser's own device list, which cannot be styled. It only shows names starting with B1 or B21, plus devices that announce the NIIMBOT service.
3. During `connecting`: Dotty rubs the eyes. This usually takes a few seconds, because the printer is asked for its details.
4. `ready`: Dotty jumps and the bulb turns green. If the label size is unknown, the question from 4.3 follows. Then the sheet closes after 1 s.
5. Device list closed without a choice: nothing happens, no error.

This sheet is **not** behind the parent gate. Within one visit, reconnecting needs no list. After the page is reloaded, the browser asks again. On the first tap on home, call `printer.restore()`: it reconnects by itself in browsers that allow it and does nothing elsewhere.

Help link for parents, small: "The printer is not in the list". It explains: switch it on, close the NIIMBOT app on all phones (only one can be connected), allow Bluetooth for the browser, and move closer. It also offers "Show all Bluetooth devices", which calls `connect(true)`. Over a serial port (`printer.bySerial`), "allow Bluetooth" becomes "first pair the printer in this computer's Bluetooth settings, or connect it with a USB cable", and the show-all button is left out: the browser's port list has no filter anyway.

### 11.3 iPhone and iPad

If `status` is `unsupported` on an Apple device, the connect sheet shows a parent page instead:

1. Install **beacio** from the App Store (free, iOS 18 or newer).
2. iPhone: in Safari, open the page menu next to the address bar, then Manage Extensions, and switch beacio on. Tap beacio and choose Always Allow. iPad: Settings, Apps, Safari, Extensions, beacio, then Allow.
3. Come back to this page in Safari and reload.

Also show `savePicture` (share sheet with a PNG), so the visit is not wasted. In another browser on iPhone, say to open the page in Safari.

Detection: `/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)`.

### 11.4 When something goes wrong

`print()` throws `PrintFailure` with a `problem`. Dotty leans, shows the icon in a bubble, and says the line.

| `problem` | Icon | Voice | Button |
|---|---|---|---|
| `coverOpen` | open door | `coverOpen` | try again. Continues on its own when the lid closes. |
| `noPaper` | roll | `noPaper` | try again |
| `lowBattery` | battery | `lowBattery` | try again |
| `tooHot` | thermometer | `tooHot` | try again, after a 20 s animated wait |
| `disconnected` | Zzz | `asleep` | try again (reconnects silently) |
| `busy`, `unknown` | curly arrow | `oops` | try again |

The picture is always kept. "Home" is always available too. After two failures in a row, also show a small "For grown-ups" link with the technical text and the print-method choice.

### 11.5 Paper saving

- Print button is locked while printing and for 3 s afterwards.
- Parents' limits: copies per picture (1 to 5, default 3) and stickers per day (off, 5, 10, 20; default 20). At the limit, Dotty sleeps happily and says `dailyLimit`.
- If `labelsLeft` is known and is 5 or less, show a small roll icon with that number.

### 11.6 Other connections later

`PrinterLink` is the only place that knows about Web Bluetooth. A native iOS app would supply its own client; the library's documentation has a Capacitor example.

---

## 12. Animations

Names are used in CSS and code. Two shared curves: `--spring: cubic-bezier(.34,1.56,.64,1)` and `--soft: cubic-bezier(.22,1,.36,1)`. Animate only `transform`, `opacity` and `clip-path`. The one exception is the short lower edge in A1.

| Id | When | Where | Movement | Time | Sound |
|---|---|---|---|---|---|
| A1 | button pressed | the button | moves down 5 px, lower edge shrinks from 6 to 1 px | 60 ms down, 180 ms back with spring | S1 |
| A2 | home opens | three cards | rise 60 px from below and fade in, 90 ms apart | 450 ms spring | - |
| A3 | home, idle | card pictures | gentle tilt, -3 to 3 degrees, each with a different start | 3 s loop | - |
| A4 | home, nothing touched for 8 s | Draw card | grows to 1.04 and back, twice | 900 ms | - |
| A5 | change of screen | whole screen | a circle in the new screen's colour grows from the touched point (`clip-path: circle()`) | 420 ms soft | S2 |
| A6 | crayon chosen | crayon | jumps up 14 px and settles at 10 px | 260 ms spring | S3, pitch by crayon |
| A7 | tool chosen | tool button | rises 4 px and tilts 6 degrees and back | 260 ms spring | S1 |
| A8 | tray opens | brush or stamp tray | slides up 40 px from the tool, contents 30 ms apart | 280 ms spring | S2 |
| A9 | drawing | fingertip | 1 sparkle (8 px star) per 40 px of movement, falls 20 px and fades | 500 ms | S4, quiet |
| A10 | fill | touched point | 10 drops in the crayon's colour fly 40 to 90 px outwards; the fill appears at 80 ms | 450 ms | S5 |
| A11 | stamp placed | stamp | falls from scale 1.6 to 0.9 to 1, with a ring of 8 small lines | 300 ms | S6 |
| A12 | tap blocked | page | shakes 6 px left and right, 3 times | 240 ms | S7 |
| A13 | undo | page | tilts -1 degree and back, undo arrow turns once | 260 ms | S8 |
| A14 | preview opens | label | magic wipe left to right: 600 ms colour, then a 6 px white line with sparkles reveals the dots (`clip-path: inset()`) | 900 ms | S9 |
| A15 | sending | drawing to Dotty | 14 coloured dots per second fly in an arc into the slot. Dotty shakes 1.5 px, bulb blinks twice per second. | as long as sending | S10 |
| A15b | printing | label | slides out of the slot, length = progress, with a small jerk every 4 % like a real printer | as long as printing | S10 |
| A16 | done | whole screen | label tears off (4 degrees), flies to the centre, grows to 1.15. Dotty jumps 30 px twice. 60 paper pieces in crayon colours, 25 % hearts and stars. | 1.6 s, paper 2.5 s | S11 |
| A17 | Dotty asleep | Dotty | breathes (height 1 to 1.03), a "z" rises every 2 s | 3 s loop | - |
| A18 | Dotty awake, idle | eyes | blink (height to 0.1) every 3 to 6 s, at random | 140 ms | - |
| A19 | problem | Dotty | leans 8 degrees, bubble grows from scale 0 with spring, icon nods | 500 ms, then 2 s loop | S7 |
| A20 | big paper on/off | page and bars | bars slide out of the nearest edge, page grows smoothly | 360 ms soft | S2 |
| A21 | countdown | camera | number shrinks from scale 2 to 1 and fades, once per second | 800 ms each | S12 |
| A22 | photo taken | camera | white flash, 0.9 to 0 | 250 ms | S13 |
| A23 | look chosen | looks | chosen picture lifts 6 px, large picture cross-fades | 220 ms | S1 |
| A24 | gallery, throw-away mode | cards | wobble -1.5 to 1.5 degrees | 300 ms loop | - |
| A25 | picture thrown away | card | crumples (scale 0.3, turn 200 degrees) and falls into the trash | 450 ms | S14 |

Rules:

- Never block touch during A2, A3, A6, A7, A9, A10, A11 or A13. Children tap fast.
- At most 140 moving particles at once. Draw them on one shared canvas above the page with `pointer-events: none`.
- With `prefers-reduced-motion: reduce`: no loops, no particles, no shaking. A5, A14 and A16 become 200 ms fades.
- Vibrate on Android only: 10 ms for A11, and 20-40-20 ms for A16.

---

## 13. Sound and voice

### 13.1 Effects (Web Audio, no files)

One `AudioContext`, created on the first tap. Master volume 0.35. At most 4 sounds at once.

| Id | Recipe |
|---|---|
| S1 click | sine, 660 to 440 Hz, 60 ms |
| S2 whoosh | filtered noise, band-pass 400 to 1600 Hz, 250 ms, quiet |
| S3 crayon | triangle, 120 ms. Notes C D E G A over two octaves and then C and D, one per crayon, so the crayons play a tune. |
| S4 scribble | band-pass noise around 2500 Hz, volume follows finger speed, maximum 0.06 |
| S5 splash | sine 300 to 900 Hz, 90 ms, plus low-pass noise, 150 ms |
| S6 plop | sine 500 to 180 Hz, 110 ms |
| S7 oops | two triangle notes, 330 then 262 Hz, 110 ms each. Soft, never a buzzer. |
| S8 back | sine 440 to 660 to 440 Hz, 160 ms |
| S9 magic | 8 rising sine notes (C major pentatonic from 523 Hz), 70 ms apart, long fade |
| S10 working | soft square, 110 Hz, 40 ms, every 250 ms, through a 600 Hz low-pass |
| S11 hooray | C-E-G-C triangle arpeggio, 90 ms each, then a chord for 600 ms |
| S12 beep | sine 880 Hz, 90 ms |
| S13 shutter | two noise bursts of 20 ms, 60 ms apart |
| S14 crumple | noise, 300 ms, random volume |

### 13.2 Voice

`PHRASES` in `phrases.ts` has 78 phrases in all four languages: 40 that Dotty says or that name a place, and 38 short names for buttons, crayons and brushes. Keys are also the file names: `/voice/hy/print.mp3`.

Order of use:

1. Recorded file, if it exists.
2. `speechSynthesis`, only if the device has a voice for that language. **Do not read Armenian with another language's voice.**
3. Nothing. Picture and animation must be enough.

A list of existing recordings is created at build time, so missing files cause no failed requests.

**Version 1 may be released without recordings.** The app works with pictures and movement alone. But recordings make it much better, above all in Armenian, where many devices have no voice. The product owner supplies them; `phrases.ts` is the script. A warm adult voice, recorded on a phone in a quiet room, is good enough.

Rules: a new line stops the previous one. Tool names are spoken only the first 3 times each, then only on request. The voice and the effects have separate switches.

### 13.3 When each phrase is used

| Moment | Keys |
|---|---|
| first tap on home | `hello` |
| home cards, gallery | `draw`, `colourIn`, `camera`, `gallery` |
| tools | `brush`, `fill`, `stickers`, `eraser`, `bigPaper`, `undo` |
| preview and print | `preview`, `print`, `sending`, `printing`, `done`, `emptyPage`, `dailyLimit` |
| printer trouble | `connect`, `asleep`, `coverOpen`, `noPaper`, `lowBattery`, `tooHot`, `oops` |
| camera | `smile`, `cameraClosed`, `tooDark`, `lookPhoto`, `lookComic`, `lookColourIn` |
| gallery | `throwAway`, `yes`, `keep`, `galleryFull` |
| first preview ever | `secret`, after `preview` |
| new roll | `whichSticker` |
| categories | `animals`, `sea`, `dino`, `vehicles`, `space`, `food`, `nature`, `fairy`, `party`, `myWorld`, `letters`, `numbers`, `surprise` |
| button labels for screen readers | `goBack`, `goHome`, `again`, `more`, `fewer`, `takePhoto`, `flipCamera`, `savePicture`, `grownUps`, `small`, `medium`, `large`, the crayon keys and the brush keys |

---

## 14. Languages

- Start language: the device language if it is one of the four, otherwise English. Changed in the parents area.
- Set `lang` on `<html>`.
- Visible words for children: only the three home cards and the print button. Everything else is an icon with an `aria-label` from the same phrase.
- German and Armenian words are longer. Titles may wrap to two lines. Test all four at 360 px width.
- Armenian uses its own punctuation (`՛` `՞` `։`). Keep it exactly as written.
- Parents' texts: you write them in English and draft the other three. Keep all of them in one file, `parentTexts.ts`.
- **The product owner has native speakers check every language, including `phrases.ts`, before release.** This does not block development.

---

## 15. Parents area

**Gate:** hold the gear for 2 s (a ring fills around it), then solve a multiplication such as `7 x 8` on a number pad. Two tries, then back to home. The gate stays open for 5 minutes.

Calm cream page with normal text sizes, one scrolling column, at most 640 px wide.

| Section | Contents |
|---|---|
| Printer | name, battery, labels left; connect / disconnect; **test print** (border, ruler in mm, all 12 patterns, a smiley) |
| Label | size pictures from 4.2, or custom; remembered per roll barcode |
| Print | darkness 1 to 5 (default 3); alignment left/right and up/down, -3 to 3 mm in steps of 0.25 |
| Limits | copies per picture; stickers per day |
| Camera | allowed or not; choose from photos allowed or not (default: allowed since 19 December 2026; older saved settings are switched to allowed once) |
| Full screen | Android only: on or off (default on). With a note that the browser always shows how to leave full screen, and that the installed app opens in full screen without it. |
| Sound | effects; voice; language |
| Pictures | number saved; save all as files; delete all (asks again) |
| Trouble | print method: automatic (default), `B1`, `B21_V1`, `D110M_V4` |
| iPhone and iPad | the steps from 11.3 |
| About | privacy text, licences (section 21), version |

Privacy text: "Drawings and photos stay on this device. The app sends nothing to us or to anyone else. Pictures go only to your own printer."

On iPhone, the beacio extension is a separate product with its own privacy policy. Say so and link to it.

---

## 16. Saving, offline, privacy

**Pictures** (`idb-keyval`, its own database):

```ts
type Picture = {
  id: string; createdAt: number; updatedAt: number;
  label: { widthMm: number; heightMm: number; round: boolean };
  page: { widthMm: number; heightMm: number };      // orientation is fixed here
  paint: Blob; lines: Blob;                         // PNG
  photo?: { grey: Blob; look: "photo" | "comic" };
  thumb: Blob;                                      // 320 px, colour
  printed: number;
  texts?: TextBox[];                                // words, style, position and width (7.5); older pictures have none
};
```

**Settings**: one JSON object in `localStorage`, with a version number and safe defaults if it is unreadable.

Saving rules:

- Write the new picture first and only then update the list.
- If storage is full, say so to the parent and keep the picture in memory.
- Call `navigator.storage.persist()` after the first saved picture.
- **iPhone and iPad:** Safari may delete the pictures after about 7 days without a visit. Tell parents once, and offer "save all".

**Offline:** precache the app, fonts, sketches and icons. The PWA plugin leaves fonts and SVGs out by default, so set `workbox.globPatterns` to `["**/*.{js,css,html,woff2,svg,json}"]`. Cache voice files for the chosen language on first use. Apply updates only on the home screen, never during drawing or printing.

**Install:** Android manifest with `display: fullscreen`, `orientation: any`, `background_color: #4FC3F7`, icon = Dotty on sky blue. Offer it only in the parents area. Do not offer it on Apple devices.

**Response headers** (put them in a `_headers` file, see section 17):
`Content-Security-Policy: default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'`
`worker-src blob:` is required by the printer library's timer.
`Permissions-Policy: camera=(self), bluetooth=(self), microphone=(), geolocation=()`

Children's data laws (GDPR in Europe, COPPA in the USA) are easiest to meet by collecting nothing. Keep it that way.

---

## 17. Device details that cause trouble

| Problem | Solution |
|---|---|
| Page scrolls or bounces while drawing | `touch-action: none` on the page, `overscroll-behavior: none` and `position: fixed` on `html, body` |
| iPhone zooms on double tap | `touch-action: manipulation` on `body`; `preventDefault()` on `gesturestart` |
| Long press opens a menu or selects text | `-webkit-touch-callout: none; user-select: none`; stop `contextmenu` |
| Safari bars change the height | use `100dvh`, never `100vh` |
| Swipe from the screen edge goes back in Safari | cannot be turned off. Keep 12 px free at the sides, and autosave. |
| Full screen | Android only: `document.documentElement.requestFullscreen({ navigationUI: "hide" })` in a `click` handler, never in `pointerdown`: a finger going down is not a user gesture for browsers. Not for taps inside dialogs, because asking uses up the gesture that the Bluetooth list needs. **At most once per visit**: the browser shows how to leave full screen every time a page enters it, and a page cannot hide that notice. If the child, a device list or the photo picker leaves full screen, it stays so until the app is opened again. Never asked when the app already runs installed in full screen (`(display-mode: fullscreen)`) and really fills the screen, and never when parents switch it off. Some phones open the installed app with their bars still showing and hide them only after it was in the background; then the first tap turns the browser's full screen on and, 300 ms later, off again: the app's own full screen takes over, and Android's Back keeps working as Back (while the browser's full screen is on, Back only leaves it). Product owner's choice, 19 December 2026; still to be confirmed on more phones. |
| Screen goes dark | wake lock on every screen while Dotty is open (product owner, 19 December 2026: the phone must not lock while the app runs); ask again after `visibilitychange`. Android releases it while Dotty is in the background. |
| Firefox on Android returns no combined events | already handled in the engine |
| Privacy browsers change canvas pixels when reading | small changes are harmless, because colours are matched to the nearest crayon |
| Canvas memory on old iPads | at most 4 page canvases at once. Set width and height to 0 when leaving Draw. |
| App goes to the background while printing | let it finish; the library keeps its own timer |

**Testing on real devices.** Bluetooth and camera need HTTPS or localhost.
Android: `adb reverse tcp:5173 tcp:5173`, then open `http://localhost:5173` on the phone.
Any phone or tablet on the same Wi-Fi: `npm run lan`, then open the `https://` address it prints. It serves the production build with its own certificate (`scripts/lan.mjs`), so the phone warns once; after "proceed" the camera and Bluetooth are allowed. Not available this way: installing the app and using it offline, because browsers refuse a service worker with an unknown certificate.
iPhone: try `npm run lan` first. For beacio and for everything that needs a trusted certificate, use an HTTPS test deployment.

**Hosting:** GitHub Pages at `https://armen181.github.io/dotty/` (product owner's decision). `.github/workflows/pages.yml` builds, tests and publishes after every push to the default branch. Only branches listed in the repository settings under Environments, `github-pages` may publish: now `playful-world` and `main`. The app lives below `/dotty/`, so every address in the code is relative: `icons/…`, never `/icons/…`. GitHub Pages cannot set headers, so the build copies the content rules from `public/_headers` into the page; `Permissions-Policy` and `frame-ancestors` are not possible there. There is no server part.

---

## 18. Quality targets

| Topic | Target |
|---|---|
| First load | under 250 kB compressed JavaScript (the printer code is 33 kB) |
| Ready on a mid-range Android phone with 4G | under 3 s |
| Finger to line | next frame, 60 per second, with no visible lag |
| Touch areas | at least 56 px high, Print at least 100 px wide, with 8 px or more between them. Crayons may be 49 px wide on a sideways phone. |
| Contrast | ink text at least 4.5 : 1. White titles on coloured cards are below that, so they need the text shadow from 5.2 and must never say something the picture does not. |
| Screen readers | every button has a label in the current language |
| Motion | section 12 rules for reduced motion |
| Errors | no unhandled promise rejections; no technical text on child screens |

---

## 19. Build plan

Finish each phase, run the tests, and look at the result at 390 x 664, 412 x 915, 844 x 340 and 1180 x 746 before starting the next.

| Phase | Build | Read | Done when |
|---|---|---|---|
| **1 Base** | Vite project, versions pinned, reference code and tests copied, assets in `public/`, tokens, `Btn`, screen switching | 0, 3, 5 | the 18 reference tests pass; the production build runs |
| **2 Drawing** | Draw screen, crayons, tools, brush tray, undo, big paper | 4, 6.3, 7, 17 | page positions match 6.3 within 4 px; touch drawing, fill and undo pass a Playwright test |
| **3 Home and sketches** | home, sketches, stamps, letters | 6.1, 6.2, 7.3, 8 | a sketch can be opened and coloured in 3 taps |
| **4 Preview** | label rendering, margin, round labels, other label sizes, magic wipe, copies | 4.3, 6.6, 10 | empty, full, photo and round labels look right; tall pages rotate correctly |
| **5 Printing** | service, connect sheet with label question, printing screen, all problems, limits | 4.3, 6.7, 11 | with `?sim=1`: print works, each problem shows its scene, printed dots equal the preview |
| **6 Camera** | camera, looks, photo in drawing | 6.4, 6.5, 9 | works with Chrome's fake camera; refusal shows the file option |
| **7 Saving** | gallery, autosave, offline | 6.8, 16 | reload during drawing loses nothing; works in flight mode |
| **8 Parents and languages** | gate, settings, test print, iPhone help, four languages | 6.9, 11.3, 14, 15 | every setting has an effect; no clipped text in any language |
| **9 Joy** | all animations, sounds, voice, Dotty's moods | 12, 13, 5.5 | still smooth on a mid-range phone; reduced motion works |
| **10 Real devices** | section 20 with a real printer | 20 | checklist filled in with results |

Phases 2 to 9 need no printer. If a real printer is at hand, do the first three checks of section 20 right after phase 5.

---

## 20. Still to be checked on real hardware

None of this could be tested while writing. Treat it as open.

| # | Check | If it fails |
|---|---|---|
| 1 | B1 on Android: connect, print, correct size and direction | try the other print methods; check `rotateCw` |
| 2 | Is the picture centred on 50 mm and on narrower labels? | use the alignment setting; add a fixed offset per label size |
| 3 | Darkness of the 12 patterns and of photos | change the default density; photo brightness is `gamma` in `autoLevels` (lower = lighter) |
| 4 | iPhone and iPad with beacio: does filtering by name find the printer? beacio's pages do not mention it. | filter by service only, or `acceptAllDevices` |
| 5 | iPhone: do fast writes and replies work? | raise the packet interval: `client.setPacketInterval(20)` |
| 6 | Does the B1 report the label size? | keep asking the parent |
| 7 | Lid open, no paper and low battery give the expected problems | extend the `PROBLEMS` table |
| 8 | Printer switches itself off: is the silent reconnect good enough? | longer auto-off time through `client.setAutoShutdownTime()` |
| 9 | Fill speed on a mid-range phone | half resolution, see 7.2 |
| 10 | Two or three children of different ages, watched without helping them | change the design, not the child |

---

## 21. Licences

| Item | Licence | What to do |
|---|---|---|
| niimbluelib, and the B1 recording in `simulatedPrinter.ts` | MIT, (c) 2024 MultiMote | include the licence text |
| Sketches and icons | OpenMoji, CC BY-SA 4.0 | show in About: "Sketches and icons by OpenMoji, the open-source emoji and icon project. License: CC BY-SA 4.0", with links. Changed versions of these drawings must stay under the same licence. |
| Nunito, Noto Sans Armenian, Noto Serif, Noto Serif Armenian, Tiny5, Pangolin, Rubik Bubbles | OFL 1.1 | include the licence text |
| React, Zustand, perfect-freehand | MIT | include the licence text |
| idb-keyval | Apache 2.0 | include the licence text |

The app is not connected with or approved by NIIMBOT. Say so in About. Do not use the NIIMBOT logo or name in the app's name.
