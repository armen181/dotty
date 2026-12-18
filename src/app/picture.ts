import { PaintEngine, type RunFill } from "../core/paintEngine.ts";
import { fillInWorker } from "../core/fillClient.ts";
import type { PhotoLook } from "../core/photoLooks.ts";
import type { TextBox } from "../core/textLayout.ts";
import { DEFAULT_LABEL, geometryFor, type Label, type Orientation } from "./label.ts";

export type Picture = {
  id: string;
  width: number;
  height: number;
  label: Label;
  orientation: Orientation;
  photo: HTMLCanvasElement;
  paint: HTMLCanvasElement;
  live: HTMLCanvasElement;
  lines: HTMLCanvasElement;
  /** Text boxes, drawn from `texts` (texts.ts). On top of everything. */
  text: HTMLCanvasElement;
  texts: TextBox[];
  engine: PaintEngine;
  /** Set by the camera screen; the default photo look is used when omitted. */
  photoLook?: PhotoLook;
  /** Cropped grey/colour photo kept with the drawing so looks can be recalculated at another printer resolution. */
  photoSource?: HTMLCanvasElement;
  /** The ready-made sketch on this page, if there is one. */
  sketch?: string;
  createdAt?: number;
  updatedAt?: number;
  printed?: number;
};

function canvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

export function currentOrientation(): Orientation {
  const sideways = typeof window !== "undefined" && window.innerWidth > window.innerHeight;
  return sideways ? "sideways" : "upright";
}

let nextId = 1;

/** One fill worker for the whole app. One per picture would pile up and never stop. */
let sharedFill: RunFill | undefined;

export function createPicture(label: Label = DEFAULT_LABEL, orientation: Orientation = currentOrientation()): Picture {
  const geom = geometryFor(label, orientation);
  const { pageW: width, pageH: height } = geom;
  const photo = canvas(width, height);
  const paint = canvas(width, height);
  const live = canvas(width, height);
  const lines = canvas(width, height);
  const text = canvas(width, height);
  const engine = new PaintEngine({ paint, lines, live });
  engine.runFill = sharedFill ??= fillInWorker();
  return {
    id: `pic-${Date.now()}-${nextId++}`,
    width,
    height,
    label: { ...label },
    orientation,
    photo,
    paint,
    live,
    lines,
    text,
    texts: [],
    engine,
  };
}

export function canvasHasPixels(c: HTMLCanvasElement): boolean {
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
  return false;
}

/** The drawing as the child sees it: white paper, photo, paint and outlines. */
export function colourCanvas(picture: Picture, width = picture.width, height = picture.height): HTMLCanvasElement {
  const c = canvas(width, height);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  for (const layer of [picture.photo, picture.paint, picture.lines, picture.text]) ctx.drawImage(layer, 0, 0, width, height);
  return c;
}

/** True when there is no paint, line art, photo or words on the page yet. */
export function isPictureEmpty(picture: Picture): boolean {
  return (
    !picture.texts.some((b) => b.text.trim()) &&
    !canvasHasPixels(picture.paint) &&
    !canvasHasPixels(picture.lines) &&
    !canvasHasPixels(picture.photo)
  );
}

export function layerCanvases(picture: Picture): [string, HTMLCanvasElement][] {
  return [
    ["photo", picture.photo],
    ["paint", picture.paint],
    ["live", picture.live],
    ["lines", picture.lines],
    ["text", picture.text],
  ];
}
