import { PaintEngine } from "../core/paintEngine.ts";
import { fillInWorker } from "../core/fillClient.ts";
import type { PhotoLook } from "../core/photoLooks.ts";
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
  engine: PaintEngine;
  /** Set by the camera screen; the default photo look is used when omitted. */
  photoLook?: PhotoLook;
  /** Cropped grey/colour photo kept with the drawing so looks can be recalculated at another printer resolution. */
  photoSource?: HTMLCanvasElement;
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

export function createPicture(label: Label = DEFAULT_LABEL, orientation: Orientation = currentOrientation()): Picture {
  const geom = geometryFor(label, orientation);
  const { pageW: width, pageH: height } = geom;
  const photo = canvas(width, height);
  const paint = canvas(width, height);
  const live = canvas(width, height);
  const lines = canvas(width, height);
  const engine = new PaintEngine({ paint, lines, live });
  engine.runFill = fillInWorker();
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
    engine,
  };
}

export function canvasHasPixels(c: HTMLCanvasElement): boolean {
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true;
  return false;
}

/** True when there is no paint, line art or photo on the page yet. */
export function isPictureEmpty(picture: Picture): boolean {
  return !canvasHasPixels(picture.paint) && !canvasHasPixels(picture.lines) && !canvasHasPixels(picture.photo);
}

export function layerCanvases(picture: Picture): [string, HTMLCanvasElement][] {
  return [
    ["photo", picture.photo],
    ["paint", picture.paint],
    ["live", picture.live],
    ["lines", picture.lines],
  ];
}
