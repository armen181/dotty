import { INKS, INK_BY_ID } from "./inks.ts";

/** Same shape as the DOM ImageData, so this file also runs in Node tests and in a Worker. */
export type Rgba = { width: number; height: number; data: Uint8ClampedArray };
/** One byte per dot: 1 = burn (black), 0 = paper. Row-major. Single source of truth for preview AND print. */
export type Bitmap1 = { width: number; height: number; bits: Uint8Array };

const PAPER = 0;
const BLACK = 1;

/** Nearest crayon for every source pixel. Pixels with alpha < 128 are paper. */
export function classify(src: Rgba): Uint8Array {
  const { width, height, data } = src;
  const out = new Uint8Array(width * height);
  const cache = new Map<number, number>();
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = (r << 16) | (g << 8) | b;
    let id = cache.get(key);
    if (id === undefined) {
      let best = Infinity;
      id = BLACK;
      for (const ink of INKS) {
        const dr = r - ink.rgb[0], dg = g - ink.rgb[1], db = b - ink.rgb[2];
        const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
        if (d < best) {
          best = d;
          id = ink.id;
        }
      }
      cache.set(key, id);
    }
    out[p] = id;
  }
  return out;
}

/** Shrink a class map to print dots by vote. Black and "any ink" win from 40 % so thin lines survive. */
export function shrinkClasses(src: Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8Array {
  const out = new Uint8Array(dw * dh);
  const votes = new Uint16Array(INKS.length + 1);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor((y * sh) / dh), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / dh));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor((x * sw) / dw), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / dw));
      votes.fill(0);
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) votes[src[yy * sw + xx]]++;
      const total = (y1 - y0) * (x1 - x0);
      if (total - votes[PAPER] < total * 0.4) continue;
      let win = BLACK;
      if (votes[BLACK] < total * 0.4) for (let k = 2; k < votes.length; k++) if (votes[k] > votes[win]) win = k;
      out[y * dw + x] = win;
    }
  }
  return out;
}

/** Fill each ink with its tile and give every coloured area a black rim, so thin strokes print solid. */
export function inkToBits(cls: Uint8Array, w: number, h: number, rim: number): Uint8Array {
  const bits = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = cls[y * w + x];
      if (c === PAPER) continue;
      let on = c === BLACK;
      for (let dy = -rim; !on && dy <= rim; dy++) {
        for (let dx = -rim; !on && dx <= rim; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || dx * dx + dy * dy > rim * rim) continue;
          const n = cls[ny * w + nx];
          if (n === PAPER) on = true;
          else if (n !== c && Math.abs(dx) + Math.abs(dy) === 1) on = true;
        }
      }
      if (!on) {
        const tile = INK_BY_ID.get(c)!.tile;
        const row = tile[y % tile.length];
        on = row[x % row.length] === "#";
      }
      bits[y * w + x] = on ? 1 : 0;
    }
  }
  return bits;
}

export type LabelRender = {
  paint: Rgba;
  lines?: Rgba;
  /** Letters of the text boxes (textLayout drawTexts "letters"). Same size as paint. */
  text?: Rgba;
  /** Letters plus their white edge (drawTexts "clear"): paper there, so no paint, outline or photo dot touches the words. */
  clear?: Rgba;
  /** From photoToBits(), already at width x height. */
  photoBits?: Uint8Array;
  /** Print dots, in the orientation the child drew in. */
  width: number;
  height: number;
  /** 8 for 203 dpi printers, 11.81 for 300 dpi printers. */
  dpmm: number;
};

/** Paint + line art + text + photo -> the exact dots. */
export function renderLabel({ paint, lines, text, clear, photoBits, width, height, dpmm }: LabelRender): Bitmap1 {
  const cls = classify(paint);
  if (lines) for (let p = 0, a = 3; p < cls.length; p++, a += 4) if (lines.data[a] >= 128) cls[p] = BLACK;
  let cleared: Uint8Array | undefined;
  if (clear) {
    cleared = new Uint8Array(cls.length);
    for (let p = 0, a = 3; p < cls.length; p++, a += 4) {
      if (clear.data[a] < 128) continue;
      cls[p] = PAPER;
      cleared[p] = 1;
    }
  }
  if (text) {
    const letters = classify(text);
    for (let p = 0; p < cls.length; p++) if (letters[p] !== PAPER) cls[p] = letters[p];
  }
  const small = shrinkClasses(cls, paint.width, paint.height, width, height);
  const bits = inkToBits(small, width, height, dpmm > 10 ? 3 : 2);
  const keepClear = cleared && shrinkMask(cleared, paint.width, paint.height, width, height);
  if (photoBits) for (let p = 0; p < bits.length; p++) if (small[p] === PAPER && !keepClear?.[p]) bits[p] = photoBits[p];
  return { width, height, bits };
}

/** Shrink a 0/1 mask to print dots: a dot is set when at least half of its pixels are. */
function shrinkMask(src: Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8Array {
  const out = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor((y * sh) / dh), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / dh));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor((x * sw) / dw), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / dw));
      let n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) n += src[yy * sw + xx];
      if (n * 2 >= (y1 - y0) * (x1 - x0)) out[y * dw + x] = 1;
    }
  }
  return out;
}

/** Keep `margin` dots free at every edge, and everything outside the circle on round labels. Do this before the preview. */
export function trimEdges({ width: w, height: h, bits }: Bitmap1, margin: number, round = false): Bitmap1 {
  const out = Uint8Array.from(bits);
  const rx = w / 2 - margin, ry = h / 2 - margin;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const edge = x < margin || y < margin || x >= w - margin || y >= h - margin;
      const outside = round && ((x + 0.5 - w / 2) / rx) ** 2 + ((y + 0.5 - h / 2) / ry) ** 2 > 1;
      if (edge || outside) out[y * w + x] = 0;
    }
  }
  return { width: w, height: h, bits: out };
}

/** Centre a smaller bitmap on a label of another size: for pictures made for a different roll. */
export function placeOn(b: Bitmap1, width: number, height: number): Bitmap1 {
  return blit(b, width, height, Math.round((width - b.width) / 2), Math.round((height - b.height) / 2));
}

/** Printer alignment in dots, right and down. Apply after rotateCw and never to the preview. */
export const shift = (b: Bitmap1, dx: number, dy: number): Bitmap1 => blit(b, b.width, b.height, dx, dy);

function blit(b: Bitmap1, width: number, height: number, ox: number, oy: number): Bitmap1 {
  const out = new Uint8Array(width * height);
  for (let y = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++) {
      const nx = x + ox, ny = y + oy;
      if (nx >= 0 && ny >= 0 && nx < width && ny < height) out[ny * width + nx] = b.bits[y * b.width + x];
    }
  }
  return { width, height, bits: out };
}

/** 90 degrees clockwise: a portrait drawing becomes the landscape label the printer expects. */
export function rotateCw({ width: w, height: h, bits }: Bitmap1): Bitmap1 {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = bits[y * w + x];
  return { width: h, height: w, bits: out };
}

/** Black share of the label, 0..1. */
export const coverage = (b: Bitmap1): number => b.bits.reduce((s, v) => s + v, 0) / b.bits.length;

/** Opaque black/white RGBA. White must be exactly 255,255,255: the encoder burns every other colour. */
export function bitmapToRgba(b: Bitmap1): Rgba {
  const data = new Uint8ClampedArray(b.bits.length * 4);
  for (let p = 0, i = 0; p < b.bits.length; p++, i += 4) {
    data[i] = data[i + 1] = data[i + 2] = b.bits[p] ? 0 : 255;
    data[i + 3] = 255;
  }
  return { width: b.width, height: b.height, data };
}
