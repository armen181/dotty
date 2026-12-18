import { createStore, del, get, set } from "idb-keyval";
import { geometryFor, normaliseLabel, type Label, type Orientation } from "../app/label.ts";
import { applyPhotoLook } from "../app/photo.ts";
import { createPicture, type Picture } from "../app/picture.ts";
import { redrawTextLayer } from "../app/texts.ts";
import type { TextBox } from "../core/textLayout.ts";
import { useApp } from "../app/store.ts";

const store = createStore("dotty-pictures", "pictures");
const INDEX_KEY = "gallery:index";
/** From this number on the gallery asks the child to make room. A drawing is never refused or dropped. */
export const MAX_PICTURES = 60;

export type SavedPhoto = { grey: Blob; look: "photo" | "comic" };

export type SavedPicture = {
  id: string;
  createdAt: number;
  updatedAt: number;
  label: { widthMm: number; heightMm: number; round: boolean };
  page: { widthMm: number; heightMm: number };
  paint: Blob;
  lines: Blob;
  photo?: SavedPhoto;
  thumb: Blob;
  printed: number;
  /** Id of the ready-made sketch, so the sketch screen can show the child's own version. */
  sketch?: string;
  /** Text boxes, kept as words so they stay editable. Older pictures have none. */
  texts?: TextBox[];
};

export type SaveResult =
  | { ok: true; record: SavedPicture; full: boolean }
  | { ok: false };

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("toBlob failed"));
    }, "image/png");
  });
}

function greyCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = source.width;
  c.height = source.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, c.width, c.height);
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

function makeThumb(picture: Picture): HTMLCanvasElement {
  const max = 320;
  const scale = Math.min(1, max / Math.max(picture.width, picture.height));
  const w = Math.max(1, Math.round(picture.width * scale));
  const h = Math.max(1, Math.round(picture.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  if (picture.photoSource && (picture.photoLook === "photo" || picture.photoLook === "comic")) {
    ctx.drawImage(picture.photoSource, 0, 0, w, h);
  }
  ctx.drawImage(picture.paint, 0, 0, w, h);
  ctx.drawImage(picture.lines, 0, 0, w, h);
  ctx.drawImage(picture.text, 0, 0, w, h);
  return c;
}

function findOrientation(label: Label, pageWidthMm: number, pageHeightMm: number): Orientation {
  const upright = geometryFor(label, "upright");
  if (Math.abs(upright.pageW / 24 - pageWidthMm) < 0.01 && Math.abs(upright.pageH / 24 - pageHeightMm) < 0.01) {
    return "upright";
  }
  return "sideways";
}

let askedPersist = false;
let saveQueue: Promise<unknown> = Promise.resolve();
/** Drawings the device had no space for. Kept in memory and tried again with every later save or after a deletion. */
const unsaved = new Map<string, Picture>();

async function readIndex(): Promise<string[]> {
  const raw = await get<string[]>(INDEX_KEY, store).catch(() => undefined);
  return Array.isArray(raw) ? raw : [];
}

async function buildRecord(picture: Picture, existing?: SavedPicture): Promise<SavedPicture> {
  const now = Date.now();
  const createdAt = existing?.createdAt ?? picture.createdAt ?? now;
  const label = { widthMm: picture.label.widthMm, heightMm: picture.label.heightMm, round: picture.label.round };
  const photo =
    picture.photoSource && (picture.photoLook === "photo" || picture.photoLook === "comic")
      ? { grey: await canvasBlob(greyCanvas(picture.photoSource)), look: picture.photoLook }
      : undefined;
  const record: SavedPicture = {
    id: picture.id,
    createdAt,
    updatedAt: now,
    label,
    page: { widthMm: picture.width / 24, heightMm: picture.height / 24 },
    paint: await canvasBlob(picture.paint),
    lines: await canvasBlob(picture.lines),
    thumb: await canvasBlob(makeThumb(picture)),
    printed: picture.printed ?? existing?.printed ?? 0,
  };
  if (photo) record.photo = photo;
  if (picture.sketch) record.sketch = picture.sketch;
  const texts = picture.texts.filter((b) => b.text.trim());
  if (texts.length) record.texts = texts.map((b) => ({ ...b }));
  return record;
}

async function doSavePicture(picture: Picture): Promise<SaveResult> {
  const setGalleryFullNotice = useApp.getState().setGalleryFullNotice;
  const setStorageError = useApp.getState().setStorageError;
  try {
    const index = await readIndex();
    const exists = index.includes(picture.id);
    const existing = exists ? await get<SavedPicture>(`picture:${picture.id}`, store) : undefined;
    const record = await buildRecord(picture, existing);
    // Write the picture first and only then update the list.
    await set(`picture:${record.id}`, record, store);
    const nextIndex = exists ? index : [record.id, ...index];
    await set(INDEX_KEY, nextIndex, store);
    picture.createdAt = record.createdAt;
    picture.updatedAt = record.updatedAt;
    picture.printed = record.printed;
    if (!askedPersist) {
      askedPersist = true;
      void navigator.storage?.persist?.().catch(() => {});
    }
    unsaved.delete(picture.id);
    setStorageError(null);
    const full = nextIndex.length > MAX_PICTURES;
    if (full) setGalleryFullNotice(true);
    return { ok: true, record, full };
  } catch (e) {
    console.warn("saving picture failed", e);
    setStorageError("Storage is full or unavailable; the picture stays in memory.");
    unsaved.set(picture.id, picture);
    return { ok: false };
  }
}

/** Serialises saves so an older write can never overwrite a newer one. */
export function savePicture(picture: Picture): Promise<SaveResult> {
  const run = saveQueue.then(() => doSavePicture(picture));
  saveQueue = run.then(() => retryUnsaved(picture.id)).catch(() => {});
  return run;
}

async function retryUnsaved(except?: string): Promise<void> {
  for (const picture of [...unsaved.values()]) if (picture.id !== except) await doSavePicture(picture);
}

export async function listPictures(): Promise<SavedPicture[]> {
  try {
    const index = await readIndex();
    const records = await Promise.all(index.map((id) => get<SavedPicture>(`picture:${id}`, store)));
    return records
      .filter((r): r is SavedPicture => !!r)
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

/** The newest pictures without loading the whole gallery. The index keeps the newest first. */
export async function latestPictures(count: number): Promise<SavedPicture[]> {
  try {
    await saveQueue; // the picture the child just left may still be on its way to the disk
    const ids = (await readIndex()).slice(0, count);
    const records = await Promise.all(ids.map((id) => get<SavedPicture>(`picture:${id}`, store)));
    return records.filter((r): r is SavedPicture => !!r);
  } catch {
    return [];
  }
}

/** The child's newest own version of each ready-made sketch, as small pictures. */
export async function colouredSketches(): Promise<Map<string, Blob>> {
  const out = new Map<string, Blob>();
  for (const r of await listPictures()) if (r.sketch && !out.has(r.sketch)) out.set(r.sketch, r.thumb);
  return out;
}

export async function deletePicture(id: string): Promise<void> {
  try {
    const index = await readIndex();
    await set(INDEX_KEY, index.filter((x) => x !== id), store);
    await del(`picture:${id}`, store);
    await retryUnsaved();
  } catch (e) {
    console.warn("deleting picture failed", e);
  }
}

export async function markPicturePrinted(id: string, copies: number): Promise<void> {
  try {
    const record = await get<SavedPicture>(`picture:${id}`, store);
    if (!record) return;
    record.printed += copies;
    await set(`picture:${id}`, record, store);
  } catch {
    // saving printed count is best effort
  }
}

async function blobToCanvas(blob: Blob, width: number, height: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  return c;
}

export async function loadPicture(record: SavedPicture): Promise<Picture> {
  const label = normaliseLabel(record.label) ?? {
    id: "custom" as const,
    widthMm: record.label.widthMm,
    heightMm: record.label.heightMm,
    round: false,
  };
  const orientation = findOrientation(label, record.page.widthMm, record.page.heightMm);
  const picture = createPicture(label, orientation);
  picture.id = record.id;
  picture.createdAt = record.createdAt;
  picture.updatedAt = record.updatedAt;
  picture.printed = record.printed;
  picture.sketch = record.sketch;

  const paint = await blobToCanvas(record.paint, picture.width, picture.height);
  picture.paint.getContext("2d")!.drawImage(paint, 0, 0);
  const lines = await blobToCanvas(record.lines, picture.width, picture.height);
  picture.lines.getContext("2d")!.drawImage(lines, 0, 0);

  if (record.photo) {
    const bitmap = await createImageBitmap(record.photo.grey);
    const source = document.createElement("canvas");
    source.width = bitmap.width;
    source.height = bitmap.height;
    source.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    applyPhotoLook(picture, source, record.photo.look);
  }
  if (Array.isArray(record.texts)) picture.texts = record.texts.map((b) => ({ ...b }));
  await redrawTextLayer(picture);
  return picture;
}
