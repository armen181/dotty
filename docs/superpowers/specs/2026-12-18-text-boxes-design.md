# Text boxes on the drawing page: design

Date: 18 December 2026. Branch: `playful-world`. Status: approved by the product owner on 18 December 2026 (font row: option A).

## 1. Intent

A drawing or a photo should be able to carry words: a name, "Happy birthday Grandma!", "Ich war im Zoo". The words are typed into a box that can be moved, resized and restyled, and printed exactly as they look on screen.

Who types: mostly a parent or a 6 to 8-year-old. Most children under 6 cannot write (SPEC 2.4). They may still tap keys for fun, and that must do no harm.

The product owner asked for:
- a Text button in the toolbar, in place of the line-thickness button added on 17 December. Line thickness stays where it already is: a second tap on the brush opens the brush tray, which has the three sizes;
- a text box that can be dragged to move it and dragged to change its area;
- a few predefined fonts, font sizes, bold and italic: a simple editor;
- answers given during design: **text stays editable for ever** (option A), and **style applies to the whole box**, not to selected words.

## 2. Goals, non-goals, anti-goals

Goals
- Add, edit, move, resize, restyle and delete text on any page: blank, sketch or photo.
- Text stays editable after leaving the page and after reopening the picture from My pictures.
- What prints is what the screen shows: same line breaks, same position, same size.
- Text stays readable on photos and on coloured areas.
- Works offline, in all four languages, on every screen size listed in SPEC 6.3.

Non-goals (not now)
- Mixed styles inside one box (bold words next to normal ones).
- Turning text, text along a curve, shadows, outline-only option, alignment choices, letter spacing.
- Text in big-paper mode (boxes are shown there, but cannot be selected).
- Pinch, double-tap or long-press gestures (SPEC 2.4).

Anti-goals: the feature has failed, even if it technically works, if
- the printed sticker differs from the screen (a word wraps differently, text moves);
- printed text is hard to read on a photo;
- the keyboard covers the ✓ button so the user is stuck in the editor;
- a font or anything else is fetched from the network after loading;
- a child loses drawing work because of text (for example undo removing more than one step);
- the toolbar shows more than six tools, or tools get smaller than SPEC 6.3 allows.

## 3. Constraints found in the code

- **Layers are raster canvases** at 24 px per label mm (`picture.ts`, `paintEngine.ts`). Undo is a stack of raster patches in `PaintEngine`, at most 20.
- **The printer burns black dots only.** `renderLabel()` in `printPipeline.ts` turns paint into crayon tiles with a black rim, forces every `lines` pixel black and puts photo dots wherever the result is paper. The preview and the printer use the same function (`previewDom.ts`, `previewRender.ts`).
- **Pictures are saved** in IndexedDB as PNG blobs per layer plus a small record (`storage/pictures.ts`). There is room in the record for a small JSON field.
- **Fonts must ship inside the app.** CSP allows fonts from the app only, and the service worker precaches `*.woff2`. Today the app bundles Nunito Variable and Noto Sans Armenian Variable (`@fontsource-variable/*`).
- **Armenian coverage is rare.** Of the open fonts on Fontsource, only Noto Sans Armenian, Noto Serif Armenian, Google Sans, Handjet, Tiny5 and two monospace fonts have Armenian letters. Handwritten and bubble fonts exist for Latin and Cyrillic only.
- **The phone keyboard** covers about half an upright phone and nearly all of a sideways phone (844 x 340).
- The toolbar has six slots (SPEC 2.4, 6.3); the Text button takes the slot of the thickness button.

## 4. Approaches considered

1. **Text kept as data, drawn by the app's own code onto its own layer (chosen).** Each box is stored as its words and style. One drawing function wraps and paints the text, and it is used for the screen, the gallery thumbnail, sharing and the print. Print matches screen by construction. Costs: own line wrapping, a new save field, undo entries that are not pixels, two extra inputs to `renderLabel()`.
2. **Text shown as normal HTML text over the page, turned into dots only when printing.** Editing and dragging are a little easier. Rejected: the browser wraps lines its own way, so the printed sticker can differ from the screen, which is an anti-goal.
3. **Text drawn straight into the `lines` layer.** Rejected: the old words could not be removed later without damaging the outlines and stamps under them, so text could not stay editable.

The product owner left the technical choice to the builder; approach 1 is the builder's call.

## 5. What the user sees and does

### 5.1 Toolbar

- The thickness button (`.t-size`) leaves the toolbar. In its place comes **Text**: an icon showing the first letter of the current language's alphabet, upper and lower case ("Aa", "Աա", "Аа"), drawn as an SVG component like `BigPaperIcon`. Order: brush, fill, stamps, eraser, text, big paper.
- Line thickness: brush second tap (brush tray, sizes row) and eraser second tap, as today; stamps tray has its own sizes. **Big paper keeps its thickness button**, because it has no toolbar.
- Tapping Text selects the text tool, speaks `text` (at most 3 times, like other tools) and shows a faint dashed outline around every existing box, so it is clear what can be tapped.

### 5.2 With the text tool selected

| Action | Result |
|---|---|
| Tap empty page, no box selected | New box at the tap, editor opens |
| Tap empty page while a box is selected | Box deselected, tool goes back to the last brush ("back to drawing") |
| Tap a box that is not selected | Box selected: dashed frame, delete button, resize handle |
| Tap the selected box | Editor opens for it |
| Drag a box (more than 8 screen px) | Moves it; selects it if it was not |
| Drag the resize handle | Changes the box width; words re-wrap; height always follows the text |
| Tap the delete button | Box removed with a small poof; undo brings it back. No question asked |
| Choose another tool | Box deselected |
| Tap a crayon below the page, box selected | Recolours that box (one undo step), stays on the text tool |
| Tap a crayon below the page, no box selected | Sets the current crayon for the next box, stays on the text tool (unlike other tools, which switch to the brush) |

*Builder's call, from the review:* after the editor closes **with words**, the box stays selected and the text tool stays on, so the next tap on empty page goes back to drawing. After it closes **empty** (a child tapped Text by mistake, or a parent changed their mind), the tool goes straight back to the last brush. A child who cannot write therefore never gets the keyboard again on every tap.

While a box is selected, the crayon row highlights that box's colour. The colours inside the editor change the box only, not the drawing crayon.

- The text tool does not draw: `PaintEngine` ignores pointer events while `tool === "text"`.
- Hit area of a box: its rectangle, at least 48 screen px tall and wide, so small text can still be grabbed.
- Delete button: top-right corner of the frame. Resize handle: bottom-right corner. Both are round, 48 screen px, whatever the zoom.
- A box can be dragged partly off the page, but at least 8 mm of it stays on the page so it can always be grabbed back. What lies off the page, or in the 1 mm margin, or outside a round label, does not print, as with drawing.
- New box: width 90 % of the page width, centred on the tap, moved inside the page if needed. *(Changed from 60 % while building: on the 30 mm-wide upright page, 60 % broke short words mid-word.)*

### 5.3 Editor panel

```
+---------------------------------------+
|  [ Happy birthday Grandma!        ]   |  typing area, in the real font, size, style and colour
|  Aa   Aa   Aa   Aa   Aa               |  5 fonts, each sample drawn in its own font
|  A  A  A  A  A        [B]  [I]        |  5 sizes, bold, italic
|  o o o o o o o o o o o o              |  12 crayons = text colour
|                              [ ✓ ]    |
+---------------------------------------+
|            phone keyboard             |
```

- Opens over a dimmed page. The box on the page updates live while typing.
- The typing area is a native `<textarea>` styled with the same font stack, weight, style and colour as the canvas text. Enter makes a new line. At most 120 characters.
- Font samples show "Aa" (English, German), "Аа" (Russian) or "Աա" (Armenian) in that font. Their `aria-label` is the font name.
- **All five fonts are shown in every language** (product owner's decision, option A). In Armenian, Hand and Bubbles show "Aa" instead of "Աա", because they have no Armenian letters. This hints that they are for English or Russian words.
- **✓ or tapping the dimmed page** closes the editor and keeps the result. If the text is empty, the box is removed (a new one is simply not created).
- **The typing area and ✓ must stay visible above the keyboard** on every listed screen, including 844 x 340. Use `visualViewport` to place the panel; the style rows may scroll sideways on small screens.
- The keyboard must open on the first tap on iPhone and iPad. Safari only opens it when focus happens inside the user's tap, so focus the textarea synchronously in the tap handler, for example by keeping it mounted, not in a React effect.
- Defaults for a new box: Round font, size index 1 (5 mm; changed from 7 mm while building, for the same reason), not bold, not italic, colour = the current crayon. The next new box on the same page starts with the style of the last box edited, so a parent can write several lines alike.

### 5.4 Fonts

| Name | Latin, Cyrillic | Armenian | Package | Weights |
|---|---|---|---|---|
| Round | Nunito Variable (bundled) | Noto Sans Armenian Variable (bundled) | already present | variable |
| Classic | Noto Serif Variable | Noto Serif Armenian Variable | `@fontsource-variable/noto-serif`, `@fontsource-variable/noto-serif-armenian` | variable |
| Pixel | Tiny5 | Tiny5 | `@fontsource-variable/tiny5` | variable |
| Hand | Pangolin | falls back to Noto Sans Armenian | `@fontsource/pangolin` | 400 only |
| Bubbles | Rubik Bubbles | falls back to Noto Sans Armenian | `@fontsource/rubik-bubbles` | 400 only |

- Each style is a CSS font stack ending in the Round fonts, so missing letters fall back to them. The same stack is used for the textarea and the canvas.
- Weights: normal 500, bold 800 where the font has them; Pixel uses 400 and 600, because Tiny5 fills its letters in from about 700. Font samples show each font at its normal weight. Where a font has no bold or italic face, the browser synthesises it in both the textarea and the canvas; that is acceptable.
- Before drawing on canvas, wait for `document.fonts.load(font, text)` for every box, so the subset files for the letters used are loaded. All files come from the precache when offline.
- Only the subsets the app needs go into the build and precache: latin, latin-ext, cyrillic, cyrillic-ext, armenian. The fonts may add at most about 600 KB to the offline download. *(As built: cyrillic-ext is left out, because Russian needs only the cyrillic subset and it would break the budget; latin-ext stays, for names like Łukasz or Şule. The fonts add 468 KB.)*
- All five are SIL OFL 1.1: add them to the licences (SPEC 21, About).
- **Letters every language needs**, checked per font in a test (a font may lack them only where the table says it falls back):
  - German: ä ö ü Ä Ö Ü ß and the quotes „ “;
  - Russian: the whole Cyrillic alphabet including ё Ё, and « »;
  - Armenian: the alphabet and its punctuation ՛ ՞ ։ « ».

  A font that turns out to miss German or Russian letters is replaced before release, not left to fall back.
- If Tiny5 is hard to read at the smallest size in the print preview, use Handjet instead (also covers Armenian). Builder checks this.

### 5.5 Sizes and look

- Five sizes, as font size in label millimetres: **3.5, 5, 7, 10, 14**. Default 5. Size buttons show a growing "A".
- Line height 1.2 times the font size. Text is centred in its box, horizontally.
- Wrapping: at spaces and after a hyphen; a word wider than the box breaks between letters; typed line breaks are kept. German compound words ("Geburtstagsüberraschung") are the usual case for the letter break. Box width at least 10 mm and at most the page width.
- **White edge:** every letter gets a white edge 0.5 mm wide, drawn under the letters. It shows on screen and clears everything below it (paint, outlines, photo dots) on the print, so words stay readable on photos and coloured areas. On white paper it is invisible. Always on, no setting.
- Colour: one of the 12 crayons. On the print, black stays black; other crayons become their tile with a black rim (the same rule as paint), and small letters end up solid black because of the rim.

### 5.6 Feedback

- New box: pops in (short scale, skipped with reduced motion) and `playPlop`. Editor opens and closes with `playWhoosh`. Delete: the stamp ring particles and `playBack`. Dotty cheers as for a stamp.
- Everything respects `prefers-reduced-motion`, like the rest of the app.

## 6. How it fits the code

### 6.1 Data

```ts
type TextFont = "round" | "classic" | "pixel" | "hand" | "bubbles";
type TextBox = {
  id: string;
  text: string;            // up to 120 characters, "\n" allowed
  font: TextFont;
  size: 0 | 1 | 2 | 3 | 4; // index into [3.5, 5, 7, 10, 14] mm
  bold: boolean;
  italic: boolean;
  ink: number;             // crayon id, 1 to 12
  x: number;               // left edge, page pixels (24 per mm)
  y: number;               // top edge, page pixels
  width: number;           // page pixels; height follows from the text
};
```

`Picture` gets `texts: TextBox[]` (empty for every existing and new picture) and a `text` canvas, page-sized, which sits above `lines` in `layerCanvases()` and takes no pointer events.

### 6.2 Layout and drawing: one module

A new `src/core/textLayout.ts`:
- `layoutText(box, measure)` returns the lines and the box height. `measure` is injected, so it runs in unit tests without a browser.
- `drawTexts(ctx, boxes, { part })` draws all boxes: `"display"` (white edge + letters, for the screen, thumbnail and sharing), `"letters"` (letters only) and `"clear"` (edge + letters as a mask). The two print parts come from the same layout call, so they cannot disagree with the screen.

The `text` canvas is redrawn from `picture.texts` whenever a box changes.

### 6.3 Undo

`PaintEngine` gets one public method, `pushUndo(undo: () => void)`, so the undo stack can hold either a raster patch or a function. The 20-step limit counts both kinds; `onChange` fires as for drawing. Text steps: add, one editor session (from open to ✓), one move, one resize, delete. Each step restores the previous state of that one box. `paintEngine.ts` is reference code, so the change needs a unit test.

### 6.4 Print and preview

`renderLabel()` gets two optional inputs, `text` (letters) and `clear` (mask), both `Rgba` at page size:
1. classify paint and force `lines` black, as today;
2. where `clear` is set: paper, and no photo dots there;
3. where `text` is set: the letter's crayon (nearest crayon, as for paint);
4. shrink, tile and rim as today; photo dots only where the result is paper and not cleared.

`composePicturePreview()` fills both inputs from `drawTexts()`. Unit tests in `tests/pipeline.test.ts`: black text on a photo leaves a paper ring around the letters; a coloured letter prints its tile with a rim; without text the output is unchanged (existing tests stay green).

### 6.5 Everything else that shows a picture

- `colourCanvas()` (sharing, export from the parents area), `makeThumb()` (gallery, sketch screen), the colour view on the preview screen (`Preview.tsx`) and the miniature on the printing screen (`Printing.tsx`) draw the `display` part on top.
- `isPictureEmpty()` counts a page with only text as not empty, so a name label with no drawing can be printed.

### 6.6 Saving

- `SavedPicture` gets `texts?: TextBox[]` as plain JSON. Older records without it load with no text.
- `loadPicture()` restores the boxes and draws the `text` canvas after their fonts are loaded.
- Text changes start the same 1.5 s autosave as drawing.

### 6.7 Words

New entries in `phrases.ts`, in en, hy, ru and de, for the tool name (`text`: "Words", "Բառեր", "Слова", "Wörter"), the five font names, the five sizes, bold, italic, done, delete text and resize. The native-speaker check before release covers them (SPEC 14).

### 6.8 Spec and progress

Update `SPEC.md`: 1 (remove "text typing" from "Not in version 1"), 4.4 (new top layer), 6.3 (toolbar, element table, diagrams, big paper), a new 7.5 Text, 10 (text in the label), 16 (saving), 21 (licences); and add a row to `PROGRESS.md`. Per `AGENTS.md`: commit each step, keep tests green, check 390 x 664, 412 x 915, 844 x 340 and 1180 x 746 with screenshots and the vision check.

## 7. Testing

- Unit: line wrapping (spaces, long words, typed line breaks, centring, height); `renderLabel` with text and the white edge; `pushUndo` mixing with raster steps and the 20-step limit.
- Browser (Playwright, Chromium):
  - add a box, type, change font, size, bold, italic and colour, ✓;
  - drag it, resize it, delete it, and undo each step;
  - leave, reopen from My pictures, and it is still editable;
  - the preview shows the text, with the white ring on a photo page;
  - a text-only page prints;
  - toolbar sizes and overlaps at all listed screens, including 360 px wide;
  - the editor in all four languages at 360 px wide: German labels are longest, and German, Russian and Armenian sample text renders in every font;
  - the editor at a short viewport (as with a keyboard), where the typing area and ✓ stay visible;
  - no network requests after loading, with the new fonts.
- Real devices, added to `docs/real-device-checklist.md`: keyboard opens on the first tap on iPhone/iPad; the panel stays above the keyboard on Android and iPhone; printed text at sizes 3.5 and 5 mm is readable on B1 and B21.

## 8. Left to the builder

- Exact look of the editor, frame, handles and icons, within the app's sticker-world style (SPEC 5).
- How fonts and subsets are imported so the precache holds only the needed files.
- How the editor follows the keyboard on each browser.
- Tiny5 or Handjet for Pixel, after checking the print preview.
- Small numbers (pop timing, dashed-line style, white-edge rendering details) if the result matches 5.5.
