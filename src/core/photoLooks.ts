import type { Rgba } from "./printPipeline.ts";

export type PhotoLook = "photo" | "comic" | "colourIn";

export function toGray({ data, width, height }: Rgba): Float32Array {
  const g = new Float32Array(width * height);
  for (let p = 0, i = 0; p < g.length; p++, i += 4) g[p] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  return g;
}

/** Stretch 2nd..98th percentile to 0..255, then lift mid-tones: thermal dots spread and print darker than on screen. */
export function autoLevels(g: Float32Array, gamma = 0.75): Float32Array {
  const hist = new Uint32Array(256);
  for (const v of g) hist[Math.max(0, Math.min(255, Math.round(v)))]++;
  const cut = g.length * 0.02;
  let lo = 0, hi = 255;
  for (let s = 0; lo < 255 && (s += hist[lo]) < cut; lo++);
  for (let s = 0; hi > 0 && (s += hist[hi]) < cut; hi--);
  const span = Math.max(32, hi - lo);
  return g.map((v) => 255 * Math.pow(Math.max(0, Math.min(1, (v - lo) / span)), gamma));
}

export function blur(g: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const pass = (src: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) {
          const xx = Math.max(0, Math.min(w - 1, x + i * dx)), yy = Math.max(0, Math.min(h - 1, y + i * dy));
          acc += src[yy * w + xx] * k[i + r];
        }
        out[y * w + x] = acc / sum;
      }
    }
    return out;
  };
  return pass(pass(g, 1, 0), 0, 1);
}

/** Atkinson error diffusion, 1 = black. Drops 2/8 of the error on purpose: clean whites, crisp darks. */
export function atkinson(gray: Float32Array, w: number, h: number): Uint8Array {
  const g = Float32Array.from(gray), bits = new Uint8Array(w * h);
  const spread = [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, v = g[p] < 128 ? 0 : 255, e = (g[p] - v) / 8;
      bits[p] = v ? 0 : 1;
      for (const [dx, dy] of spread) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < w && ny < h) g[ny * w + nx] += e;
      }
    }
  }
  return bits;
}

/** Difference-of-Gaussians edges, 1 = line. `weight` scales line thickness with printer resolution. */
export function edges(g: Float32Array, w: number, h: number, weight: number, threshold: number, minSpeck: number): Uint8Array {
  const a = blur(g, w, h, 1.0 * weight), b = blur(g, w, h, 1.6 * weight);
  const raw = new Uint8Array(w * h);
  for (let p = 0; p < raw.length; p++) raw[p] = b[p] - a[p] > threshold ? 1 : 0;
  return dropSpecks(raw, w, h, Math.round(minSpeck * weight * weight));
}

/** Remove connected groups smaller than `min` dots. */
export function dropSpecks(bits: Uint8Array, w: number, h: number, min: number): Uint8Array {
  const seen = new Uint8Array(bits.length), out = Uint8Array.from(bits);
  for (let s = 0; s < bits.length; s++) {
    if (!bits[s] || seen[s]) continue;
    const group = [s];
    seen[s] = 1;
    for (let i = 0; i < group.length; i++) {
      const x = group[i] % w, y = (group[i] / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, n = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[n] || !bits[n]) continue;
          seen[n] = 1;
          group.push(n);
        }
      }
    }
    if (group.length < min) for (const p of group) out[p] = 0;
  }
  return out;
}

/**
 * Photo -> print dots. `src` must already be cropped and scaled to print dots.
 * "colourIn" returns only outlines: put those on the LINE layer so the child can paint between them.
 */
export function photoToBits(src: Rgba, look: PhotoLook, dpmm: number): Uint8Array {
  const { width: w, height: h } = src;
  const weight = dpmm / 8;
  const g = autoLevels(toGray(src));
  if (look === "photo") {
    const soft = blur(g, w, h, 1.2 * weight);
    return atkinson(g.map((v, p) => v + 0.6 * (v - soft[p])), w, h);
  }
  if (look === "colourIn") return edges(blur(g, w, h, 0.8 * weight), w, h, weight * 1.2, 2.5, 40);
  const line = edges(g, w, h, weight, 5, 14);
  const flat = blur(g, w, h, 1.5 * weight);
  const cell = 6 * weight;
  return line.map((on, p) => {
    if (on) return 1;
    const v = flat[p];
    if (v > 170) return 0;
    if (v < 45) return 1;
    const x = p % w, y = (p / w) | 0;
    const u = (((x + y) / Math.SQRT2) % cell) - cell / 2;
    const t = ((((x - y) / Math.SQRT2) % cell) + cell) % cell - cell / 2;
    return Math.hypot(u, t) < cell * (v < 105 ? 0.42 : 0.26) ? 1 : 0;
  });
}
