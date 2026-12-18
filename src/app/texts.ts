import { DOC_PX_PER_MM } from "../core/paintEngine.ts";
import type { Rgba } from "../core/printPipeline.ts";
import { cssFont, drawTexts, layoutText, MIN_WIDTH_MM, textPx, type Laid, type TextBox, type TextStyle } from "../core/textLayout.ts";
import type { Picture } from "./picture.ts";

/** At least this much of a box stays on the page, so it can always be grabbed back. */
const KEEP_PX = 8 * DOC_PX_PER_MM;
const NEW_WIDTH_SHARE = 0.9;

let scratch: CanvasRenderingContext2D | null = null;
const measureCtx = () => (scratch ??= document.createElement("canvas").getContext("2d")!);

/** Lines and height of a box with the fonts as loaded right now. */
export function measureBox(box: TextBox): Laid {
  const ctx = measureCtx();
  ctx.font = cssFont(box, textPx(box.size));
  return layoutText(box, (s) => ctx.measureText(s).width);
}

const paintLayer = (picture: Picture) => {
  const ctx = picture.text.getContext("2d")!;
  ctx.clearRect(0, 0, picture.text.width, picture.text.height);
  drawTexts(ctx, picture.texts, "display");
};

const fontsFor = (boxes: readonly TextBox[]) =>
  Promise.all(boxes.map((b) => document.fonts?.load(cssFont(b, textPx(b.size)), b.text || "Aa").catch(() => [])));

const draws = new WeakMap<Picture, number>();

/** Paints the text layer at once, and again when the fonts it uses have arrived. A newer call wins over an older one. */
export async function redrawTextLayer(picture: Picture): Promise<void> {
  const n = (draws.get(picture) ?? 0) + 1;
  draws.set(picture, n);
  paintLayer(picture);
  await fontsFor(picture.texts);
  if (draws.get(picture) === n) paintLayer(picture);
}

const hasWords = (picture: Picture) => picture.texts.some((b) => b.text.trim());

/** The letters and the white-edge mask for the print, or nothing when the page has no words. */
export function textParts(picture: Picture): { text: Rgba; clear: Rgba } | undefined {
  if (!hasWords(picture)) return undefined;
  const part = (which: "letters" | "clear"): Rgba => {
    const c = document.createElement("canvas");
    c.width = picture.width;
    c.height = picture.height;
    const ctx = c.getContext("2d")!;
    drawTexts(ctx, picture.texts, which);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    return { width: data.width, height: data.height, data: data.data };
  };
  return { text: part("letters"), clear: part("clear") };
}

const sameBox = (a: TextBox | null, b: TextBox | null) => JSON.stringify(a) === JSON.stringify(b);

/** Put `box` in place of the box with this id (null removes it). A box that is not there yet goes in at `index`. */
function place(picture: Picture, id: string, box: TextBox | null, index: number) {
  const at = picture.texts.findIndex((b) => b.id === id);
  if (at >= 0) {
    if (box) picture.texts[at] = box;
    else picture.texts.splice(at, 1);
  } else if (box) picture.texts.splice(Math.min(index, picture.texts.length), 0, box);
  void redrawTextLayer(picture);
}

/** One undoable step: add (before null), change, or delete (after null) a box. */
export function commitText(picture: Picture, before: TextBox | null, after: TextBox | null): void {
  if (sameBox(before, after)) return;
  const id = (after ?? before)!.id;
  const found = picture.texts.findIndex((b) => b.id === id);
  const index = found >= 0 ? found : picture.texts.length;
  place(picture, id, after, index);
  picture.engine.pushUndo(() => place(picture, id, before, index));
}

/** A box that was never finished (closed empty): gone, with nothing to undo. */
export function dropTextLive(picture: Picture, id: string): void {
  place(picture, id, null, 0);
}

/** While a finger moves or resizes a box: show it, but leave the undo step for the end of the gesture. */
export function setTextLive(picture: Picture, box: TextBox): void {
  place(picture, box.id, box, picture.texts.length);
}

/** Width between 10 mm and the page width; at least 8 mm of the box on the page. */
export function keepOnPage(picture: Picture, box: TextBox, height: number): TextBox {
  const width = Math.min(picture.width, Math.max(MIN_WIDTH_MM * DOC_PX_PER_MM, box.width));
  const keepX = Math.min(KEEP_PX, width), keepY = Math.min(KEEP_PX, height);
  const x = Math.min(picture.width - keepX, Math.max(keepX - width, box.x));
  const y = Math.min(picture.height - keepY, Math.max(keepY - height, box.y));
  return { ...box, width, x, y };
}

let nextId = 1;

/** A new, empty box centred on the tap, 90 % of the page wide, inside the page. */
export function newTextBox(picture: Picture, at: { x: number; y: number }, style: TextStyle): TextBox {
  const width = Math.round(picture.width * NEW_WIDTH_SHARE);
  const line = textPx(style.size) * 1.2;
  return {
    ...style,
    id: `text-${Date.now()}-${nextId++}`,
    text: "",
    width,
    x: Math.min(picture.width - width, Math.max(0, at.x - width / 2)),
    y: Math.min(picture.height - line, Math.max(0, at.y - line / 2)),
  };
}
