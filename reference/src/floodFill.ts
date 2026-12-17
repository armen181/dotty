/**
 * Leak-proof tap-to-fill.
 * `wall[p] = 1` where line art or a stroke of another colour blocks paint. Openings narrower than about 2 * gap
 * pixels count as closed. `under[p] = 1` marks wall pixels that paint may creep beneath (the line art), which hides
 * white slivers next to soft line edges. Returns 1 = paint this pixel, or null when the tap landed on a wall.
 */
export function fillRegion(
  wall: Uint8Array,
  w: number,
  h: number,
  sx: number,
  sy: number,
  gap: number,
  under?: Uint8Array,
): Uint8Array | null {
  const seed = sy * w + sx;
  if (wall[seed]) return null;
  const dist = distanceToWall(wall, w, h);
  // A narrow spot cannot use the full radius: shrink it until the tapped point lies in free space.
  const r = Math.min(gap, Math.max(0, dist[seed] - 1));
  const out = spread(w, h, seed, (p) => dist[p] > r);
  // Grow the core back to the lines. Alternating 4- and 8-neighbour steps grows an octagon, close to a circle.
  grow(out, w, h, Math.ceil(r) + 1, (n) => !wall[n]);
  fillPockets(out, wall, w, h, r * r * 3);
  if (under) grow(out, w, h, 4, (n) => under[n] === 1);
  return out;
}

/** Nearest pixel without a wall, at most `reach` pixels away: a tap on an outline means the area beside it. */
export function nearestFree(wall: Uint8Array, w: number, h: number, sx: number, sy: number, reach: number): [number, number] | null {
  let best: [number, number] | null = null, bestD = reach * reach + 1;
  for (let y = Math.max(0, sy - reach); y <= Math.min(h - 1, sy + reach); y++) {
    for (let x = Math.max(0, sx - reach); x <= Math.min(w - 1, sx + reach); x++) {
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bestD && !wall[y * w + x]) {
        bestD = d;
        best = [x, y];
      }
    }
  }
  return best;
}

function grow(out: Uint8Array, w: number, h: number, steps: number, free: (p: number) => boolean): void {
  let ring: number[] = [];
  for (let p = 0; p < out.length; p++) if (out[p]) ring.push(p);
  for (let step = 0; step < steps; step++) {
    const next: number[] = [];
    for (const p of ring) {
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx && dy && step % 2 === 0) continue;
          const nx = x + dx, ny = y + dy, n = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || out[n] || !free(n)) continue;
          out[n] = 1;
          next.push(n);
        }
      }
    }
    ring = next;
  }
}

/** Corners the rounded core could not reach are left as small enclosed leftovers: paint those that touch the fill. */
function fillPockets(out: Uint8Array, wall: Uint8Array, w: number, h: number, maxArea: number): void {
  const seen = new Uint8Array(out.length);
  for (let s = 0; s < out.length; s++) {
    if (seen[s] || out[s] || wall[s]) continue;
    const group = [s];
    let touches = false;
    seen[s] = 1;
    for (let i = 0; i < group.length; i++) {
      const p = group[i], x = p % w;
      const visit = (n: number) => {
        if (out[n]) touches = true;
        else if (!seen[n] && !wall[n]) {
          seen[n] = 1;
          group.push(n);
        }
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < w * (h - 1)) visit(p + w);
    }
    if (touches && group.length <= maxArea) for (const p of group) out[p] = 1;
  }
}

function spread(w: number, h: number, seed: number, free: (p: number) => boolean): Uint8Array {
  const out = new Uint8Array(w * h), stack = new Int32Array(w * h);
  let top = 0;
  stack[top++] = seed;
  out[seed] = 1;
  while (top) {
    const p = stack[--top], x = p % w;
    const visit = (n: number) => {
      if (!out[n] && free(n)) {
        out[n] = 1;
        stack[top++] = n;
      }
    };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
  return out;
}

/** Two-pass 3-4 chamfer distance (in pixels) to the nearest wall. */
function distanceToWall(wall: Uint8Array, w: number, h: number): Float32Array {
  const FAR = 1e6;
  const d = new Float32Array(w * h).fill(FAR);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? FAR : d[y * w + x]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      d[p] = wall[p] ? 0 : Math.min(at(x - 1, y) + 3, at(x, y - 1) + 3, at(x - 1, y - 1) + 4, at(x + 1, y - 1) + 4);
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x;
      d[p] = Math.min(d[p], at(x + 1, y) + 3, at(x, y + 1) + 3, at(x + 1, y + 1) + 4, at(x - 1, y + 1) + 4);
    }
  }
  return d.map((v) => v / 3);
}
