# Text Boxes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Typed, movable, resizable, restyleable text boxes on the drawing page. They stay editable and print exactly as shown.

**Architecture:** Text boxes are data (`picture.texts`). One module (`textLayout.ts`) wraps the text and paints it. It paints the display layer (white edge plus letters) on a new top canvas, and the two print inputs (`text` letters and a `clear` mask) that `renderLabel()` gains. Text changes join the existing undo stack through a new `PaintEngine.pushUndo()`. A DOM overlay over the page handles selecting, moving, resizing and deleting, and an editor panel handles typing and style.

**Tech Stack:** React 19, Zustand, TypeScript 7, Vite 8 + vite-plugin-pwa, Fontsource fonts, Vitest (Node), playwright-core with system Chromium.

**Spec:** `docs/superpowers/specs/2026-12-18-text-boxes-design.md` (design). Also read `SPEC.md` sections 2.4, 4.4, 6.3, 7, 10, 14 and 16, and `AGENTS.md`.

## Global Constraints

- No network after loading. All fonts are bundled and precached. CSP is unchanged.
- At most 6 tools are visible. Tools are at least 56 px, or 53 px below 380 px width (SPEC 2.4, 6.3).
- No pinch, double-tap or long-press (SPEC 2.4).
- Text sizes (font size in label mm): `[3.5, 5, 7, 10, 14]`; the default is index 2. Line height is 1.2. Text is centred horizontally.
- White edge: 0.5 mm, always on.
- At most 120 characters; `\n` is allowed.
- Box width is at least 10 mm and at most the page width. At least 8 mm of the box stays on the page.
- Page pixels: 24 per mm (`DOC_PX_PER_MM`).
- Undo limit: 20 steps, shared with drawing.
- Words for children go in `phrases.ts` in en, hy, ru and de. German labels are the longest; check every language at 360 px width.
- Respect `prefers-reduced-motion`.
- Keep every existing test green. After every task run `npm test`. After each UI task run `npm run build && npm run test:browser`.
- Commit after each task with the attribution lines from the session. Push only after the product owner says so, because a push deploys the live site.

## Review Focus

1. **Fonts not loaded yet when a saved picture is reopened.** The text must not stay drawn in a fallback font; it is redrawn once the fonts are ready. Pinned in Task 5.
2. **Huge text in a narrow box** (120 characters, size 14 mm, box 10 mm). Nothing breaks, the box stays grabbable, and the textarea stops at 120 characters. Pinned in Task 7.
3. **A picture printed on a different label size.** Text scales and centres with the drawing. Pinned in Task 3.
4. **Undo pressed during a drag or while the editor is open.** It does nothing, and no half-finished step is stored. Pinned in Task 7.
5. **Screen rotation or resize while a box is selected.** The frame and handles follow the box. Pinned in Task 7.

---

### Task 1: Engine knows the text tool and can store non-pixel undo steps

**Files:**
- Modify: `src/core/paintEngine.ts`
- Test: `tests/engine.test.ts` (new)

**Interfaces:**
- Produces: `Tool = "brush" | "fill" | "sticker" | "eraser" | "text"`; `PaintEngine.pushUndo(undo: () => void): void`. It records the step, trims the stack to `MAX_UNDO`, then calls `onChange()`. `undo()` runs a function step and then calls `onChange()`. `canUndo` counts both kinds of step. While `tool === "text"`, `down()` returns before taking pointer capture.

- [ ] **Step 1: Write failing tests** in `tests/engine.test.ts`. Use fake layers whose `getContext()` returns `{ getImageData, putImageData }` stubs, so the engine builds in Node.
  - `pushUndo then undo runs the step once`: a counter goes to 1; `canUndo` goes true, then false.
  - `pushUndo fires onChange`: `onChange` is called once by `pushUndo` and once more by `undo`.
  - `only the last 20 steps are kept`: push 25 steps that record their index; undo 25 times; the indices run 24 down to 5.
- [ ] **Step 2:** `npx vitest run tests/engine.test.ts`. Expected: FAIL (`pushUndo` is not a function).
- [ ] **Step 3:** Implement. Store undo entries as `Patch | (() => void)`. In `down()`, return early for `"text"` right after `preventDefault()`.
- [ ] **Step 4:** `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit: "Engine: text tool and undo steps that are not pixels".

### Task 2: Text layout and drawing module

**Files:**
- Create: `src/core/textLayout.ts`
- Test: `tests/textLayout.test.ts` (new)

**Interfaces:**
- Produces:
  ```ts
  export type TextFont = "round" | "classic" | "pixel" | "hand" | "bubbles";
  export type TextStyle = { font: TextFont; size: 0 | 1 | 2 | 3 | 4; bold: boolean; italic: boolean; ink: number };
  export type TextBox = TextStyle & { id: string; text: string; x: number; y: number; width: number };
  export const TEXT_SIZES_MM: readonly [3.5, 5, 7, 10, 14];
  export const TEXT_MAX = 120;
  export const EDGE_MM = 0.5;
  export const MIN_WIDTH_MM = 10;
  export const FONT_STACKS: Record<TextFont, string>;   // CSS font-family lists, each ending in "Nunito Variable", "Noto Sans Armenian Variable", sans-serif
  export const TEXT_FONTS: readonly TextFont[];        // order: round, classic, pixel, hand, bubbles
  export function cssFont(style: TextStyle, px: number): string;   // e.g. "italic 800 168px <stack>"; weight 500 normal, 800 bold
  export type Measure = (text: string) => number;
  export type Laid = { lines: string[]; lineHeight: number; height: number };
  export function layoutText(box: Pick<TextBox, "text" | "size" | "width">, measure: Measure): Laid;
  export function drawTexts(ctx: CanvasRenderingContext2D, boxes: readonly TextBox[], part: "display" | "letters" | "clear"): void;
  ```
- Font stacks:
  - round: `"Nunito Variable", "Noto Sans Armenian Variable"`
  - classic: `"Noto Serif Variable", "Noto Serif Armenian Variable"`
  - pixel: `"Tiny5 Variable"`
  - hand: `"Pangolin"`
  - bubbles: `"Rubik Bubbles"`

  Each stack continues with the round fonts, then `sans-serif`. Check the exact family names in each package's CSS during Task 4.

- [ ] **Step 1: Write failing tests** with `measure = (s) => s.length * 10` and `size: 2` (7 mm, so 168 px):
  - `keeps a short line whole`: `"Hi"` at width 400 gives `["Hi"]`, `lineHeight` 201.6 and `height` 201.6.
  - `wraps at spaces`: `"aa bb cc"` at width 50 gives `["aa bb", "cc"]`.
  - `wraps after a hyphen`: `"Geburtstags-Torte"` at width 120 gives `["Geburtstags-", "Torte"]`.
  - `breaks a word wider than the box between letters`: `"Geburtstagsüberraschung"` at width 100 gives lines of at most 10 characters that join back to the input.
  - `keeps typed line breaks and empty lines`: `"a\n\nb"` gives `["a", "", "b"]`.
  - `empty text has no lines`: `""` gives `{ lines: [], height: 0 }`.
- [ ] **Step 2:** `npx vitest run tests/textLayout.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `layoutText`. Use greedy wrapping on tokens split after spaces and hyphens. Measure trailing spaces as zero. Letter-split a token only when it alone is wider than the box.
- [ ] **Step 4:** Implement `drawTexts`. For each box: set `ctx.font = cssFont(box, TEXT_SIZES_MM[size] * 24)`, call `layoutText` with `ctx.measureText(s).width`, use `textAlign = "center"`, `textBaseline = "middle"`, and draw each line centred at `x + width/2`, row `y + lineHeight*(i+0.5)`.
  - `display`: white `strokeText` with `lineWidth = 2*EDGE_MM*24` and `lineJoin = "round"`, then `fillText` in `INK_BY_ID.get(ink).hex`.
  - `letters`: `fillText` only.
  - `clear`: the stroke and the fill, both in opaque black.
- [ ] **Step 5:** `npm test`. Expected: all pass.
- [ ] **Step 6:** Commit: "Text layout: wrapping and drawing for screen and print".

### Task 3: Print and preview take text and the white edge

**Files:**
- Modify: `src/core/printPipeline.ts` (`LabelRender`, `renderLabel`), `src/app/previewRender.ts` (`PreviewPicture`, `composePreview`)
- Test: `tests/pipeline.test.ts`, `tests/preview.test.ts`

**Interfaces:**
- Produces: `LabelRender.text?: Rgba` and `LabelRender.clear?: Rgba` (page size). `PreviewPicture.text?: Rgba` and `PreviewPicture.clear?: Rgba`, which `composePreview` passes to `renderLabel`.
- Order inside `renderLabel`:
  1. classify paint, and force `lines` black;
  2. where `clear` alpha ≥ 128: `PAPER`;
  3. where `text` alpha ≥ 128: the nearest crayon of that pixel;
  4. shrink, tile and rim;
  5. photo dots only where the small class is `PAPER` and the shrunk clear mask is not set. Shrink the mask by majority vote per dot.

- [ ] **Step 1: Write failing tests** in `tests/pipeline.test.ts`:
  - `text clears photo dots around the letters`: `photoBits` all 1. A black text bar 360×24 at (396, 348) on a 1152×720 page; `clear` is the same bar grown by 12 px on every side. Expected: the dots over the bar are 1; a ring 2 dots wide just outside the bar is 0; dots far away stay 1.
  - `coloured text prints its crayon tile with a black rim`: a red text block 300×300. Its centre shows the red tile pattern, and its edge dots are 1.
  - `clear removes paint under it`: a full blue paint layer and a `clear` rectangle. The dots inside the rectangle are 0.
  - `no text input changes nothing`: the output is identical with and without `text: undefined, clear: undefined`.
- [ ] **Step 2: Write a failing test** in `tests/preview.test.ts`: `text scales with a picture made for another label`. A 50×30 picture with a black text square in the middle, previewed on a different label (use an existing label pair from that file). The dots at the scaled centre are 1.
- [ ] **Step 3:** `npm test`. Expected: the new tests FAIL.
- [ ] **Step 4:** Implement both changes.
- [ ] **Step 5:** `npm test`. Expected: all pass, the old tests included.
- [ ] **Step 6:** Commit: "Print: text with a white edge that clears dots under it".

### Task 4: Fonts bundled, offline and covering all four languages

**Files:**
- Modify: `package.json` + lockfile (exact versions: `@fontsource-variable/noto-serif` 5.3.1, `@fontsource-variable/noto-serif-armenian` 5.3.1, `@fontsource-variable/tiny5` 5.3.2, `@fontsource/pangolin` 5.3.1, `@fontsource/rubik-bubbles` 5.3.1), `src/main.tsx`, `vite.config.ts` (precache), `public/licenses.txt`
- Create: `tests/browser/fonts.mjs`

**Interfaces:**
- Consumes: `FONT_STACKS` and `TEXT_FONTS` from Task 2. Correct the family names there if the package CSS differs.

- [ ] **Step 1: Write the failing browser check** `tests/browser/fonts.mjs`. Open the app and, for each font, `await document.fonts.load(cssFont(...), sample)`. Then for every character compare `measureText` width with the stack `"<Family>", serif` against `"<Family>", monospace`: equal widths mean the font has the glyph. Required characters:
  - all five fonts: `A–Z a–z 0–9 ä ö ü Ä Ö Ü ß „ “ ! ? . ,`
  - all except where the design says they fall back: the whole Cyrillic alphabet, `ё Ё « »`
  - round, classic and pixel: the Armenian alphabet from `ALPHABETS.hy` and `՛ ՞ ։ « »`

  The check also records network requests after the first load: there must be none, with `context.setOffline(true)` and a reload.
- [ ] **Step 2:** `npm run build && node tests/browser/fonts.mjs`. Expected: FAIL (fonts missing).
- [ ] **Step 3:** Install the packages with `--save-exact` and import their CSS in `main.tsx`. If a font misses German or Russian letters, pick a replacement with the same role and note it in the design doc.
- [ ] **Step 4:** Precache only these subsets: latin, latin-ext, cyrillic, cyrillic-ext and armenian. Use `globIgnores` for the other subset files, or per-subset CSS imports. Measure the woff2 total in `dist/` before and after: the fonts may add at most about 600 KB to the precache.
- [ ] **Step 5:** Add the five fonts (SIL OFL 1.1) to `public/licenses.txt`.
- [ ] **Step 6:** `npm run build && node tests/browser/fonts.mjs && node tests/browser/pages.mjs`. Expected: PASS (`pages.mjs` covers CSP and offline).
- [ ] **Step 7:** Commit: "Fonts for text: five styles, offline, four languages".

### Task 5: Text is part of the picture everywhere

**Files:**
- Modify: `src/app/picture.ts` (`Picture.texts`, `Picture.text` canvas, `createPicture`, `layerCanvases` with `"text"` last, `colourCanvas`, `isPictureEmpty`), `src/app/previewDom.ts` (`composePicturePreview` fills `text`/`clear`), `src/screens/Preview.tsx` (colour view), `src/screens/Printing.tsx` (miniature), `src/storage/pictures.ts` (`SavedPicture.texts?`, `buildRecord`, `makeThumb`, `loadPicture`), `src/styles/layout.css` (the text canvas takes no pointer events)
- Create: `src/app/texts.ts`
- Test: `tests/browser/text-picture.mjs` (new)

**Interfaces:**
- Consumes: `TextBox`, `drawTexts`, `cssFont`, `FONT_STACKS` (Task 2); `pushUndo` (Task 1); `LabelRender.text/clear` (Task 3).
- Produces (`src/app/texts.ts`):
  ```ts
  export function redrawTextLayer(picture: Picture): Promise<void>;   // awaits document.fonts.load for each box, then paints "display" on picture.text; a newer call wins over an older one
  export function textParts(picture: Picture): { text: Rgba; clear: Rgba } | undefined;   // undefined when there is no text
  export function commitText(picture: Picture, before: TextBox | null, after: TextBox | null): void;   // applies the change, redraws, picture.engine.pushUndo(() => restore `before`)
  export function setTextLive(picture: Picture, box: TextBox): void;   // during drags: changes and redraws, no undo
  export function newTextBox(picture: Picture, at: { x: number; y: number }, style: TextStyle): TextBox;   // width 60 % of the page, centred on `at`, kept on the page
  export function keepOnPage(picture: Picture, box: TextBox, height: number): TextBox;   // 8 mm stays on the page; width within 10 mm and the page width
  ```
- [ ] **Step 1: Write the failing browser check** `tests/browser/text-picture.mjs`. It seeds IndexedDB directly: store `dotty-pictures`/`pictures`, keys `gallery:index` and `picture:<id>`, with a record whose `paint`/`lines`/`thumb` are blank PNG blobs and `texts: [{ text: "Hallo Oma", font: "round", size: 4, bold: true, italic: false, ink: 1, x: 120, y: 200, width: 900, id: "t1" }]`, for the default 50×30 label. Then:
  - **Font readiness (Review Focus 1):** open My pictures and the picture. The `canvas[data-layer="text"]` has dark pixels inside the box. After `document.fonts.ready`, its pixels equal a fresh `drawTexts(display)` on a scratch canvas.
  - The gallery thumbnail differs from a blank thumbnail after the next save. Trigger the save by leaving the page.
  - The print button on a text-only page goes to the preview, not the empty-page shake.
  - The preview dots have black dots inside the box region.
  - A record without `texts` still opens, with an empty text layer.
- [ ] **Step 2:** `npm run build && node tests/browser/text-picture.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement the interfaces and wire every consumer listed under Files.
- [ ] **Step 4:** `npm test && npm run build && npm run test:browser`. Expected: all pass.
- [ ] **Step 5:** Commit: "Text boxes are saved, shown, previewed and printed with the picture".

### Task 6: Text button and the basic write flow

**Files:**
- Create: `src/ui/TextIcon.tsx` (SVG with `ALPHABETS[lang]` first letter, upper and lower case), `src/ui/TextEditor.tsx` (panel; this task needs only the textarea and ✓), `tests/browser/text.mjs`
- Modify: `src/screens/Draw.tsx`, `src/core/phrases.ts`, `src/styles/world.css`, `tests/browser/regressions.mjs` (the thickness check becomes "brush tray changes the line from medium to thick to thin". It keeps the 7 viewport sizes and the 6-tool size and overlap checks, and asserts there is no `.tools .t-size`), `tests/browser/draw.mjs` (tool order)

**Interfaces:**
- Consumes: Task 1 (`"text"` tool), Task 5 (`newTextBox`, `commitText`).
- Produces:
  - New phrase keys, used by later tasks:

    | Key | en | hy | ru | de |
    |---|---|---|---|---|
    | `text` | "Words" | "Բառեր" | "Слова" | "Wörter" |
    | `fontRound` | "Round" | "Կլոր" | "Круглый" | "Rund" |
    | `fontClassic` | "Classic" | "Դասական" | "Классический" | "Klassisch" |
    | `fontPixel` | "Pixel" | "Պիքսել" | "Пиксели" | "Pixel" |
    | `fontHand` | "Handwriting" | "Ձեռագիր" | "Рукописный" | "Handschrift" |
    | `fontBubbles` | "Bubbles" | "Պղպջակներ" | "Пузыри" | "Blasen" |
    | `tiny` | "Tiny" | "Փոքրիկ" | "Крошечный" | "Winzig" |
    | `huge` | "Huge" | "Հսկայական" | "Огромный" | "Riesig" |
    | `bold` | "Bold" | "Թավ" | "Жирный" | "Fett" |
    | `italic` | "Italic" | "Շեղ" | "Курсив" | "Kursiv" |
    | `textDone` | "Done" | "Պատրաստ է" | "Готово" | "Fertig" |
    | `deleteText` | "Delete words" | "Ջնջել բառերը" | "Удалить слова" | "Wörter löschen" |
    | `resizeText` | "Wider or narrower" | "Լայն կամ նեղ" | "Шире или уже" | "Breiter oder schmaler" |
    | `typeHere` | "Type here" | "Գրի՛ր այստեղ" | "Пиши здесь" | "Hier schreiben" |

  - `TextEditor` props: `{ box: TextBox; lang: Lang; onChange(box: TextBox): void; onDone(): void }`. Its root is `.text-editor`, with a `textarea` labelled `typeHere`, `maxLength={TEXT_MAX}`, and a ✓ button labelled `textDone`.

- [ ] **Step 1: Write the failing browser check** `tests/browser/text.mjs` at 412×915:
  - The toolbar reads brush, fill, stamps, eraser, Words, Big paper; there is no `.t-size`.
  - Tap Words, then tap the page. The editor is open, the textarea is focused, type "Hallo", ✓. The text layer has pixels and the editor is closed.
  - Undo removes the text (the text layer is empty).
  - Tap Words, tap the page, ✓ with no text. No box exists, and the selected tool is brush (`.t-brush.on`).
  - With Words selected, a drag on the page leaves the paint layer empty (the engine ignores it).
  - Brush second tap still shows 3 `.size-choice`. Big paper still has 4 floats, including thickness.
- [ ] **Step 2:** `npm run build && node tests/browser/text.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement:
  - the toolbar swap;
  - the text tool in `onTool`, which speaks `text`;
  - a page tap with Words selected creates a box with `newTextBox` and the remembered style; the default is `{ font: "round", size: 2, bold: false, italic: false, ink: engine.ink.id }`. The editor opens with the textarea focused **synchronously in the tap handler** (keep the textarea mounted, or focus it before the state update), and the box updates live;
  - ✓ or a tap on the dim backdrop finishes. Empty: drop a new box (or `commitText(picture, before, null)` for an existing one) and switch to the last brush. Not empty: `commitText(picture, beforeOrNull, box)`, and the box stays selected;
  - `playPlop` when a box is created, `playWhoosh` when the editor opens or closes, and Dotty cheers as for a stamp;
  - a new box pops in with a short scale, skipped under `prefers-reduced-motion`.
- [ ] **Step 4:** `npm test && npm run build && npm run test:browser`. Expected: all pass.
- [ ] **Step 5:** Commit: "Words button: type text onto the page".

### Task 7: Select, move, resize, delete, recolour

**Files:**
- Create: `src/ui/TextOverlay.tsx`
- Modify: `src/screens/Draw.tsx`, `src/styles/world.css`, `tests/browser/text.mjs`

**Interfaces:**
- Consumes: `commitText`, `setTextLive`, `keepOnPage`, `layoutText` (for the box height).
- Produces: `TextOverlay` props `{ picture: Picture; selected: string | null; onSelect(id: string | null): void; onOpen(id: string): void; onEmptyTap(at: { x: number; y: number }): void }`.
  - It is mounted only while the Words tool is on.
  - It sits over the page as a sibling of `.sheet`, so the page's round clip never cuts the handles, and it is positioned from the sheet's rectangle with a `ResizeObserver`.
  - Each box shows `.text-box` (faint dashed outline). The selected box shows `.text-box.on`, a delete button labelled `deleteText` (top right) and a resize handle labelled `resizeText` (bottom right). Both buttons are 48×48 screen px.
- Rules:
  - a move under 8 px counts as a tap;
  - tap rules as in design 5.2;
  - a drag moves the box (`setTextLive` during the drag, one `commitText` on release);
  - the handle changes the width only;
  - delete is `commitText(picture, box, null)` plus `spawnStampRing` and `playBack`;
  - a crayon tap while Words is on recolours the selected box, or sets `engine.ink` without leaving Words;
  - the crayon row highlights the selected box's colour;
  - the overlay is hidden in big paper: boxes show there but cannot be selected.

- [ ] **Step 1: Extend `tests/browser/text.mjs`** with failing checks:
  - Drag a box 100 px right: its left edge moved about 100 px (within 3 px); one undo puts it back.
  - Drag the handle 80 px left: the box is narrower, the text has more lines (text layer pixel rows grow), and one undo restores it.
  - Delete: the box is gone; undo brings it back.
  - With a box selected, tap the red crayon: the text pixels are red and the tool is still Words. Undo turns them black again.
  - Tap the empty page with a box selected: no frame, and brush is selected.
  - Handles: 48×48 and fully inside the viewport, for a box dragged to the page corner on a round label.
  - **Review Focus 2:** type 130 characters at size Huge in a box shrunk to its minimum. The value length is 120, the box's 8 mm stays on the page, and the delete button is reachable.
  - **Review Focus 4:** while the editor is open, the undo button cannot be pressed (covered or disabled). During a drag, undo stack depth (`canUndo` changes) only grows after release.
  - **Review Focus 5:** select a box, change the viewport from 412×915 to 915×412. The frame's rectangle matches the box's position on the page within 3 px.
- [ ] **Step 2:** `npm run build && node tests/browser/text.mjs`. Expected: the new checks FAIL.
- [ ] **Step 3:** Implement `TextOverlay` and the crayon and selection changes in `Draw.tsx`.
- [ ] **Step 4:** `npm test && npm run build && npm run test:browser`. Expected: all pass.
- [ ] **Step 5:** Commit: "Text boxes: select, move, resize, delete and recolour".

### Task 8: The full editor: fonts, sizes, bold, italic, colours, keyboard-safe

**Files:**
- Modify: `src/ui/TextEditor.tsx`, `src/screens/Draw.tsx` (remember the last style per page), `src/styles/world.css`, `tests/browser/text.mjs`

**Interfaces:**
- Consumes: `TEXT_FONTS`, `FONT_STACKS`, `TEXT_SIZES_MM`, `cssFont` (Task 2); the phrase keys from Task 6.
- Editor contents:
  - 5 font buttons (`aria-label` = the font phrase). Each sample is "Aa" (en, de), "Аа" (ru) or "Աա" (hy), except hand and bubbles in hy, which show "Aa";
  - 5 size buttons labelled `tiny`, `small`, `medium`, `large`, `huge`;
  - bold and italic toggles with `aria-pressed`;
  - 12 crayon buttons (the existing `Crayon` component or a smaller chip) labelled with the crayon phrase;
  - the textarea uses `font-family`, `font-weight`, `font-style` and `color` matching `cssFont` and the ink.
- Placement: `visualViewport` keeps the panel's bottom above the keyboard. The style rows scroll sideways when they don't fit.

- [ ] **Step 1: Extend `tests/browser/text.mjs`** with failing checks:
  - Choose Classic, Huge, bold, italic, blue. The box on the page re-renders (text-layer pixels change after each choice). The textarea's computed `font-family` starts with the Classic family and `font-style` is `italic`.
  - The next new box on the same page starts with Classic, Huge, bold, italic, blue.
  - For each language (set through the parents area or `localStorage` as other checks do) at 360×600: the editor fits the width. The samples read "Aa", "Аа" or "Աա", with Hand and Bubbles showing "Aa" in hy. All button labels are in that language.
  - Short viewport 844×200 and 390×330 (stand-ins for an open keyboard): the textarea and ✓ are fully visible.
- [ ] **Step 2:** `npm run build && node tests/browser/text.mjs`. Expected: the new checks FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run build && npm run test:browser`. Expected: all pass.
- [ ] **Step 5:** Commit: "Text editor: fonts, sizes, bold, italic and colours".

### Task 9: Spec, progress and visual check

**Files:**
- Modify: `SPEC.md`, `PROGRESS.md`, `README.md` (feature list, if it has one), `docs/real-device-checklist.md`

- [ ] **Step 1:** Update `SPEC.md`:
  - 1: drop "text typing" from "Not in version 1";
  - 4.4: a `text` layer on top;
  - 6.3: diagram, the Text row replacing Line thickness, big paper unchanged;
  - new 7.5 Text: the design's 5.2–5.5 in short;
  - 10: the text and clear inputs;
  - 16: `texts` is saved;
  - 21: the five fonts.
- [ ] **Step 2:** Add these to `docs/real-device-checklist.md`:
  - the keyboard opens on the first tap on iPhone and iPad;
  - the panel stays above the keyboard on Android and iPhone;
  - printed sizes 3.5 and 5 mm are readable on B1 and B21;
  - text on a photo is readable.
- [ ] **Step 3:** Screenshots at 390×664, 412×915, 844×340 and 1180×746: the toolbar, the editor open, a selected box, and the preview of a photo with text. Also screenshots of the editor in all four languages at 360 px. Ask the vision subagent to check them against the design.
- [ ] **Step 4:** Read the print preview of Pixel at 3.5 mm. If it is unreadable, switch Pixel to Handjet (`@fontsource-variable/handjet` 5.3.2) and re-run `fonts.mjs`.
- [ ] **Step 5:** `npm test && npm run build && npm run test:browser`. Expected: "all browser checks passed".
- [ ] **Step 6:** Add a row "16 Text boxes" to `PROGRESS.md` with the commit hashes. Commit: "Spec and progress: text boxes".
