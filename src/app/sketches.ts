import { ALPHABETS, type Lang } from "../core/phrases.ts";

export const CATEGORIES = [
  "animals",
  "sea",
  "dino",
  "vehicles",
  "space",
  "food",
  "nature",
  "fairy",
  "party",
  "myWorld",
] as const;

export type Category = (typeof CATEGORIES)[number];

export type Sketch = { id: string; category: Category; file: string };

let listPromise: Promise<Sketch[]> | null = null;

export function loadSketches(): Promise<Sketch[]> {
  if (!listPromise) {
    listPromise = fetch("/sketches.json").then((r) => r.json() as Promise<Sketch[]>);
  }
  return listPromise;
}

/** Seasonal touch: December shows party first, October shows fairy first. */
export function orderedCategories(month = new Date().getMonth()): Category[] {
  const list = [...CATEGORIES];
  const first: Category | null = month === 11 ? "party" : month === 9 ? "fairy" : null;
  if (first) {
    const i = list.indexOf(first);
    if (i > 0) list.splice(0, 0, list.splice(i, 1)[0]);
  }
  return list;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadSketchImage(file: string): Promise<HTMLImageElement> {
  let p = imageCache.get(file);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `/sketches/${file}`;
    });
    imageCache.set(file, p);
  }
  return p;
}

export const numbers = (): string[] => Array.from("0123456789");
export const letters = (lang: Lang): string[] => Array.from(ALPHABETS[lang]);

/** A letter/digit outline drawn on a transparent square so it can be stamped and coloured in. */
export async function makeLetterSticker(char: string): Promise<HTMLCanvasElement> {
  if (document.fonts?.ready) await document.fonts.ready;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const family = '"Nunito Variable", "Noto Sans Armenian Variable", system-ui, sans-serif';
  let font = 196;
  ctx.font = `900 ${font}px ${family}`;
  const fit = () => {
    while (font > 96 && ctx.measureText(char).width > size * 0.78) {
      font -= 8;
      ctx.font = `900 ${font}px ${family}`;
    }
  };
  fit();
  const m = ctx.measureText(char);
  const ascent = m.actualBoundingBoxAscent || font * 0.72;
  const descent = m.actualBoundingBoxDescent || font * 0.2;
  const y = size / 2 + (ascent - descent) / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#000";
  ctx.strokeText(char, size / 2, y);
  return c;
}

/** Draw a sketch centred on the lines layer, short page side minus 40 px. */
export async function placeSketch(
  lines: HTMLCanvasElement,
  sketch: Sketch,
): Promise<void> {
  const img = await loadSketchImage(sketch.file);
  const short = Math.min(lines.width, lines.height);
  const side = short - 40;
  const ctx = lines.getContext("2d")!;
  ctx.drawImage(img, (lines.width - side) / 2, (lines.height - side) / 2, side, side);
}
