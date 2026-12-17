import { fillRegion } from "../core/floodFill.ts";
import type { Rgba } from "../core/printPipeline.ts";

/** Lighter than this in every channel counts as paper. */
const PAPER = 238;

/**
 * Cuts a drawing out of its white page, like a real sticker: the paper around it goes, white inside the outline
 * stays, and a white rim follows the shape. Gaps in an outline up to twice `gap` wide count as closed.
 * Returns null for an empty page.
 */
export function cutOut({ width, height, data }: Rgba, { rim = 5, gap = 4 } = {}): Rgba | null {
  const pad = rim + gap + 2, w = width + 2 * pad, h = height + 2 * pad;
  const ink = new Uint8Array(w * h);
  let any = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 40 || (data[i] >= PAPER && data[i + 1] >= PAPER && data[i + 2] >= PAPER)) continue;
      ink[(y + pad) * w + x + pad] = 1;
      any = true;
    }
  }
  if (!any) return null;

  const around = fillRegion(ink, w, h, 0, 0, gap, ink);
  const keep = new Uint8Array(w * h);
  for (let p = 0; p < keep.length; p++) keep[p] = ink[p] || !around?.[p] ? 1 : 0;

  // Rim: everything within `rim` pixels of the shape. Also finds the box to crop to.
  const solid = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!keep[y * w + x]) continue;
      // Only edge pixels can add something new.
      const edge = !keep[y * w + x - 1] || !keep[y * w + x + 1] || !keep[(y - 1) * w + x] || !keep[(y + 1) * w + x];
      if (!edge) {
        solid[y * w + x] = 1;
        continue;
      }
      for (let dy = -rim; dy <= rim; dy++) {
        const reach = Math.floor(Math.sqrt(rim * rim - dy * dy));
        solid.fill(1, (y + dy) * w + x - reach, (y + dy) * w + x + reach + 1);
      }
      x0 = Math.min(x0, x - rim); x1 = Math.max(x1, x + rim + 1);
      y0 = Math.min(y0, y - rim); y1 = Math.max(y1, y + rim + 1);
    }
  }

  const out = new Uint8ClampedArray((x1 - x0) * (y1 - y0) * 4);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = y * w + x, o = ((y - y0) * (x1 - x0) + x - x0) * 4;
      if (!solid[p]) continue;
      const px = x - pad, py = y - pad;
      if (keep[p] && px >= 0 && py >= 0 && px < width && py < height) out.set(data.subarray((py * width + px) * 4, (py * width + px) * 4 + 3), o);
      else out.fill(255, o, o + 3);
      out[o + 3] = 255;
    }
  }
  return { width: x1 - x0, height: y1 - y0, data: out };
}
