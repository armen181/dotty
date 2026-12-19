import { photoToBits, type PhotoLook } from "../core/photoLooks.ts";
import type { Rgba } from "../core/printPipeline.ts";
import { geometryFor, type Label, type Orientation } from "./label.ts";
import { canvasRgba } from "./previewDom.ts";
import type { Picture } from "./picture.ts";

/** Crop the centre of a video frame or image to the target ratio, optional mirror, at page-dot size. */
export function cropToDots(
  source: CanvasImageSource,
  sourceW: number,
  sourceH: number,
  targetW: number,
  targetH: number,
  mirror: boolean,
): HTMLCanvasElement {
  const targetAspect = targetW / targetH;
  const sourceAspect = sourceW / sourceH;
  let sw = sourceW;
  let sh = sourceH;
  if (sourceAspect > targetAspect) sw = sourceH * targetAspect;
  else sh = sourceW / targetAspect;
  const sx = (sourceW - sw) / 2;
  const sy = (sourceH - sh) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (mirror) {
    ctx.translate(targetW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return canvas;
}

export function averageBrightness(canvas: HTMLCanvasElement): number {
  const small = document.createElement("canvas");
  small.width = 32;
  small.height = 32;
  const ctx = small.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, 32, 32);
  const d = ctx.getImageData(0, 0, 32, 32).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  }
  return sum / (32 * 32);
}

/** A picked picture, scaled down to at most 2048 px on its long side. Rejects files the browser cannot read. */
export async function loadImageFile(file: File): Promise<{ source: HTMLCanvasElement; dark: boolean }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image load failed"));
      el.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("empty image");
    const canvas = document.createElement("canvas");
    const maxSide = 2048;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { source: canvas, dark: averageBrightness(canvas) < 60 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function lookBitsFor(
  source: HTMLCanvasElement,
  look: PhotoLook,
  width: number,
  height: number,
  dpmm: number,
): Uint8Array {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return photoToBits(canvasRgba(c), look, dpmm);
}

export function bitsCanvas(bits: Uint8Array, width: number, height: number, transparent = false): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  for (let p = 0; p < bits.length; p++) {
    const i = p * 4;
    if (bits[p]) {
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 0;
      image.data[i + 3] = 255;
    } else if (!transparent) {
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

/** Put the chosen camera look into a fresh picture and make the brush active. */
export function applyPhotoLook(
  picture: Picture,
  source: HTMLCanvasElement,
  look: PhotoLook,
): void {
  picture.photoSource = source;
  picture.photoLook = look;
  const geom = geometryFor(picture.label, picture.orientation, 8, 384);
  const bits = lookBitsFor(source, look, geom.dotsW, geom.dotsH, 8);

  if (look === "colourIn") {
    const small = bitsCanvas(bits, geom.dotsW, geom.dotsH, true);
    const ctx = picture.lines.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, picture.width, picture.height);
    picture.engine.maxFillShare = 1;
  } else {
    const small = bitsCanvas(bits, geom.dotsW, geom.dotsH, false);
    const ctx = picture.photo.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, picture.width, picture.height);
    ctx.drawImage(small, 0, 0, picture.width, picture.height);
    picture.engine.maxFillShare = 0.5;
  }
  picture.engine.tool = "brush";
  picture.engine.brush = "crayon";
}

export function captureForOrientation(
  label: Label,
  orientation: Orientation,
  dpmm: number,
  headDots: number,
): { width: number; height: number } {
  const geom = geometryFor(label, orientation, dpmm, headDots);
  return { width: geom.dotsW, height: geom.dotsH };
}

export type { Rgba };
