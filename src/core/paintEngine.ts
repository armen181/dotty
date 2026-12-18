import { getStroke } from "perfect-freehand";
import { INKS, type Ink } from "./inks.ts";
import { classify } from "./printPipeline.ts";
import { fillRegion, nearestFree } from "./floodFill.ts";

/** Drawing pixels per millimetre of label. 24 = three times a 203 dpi printer. */
export const DOC_PX_PER_MM = 24;

export type Tool = "brush" | "fill" | "sticker" | "eraser" | "text";
export type BrushKind = "crayon" | "marker" | "rainbow" | "stars";
export type Layers = { paint: HTMLCanvasElement; lines: HTMLCanvasElement; live: HTMLCanvasElement };
/** Same arguments as fillRegion. May answer later, for example from a worker. */
export type RunFill = (...job: Required<Parameters<typeof fillRegion>>) => Promise<Uint8Array | null> | Uint8Array | null;
/** What a finished fill replaced, and where the finger was (page pixels). For the spreading-paint effect. */
export type FillPatch = { x: number; y: number; before: ImageData; atX: number; atY: number };
type Patch = { layer: "paint" | "lines"; x: number; y: number; before: ImageData }[];
/** A pixel patch, or a function that puts something else back (text boxes). */
type UndoStep = Patch | (() => void);
type Box = { x0: number; y0: number; x1: number; y1: number };

/** Stroke widths in label millimetres: small, medium (default), large. */
const SIZES_MM = [0.9, 1.8, 3.6] as const;
const STICKER_MM = [9, 14, 20] as const;
const RAINBOW = [2, 3, 4, 5, 7, 8, 9].map((id) => INKS[id - 1]);
/** Openings up to twice this wide count as closed when filling. Measured on the whole sketch set. */
const GAP_MM = 1.5;
/** A tap this close to a free spot counts, even if the finger hit an outline. */
const REACH_MM = 1;
const MAX_UNDO = 20;

export class PaintEngine {
  tool: Tool = "brush";
  brush: BrushKind = "crayon";
  ink: Ink = INKS[1];
  size: 0 | 1 | 2 = 1;
  /** Line-art image for the sticker tool. */
  sticker: CanvasImageSource | null = null;
  /** Largest share of the page one fill may cover. Use 0.5 on photo pages, so a tap cannot paint over the whole photo. */
  maxFillShare = 1;
  /** Replace with fillInWorker() in the app. */
  runFill: RunFill = fillRegion;
  /** Fired after every committed change (autosave, undo button state). */
  onChange: () => void = () => {};
  /** Fired with viewport coordinates. "fill" fires at once, before the area is calculated, so the splash feels instant. */
  onEffect: (kind: "fill" | "sticker" | "blocked", clientX: number, clientY: number) => void = () => {};

  /** Fired right after a fill is on the page. */
  onFilled: (patch: FillPatch) => void = () => {};

  private ctx: Record<keyof Layers, CanvasRenderingContext2D>;
  private points: [number, number, number][] = [];
  private activePointer: number | null = null;
  private filling = false;
  /** Paint layer as it was when the eraser touched down. */
  private beforeErase: ImageData | null = null;
  private lastPenAt = -Infinity;
  private undoStack: UndoStep[] = [];
  private frame = 0;
  private readonly layers: Layers;

  constructor(layers: Layers) {
    this.layers = layers;
    const ctx = (c: HTMLCanvasElement, reads: boolean) => c.getContext("2d", { willReadFrequently: reads })!;
    this.ctx = { paint: ctx(layers.paint, true), lines: ctx(layers.lines, true), live: ctx(layers.live, false) };
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  private get w() {
    return this.layers.paint.width;
  }
  private get h() {
    return this.layers.paint.height;
  }

  /** Bind to the page element that holds the canvases. Returns the unbind function. */
  attach(el: HTMLElement): () => void {
    const stop = new AbortController();
    const on = (type: string, fn: (e: PointerEvent) => void) =>
      el.addEventListener(type, fn as EventListener, { signal: stop.signal, passive: false });
    on("pointerdown", (e) => this.down(e, el));
    on("pointermove", (e) => this.move(e));
    on("pointerup", (e) => this.up(e));
    on("pointercancel", (e) => this.up(e));
    return () => stop.abort();
  }

  private toDoc(e: PointerEvent): [number, number, number] {
    const r = this.layers.live.getBoundingClientRect();
    const pressure = e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5;
    return [((e.clientX - r.left) / r.width) * this.w, ((e.clientY - r.top) / r.height) * this.h, pressure];
  }

  private down(e: PointerEvent, el: HTMLElement) {
    e.preventDefault();
    // Text boxes have their own handles over the page; the engine stays out of the way.
    if (this.tool === "text") return;
    if (e.pointerType === "pen") this.lastPenAt = e.timeStamp;
    // One finger draws. Resting palms and extra fingers are ignored, and touch is ignored while a pen is in use.
    if (this.activePointer !== null || this.filling || (e.pointerType === "touch" && e.timeStamp - this.lastPenAt < 10_000)) return;
    const at = this.toDoc(e);
    this.activePointer = e.pointerId;
    el.setPointerCapture(e.pointerId);
    if (this.tool === "fill") return void this.fillAt(at, e.clientX, e.clientY);
    if (this.tool === "sticker") return this.stampAt(at, e.clientX, e.clientY);
    this.points = [at];
    if (this.tool === "eraser") {
      this.beforeErase = this.ctx.paint.getImageData(0, 0, this.w, this.h);
      this.eraseTo(at, at);
    } else this.redrawLive();
  }

  private move(e: PointerEvent) {
    if (e.pointerId !== this.activePointer || !this.points.length) return;
    // Firefox on Android always returns an empty list, so fall back to the event itself.
    const batch = e.getCoalescedEvents?.() ?? [];
    for (const p of batch.length ? batch : [e]) {
      const at = this.toDoc(p);
      if (this.beforeErase) this.eraseTo(this.points[this.points.length - 1], at);
      this.points.push(at);
    }
    if (this.beforeErase) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.redrawLive());
  }

  private up(e: PointerEvent) {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    if (!this.points.length) return;
    cancelAnimationFrame(this.frame);
    const pad = SIZES_MM[this.size] * DOC_PX_PER_MM * 1.5;
    const xs = this.points.map((p) => p[0]), ys = this.points.map((p) => p[1]);
    const box = { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
    this.remember(box, ["paint"], this.beforeErase);
    if (!this.beforeErase) this.paintStroke(this.ctx.paint);
    this.beforeErase = null;
    this.ctx.live.clearRect(0, 0, this.w, this.h);
    this.points = [];
    this.onChange();
  }

  /** The eraser works on the paint layer directly, so outlines and photo stay visible under the finger. */
  private eraseTo(a: readonly number[], b: readonly number[]) {
    const { paint } = this.ctx;
    paint.save();
    paint.globalCompositeOperation = "destination-out";
    paint.lineCap = "round";
    paint.lineWidth = SIZES_MM[this.size] * DOC_PX_PER_MM * 1.6;
    paint.beginPath();
    paint.moveTo(a[0], a[1]);
    paint.lineTo(b[0] + 0.01, b[1]);
    paint.stroke();
    paint.restore();
  }

  private redrawLive() {
    const { live } = this.ctx;
    live.clearRect(0, 0, this.w, this.h);
    this.paintStroke(live);
  }

  private paintStroke(c: CanvasRenderingContext2D) {
    const size = SIZES_MM[this.size] * DOC_PX_PER_MM;
    if (this.brush === "rainbow") return this.rainbow(c, size);
    if (this.brush === "stars") return this.stars(c, size);
    const marker = this.brush === "marker";
    const outline = getStroke(this.points, {
      size: marker ? size * 1.5 : size,
      thinning: marker ? 0 : 0.35,
      smoothing: 0.6,
      streamline: 0.45,
      simulatePressure: !marker,
    });
    if (!outline.length) return;
    const path = new Path2D();
    outline.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
    c.fillStyle = this.ink.hex;
    c.fill(path);
  }

  private rainbow(c: CanvasRenderingContext2D, size: number) {
    c.lineCap = "round";
    c.lineWidth = size;
    let run = 0;
    for (let i = 0; i < this.points.length; i++) {
      const a = this.points[Math.max(0, i - 1)], b = this.points[i];
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
      c.strokeStyle = RAINBOW[Math.floor(run / (size * 1.5)) % RAINBOW.length].hex;
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0] + 0.01, b[1]);
      c.stroke();
    }
  }

  private stars(c: CanvasRenderingContext2D, size: number) {
    const gap = size * 1.9;
    let due = 0, n = 0;
    c.fillStyle = this.ink.hex;
    for (let i = 0; i < this.points.length; i++) {
      const a = this.points[Math.max(0, i - 1)], b = this.points[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; due <= len; due += gap, n++) {
        const t = len ? due / len : 0;
        star(c, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, size * 0.85, n * 0.7);
      }
      due -= len;
    }
  }

  private async fillAt([x, y]: readonly number[], clientX: number, clientY: number) {
    const { w, h } = this, sx = Math.floor(x), sy = Math.floor(y), ink = this.ink;
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
    const paint = this.ctx.paint.getImageData(0, 0, w, h), lines = this.ctx.lines.getImageData(0, 0, w, h);
    const cls = classify(paint), under = new Uint8Array(w * h), wall = new Uint8Array(w * h);
    for (let p = 0, a = 3; p < under.length; p++, a += 4) under[p] = lines.data[a] > 40 ? 1 : 0;
    const start = nearestFree(under, w, h, sx, sy, REACH_MM * DOC_PX_PER_MM);
    if (!start) return this.onEffect("blocked", clientX, clientY);
    const from = cls[start[1] * w + start[0]];
    for (let p = 0; p < wall.length; p++) wall[p] = under[p] || cls[p] !== from ? 1 : 0;

    this.filling = true;
    this.onEffect("fill", clientX, clientY);
    let mask: Uint8Array | null;
    try {
      mask = await this.runFill(wall, w, h, start[0], start[1], Math.round(GAP_MM * DOC_PX_PER_MM), under);
    } finally {
      this.filling = false;
    }
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    if (mask) {
      for (let p = 0; p < mask.length; p++) {
        if (!mask[p]) continue;
        const px = p % w, py = (p / w) | 0;
        n++;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px + 1); y0 = Math.min(y0, py); y1 = Math.max(y1, py + 1);
        paint.data.set([...ink.rgb, 255], p * 4);
      }
    }
    if (!n || n > this.maxFillShare * w * h) return this.onEffect("blocked", clientX, clientY);
    this.remember({ x0, y0, x1, y1 }, ["paint"]);
    this.ctx.paint.putImageData(paint, 0, 0);
    const top = this.undoStack.at(-1);
    const last = typeof top === "function" ? undefined : top?.[0];
    if (last) this.onFilled({ x: last.x, y: last.y, before: last.before, atX: x, atY: y });
    this.onChange();
  }

  private stampAt([x, y]: readonly number[], clientX: number, clientY: number) {
    if (!this.sticker) return;
    const s = STICKER_MM[this.size] * DOC_PX_PER_MM;
    this.remember({ x0: x - s / 2, y0: y - s / 2, x1: x + s / 2, y1: y + s / 2 }, ["lines"]);
    this.ctx.lines.drawImage(this.sticker, x - s / 2, y - s / 2, s, s);
    this.onEffect("sticker", clientX, clientY);
    this.onChange();
  }

  private remember(b: Box, layers: ("paint" | "lines")[], from: ImageData | null = null) {
    const x = Math.max(0, Math.floor(b.x0)), y = Math.max(0, Math.floor(b.y0));
    const width = Math.min(this.w, Math.ceil(b.x1)) - x, height = Math.min(this.h, Math.ceil(b.y1)) - y;
    if (width <= 0 || height <= 0) return;
    const before = (layer: "paint" | "lines") =>
      from ? crop(from, x, y, width, height) : this.ctx[layer].getImageData(x, y, width, height);
    this.keep(layers.map((layer) => ({ layer, x, y, before: before(layer) })));
  }

  private keep(step: UndoStep) {
    this.undoStack.push(step);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
  }

  /** A change that is not pixels (a text box). `undo` puts it back. Counts towards the same 20 steps. */
  pushUndo(undo: () => void) {
    this.keep(undo);
    this.onChange();
  }

  undo() {
    if (this.filling || this.activePointer !== null) return;
    const step = this.undoStack.pop();
    if (!step) return;
    if (typeof step === "function") step();
    else step.forEach((p) => this.ctx[p.layer].putImageData(p.before, p.x, p.y));
    this.onChange();
  }
}

function crop(src: ImageData, x: number, y: number, width: number, height: number): ImageData {
  const out = new ImageData(width, height);
  for (let row = 0; row < height; row++) {
    const at = ((y + row) * src.width + x) * 4;
    out.data.set(src.data.subarray(at, at + width * 4), row * width * 4);
  }
  return out;
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = turn + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.fill();
}
