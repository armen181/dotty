import { INKS } from "../core/inks.ts";
import { ALPHABETS, type Lang } from "../core/phrases.ts";
import { go } from "./nav.ts";
import { createPicture } from "./picture.ts";
import { useApp } from "./store.ts";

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

/** Colour picture and button colour of each category. */
export const CATEGORY_LOOK: Record<Category, { icon: string; colour: string }> = {
  animals: { icon: "1F431", colour: "#FFC27A" },
  sea: { icon: "1F420", colour: "#8ADBFF" },
  dino: { icon: "1F995", colour: "#C3EE7C" },
  vehicles: { icon: "1F697", colour: "#FFE06B" },
  space: { icon: "1F680", colour: "#B3A6FF" },
  food: { icon: "1F9C1", colour: "#FFB3D6" },
  nature: { icon: "1F33B", colour: "#A5E8FF" },
  fairy: { icon: "1F3F0", colour: "#E3B8FF" },
  party: { icon: "1F388", colour: "#FFF08A" },
  myWorld: { icon: "1F3E0", colour: "#9FF0C8" },
};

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

export const sketchUrl = (file: string): string => `/sketches/${file}`;

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadSketchImage(file: string): Promise<HTMLImageElement> {
  let p = imageCache.get(file);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = sketchUrl(file);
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

/** Opens a new page with this sketch, ready for tapping colours into it. */
export async function openSketch(sketch: Sketch): Promise<void> {
  const picture = createPicture(useApp.getState().label);
  await placeSketch(picture.lines, sketch);
  picture.sketch = sketch.id;
  picture.engine.ink = INKS[2];
  picture.engine.tool = "fill";
  useApp.getState().setPicture(picture);
  go("draw");
}
