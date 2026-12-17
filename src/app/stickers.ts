import { latestPictures, type SavedPicture } from "../storage/pictures.ts";
import { cutOut } from "./cutout.ts";

export type OwnSticker = { id: string; url: string };

/** Object URLs of finished cut-outs, per saved version of a picture. Small pictures, at most a handful in use. */
const ready = new Map<string, string | null>();

async function make(record: SavedPicture): Promise<string | null> {
  const bitmap = await createImageBitmap(record.thumb);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const sticker = cutOut(ctx.getImageData(0, 0, canvas.width, canvas.height));
  if (!sticker) return null;
  canvas.width = sticker.width;
  canvas.height = sticker.height;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(sticker.data), sticker.width, sticker.height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob && URL.createObjectURL(blob);
}

/** The child's newest drawings, cut out like stickers. They live on the home screen. */
export async function ownStickers(count: number): Promise<OwnSticker[]> {
  const out: OwnSticker[] = [];
  for (const record of await latestPictures(count)) {
    const key = `${record.id}:${record.updatedAt}`;
    if (!ready.has(key)) ready.set(key, await make(record).catch(() => null));
    const url = ready.get(key);
    if (url) out.push({ id: record.id, url });
  }
  return out;
}
