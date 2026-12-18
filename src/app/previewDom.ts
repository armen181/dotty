import {
  rotateCw,
  shift,
  type Bitmap1,
  type Rgba,
} from "../core/printPipeline.ts";
import { photoToBits } from "../core/photoLooks.ts";
import type { Label } from "./label.ts";
import { canvasHasPixels, type Picture } from "./picture.ts";
import { textParts } from "./texts.ts";
import {
  composePreview,
  previewPlanFor,
  type PreviewFit,
  type PreviewPicture,
} from "./previewRender.ts";

export function canvasRgba(c: HTMLCanvasElement): Rgba {
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  return { width: data.width, height: data.height, data: data.data };
}

function scaledPhotoBits(picture: Picture, fit: PreviewFit, dpmm: number): Uint8Array | undefined {
  const look = picture.photoLook;
  if (look === "colourIn") return undefined;
  const source =
    picture.photoSource ?? (canvasHasPixels(picture.photo) ? picture.photo : null);
  if (!source) return undefined;
  const photoCanvas = document.createElement("canvas");
  photoCanvas.width = Math.max(1, fit.width);
  photoCanvas.height = Math.max(1, fit.height);
  const ctx = photoCanvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, photoCanvas.width, photoCanvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, photoCanvas.width, photoCanvas.height);
  return photoToBits(canvasRgba(photoCanvas), look ?? "photo", dpmm);
}

export type PicturePreview = {
  bitmap: Bitmap1;
  geom: ReturnType<typeof previewPlanFor>["geom"];
  fit: PreviewFit;
  paint: Rgba;
  lines: Rgba;
  pictureData: PreviewPicture;
};

/** One source of truth for both the preview screen and the bytes sent to the printer. */
export function composePicturePreview(
  picture: Picture,
  label: Label,
  dpmm = 8,
  headDots = 384,
): PicturePreview {
  const paint = canvasRgba(picture.paint);
  const lines = canvasRgba(picture.lines);
  const pictureData: PreviewPicture = {
    width: picture.width,
    height: picture.height,
    label: picture.label,
    orientation: picture.orientation,
    paint,
    lines,
    ...textParts(picture),
  };
  const plan = previewPlanFor(pictureData, label, dpmm, headDots);
  const photoBits = scaledPhotoBits(picture, plan.fit, dpmm);
  const { bitmap, geom, fit } = composePreview(pictureData, label, dpmm, headDots, photoBits);
  return { bitmap, geom, fit, paint, lines, pictureData };
}

/** Turn and shift the preview Bitmap1 for the printer; never changes the preview itself. */
export function printBitmap(page: Bitmap1, dotsAcross: number, dx = 0, dy = 0): Bitmap1 {
  const turned = page.width === dotsAcross ? page : rotateCw(page);
  return dx || dy ? shift(turned, dx, dy) : turned;
}
