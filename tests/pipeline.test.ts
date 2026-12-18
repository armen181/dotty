import { describe, expect, it } from "vitest";
import { INKS } from "../src/core/inks.ts";
import { bitmapToRgba, coverage, placeOn, renderLabel, rotateCw, shift, trimEdges, type Rgba } from "../src/core/printPipeline.ts";
import { fillRegion, nearestFree } from "../src/core/floodFill.ts";
import { photoToBits } from "../src/core/photoLooks.ts";

const blank = (width: number, height: number): Rgba => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
const rect = (a: Rgba, id: number, x0: number, y0: number, w: number, h: number) => {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) a.data.set([...INKS[id - 1].rgb, 255], (y * a.width + x) * 4);
};

describe("renderLabel", () => {
  it("prints nothing for an empty page", () => {
    expect(coverage(renderLabel({ paint: blank(1152, 720), width: 384, height: 240, dpmm: 8 }))).toBe(0);
  });
  it("prints thin strokes solid in every colour", () => {
    for (const k of INKS) {
      const a = blank(1152, 720);
      rect(a, k.id, 300, 300, 400, 12); // 0.5 mm
      const b = renderLabel({ paint: a, width: 384, height: 240, dpmm: 8 });
      for (let x = 105; x < 230; x++) expect(b.bits[101 * 384 + x], k.key).toBe(1);
    }
  });
  it("gives every crayon a different print pattern", () => {
    const seen = new Set<string>();
    for (const k of INKS) {
      const a = blank(1152, 720);
      rect(a, k.id, 0, 0, 1152, 720);
      const b = renderLabel({ paint: a, width: 384, height: 240, dpmm: 8 });
      seen.add(Array.from({ length: 48 }, (_, y) => b.bits.slice((96 + y) * 384 + 96, (96 + y) * 384 + 144).join("")).join("|"));
    }
    expect(seen.size).toBe(INKS.length);
  });
  it("also works at 300 dpi sizes that are not a whole fraction of the page", () => {
    const a = blank(1152, 720);
    rect(a, 1, 576, 0, 576, 720);
    const b = renderLabel({ paint: a, width: 560, height: 354, dpmm: 11.81 });
    expect(b.bits[100 * 560 + 270]).toBe(0);
    expect(b.bits[100 * 560 + 290]).toBe(1);
  });
  it("rotates clockwise and only ever emits pure black and white", () => {
    const b = rotateCw({ width: 2, height: 3, bits: Uint8Array.from([1, 0, 0, 0, 0, 0]) });
    expect([b.width, b.height, ...b.bits]).toEqual([3, 2, 0, 0, 1, 0, 0, 0]);
    expect([...new Set(bitmapToRgba(b).data)].sort()).toEqual([0, 255]);
  });
});

describe("label finishing", () => {
  const full = (width: number, height: number) => ({ width, height, bits: new Uint8Array(width * height).fill(1) });
  it("keeps the margin free and cuts round labels to a circle", () => {
    const b = trimEdges(full(40, 40), 4);
    expect([b.bits[3 * 40 + 20], b.bits[4 * 40 + 4]]).toEqual([0, 1]);
    expect(trimEdges(full(40, 40), 4, true).bits[5 * 40 + 5]).toBe(0);
    expect(trimEdges(full(40, 40), 4, true).bits[20 * 40 + 20]).toBe(1);
  });
  it("centres a picture on a bigger label and shifts for the printer", () => {
    const b = placeOn(full(4, 2), 10, 6);
    expect([...b.bits.slice(2 * 10, 3 * 10)]).toEqual([0, 0, 0, 1, 1, 1, 1, 0, 0, 0]);
    expect(b.bits.reduce((a, v) => a + v, 0)).toBe(8);
    expect([...shift(b, 2, 0).bits.slice(20, 30)]).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 0]);
  });
});

describe("fillRegion", () => {
  const S = 400;
  const ring = (gapPx: number) => {
    const wall = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const d = Math.hypot(x - 200, y - 200);
      if (d > 120 && d < 136 && !(x > 200 && Math.abs(y - 200) < gapPx / 2)) wall[y * S + x] = 1;
    }
    return wall;
  };
  it("does not leak through a gap in the outline", () => {
    const m = fillRegion(ring(50), S, S, 200, 200, 36)!;
    expect(m[200 * S + 100]).toBe(1);
    expect(m[10 * S + 10]).toBe(0);
  });
  it("still leaks when gap closing is off, which proves the test is real", () => {
    expect(fillRegion(ring(50), S, S, 200, 200, 0)![10 * S + 10]).toBe(1);
  });
  it("returns null when the tap hits a line", () => {
    expect(fillRegion(ring(0), S, S, 200 - 128, 200, 36)).toBeNull();
  });
  it("finds the free spot beside a tapped line", () => {
    expect(nearestFree(ring(0), S, S, 200 - 121, 200, 24)).toEqual([80, 200]);
    expect(nearestFree(new Uint8Array(S * S).fill(1), S, S, 200, 200, 24)).toBeNull();
  });
});

describe("photoToBits", () => {
  it("keeps white white, black black and grey in between for the photo look", () => {
    const a = blank(96, 60);
    for (let y = 0; y < 60; y++) for (let x = 0; x < 96; x++) { const v = x < 32 ? 255 : x < 64 ? 128 : 0; a.data.set([v, v, v, 255], (y * 96 + x) * 4); }
    const b = photoToBits(a, "photo", 8);
    const share = (x0: number) => { let n = 0; for (let y = 10; y < 50; y++) for (let x = x0 + 8; x < x0 + 24; x++) n += b[y * 96 + x]; return n / 640; };
    expect(share(0)).toBeLessThan(0.02);
    expect(share(32)).toBeGreaterThan(0.15);
    expect(share(32)).toBeLessThan(0.65);
    expect(share(64)).toBeGreaterThan(0.98);
  });
});

describe("renderLabel with text", () => {
  const W = 1152, H = 720, DW = 384, DH = 240;
  const black = (a: Rgba, x0: number, y0: number, w: number, h: number) => rect(a, 1, x0, y0, w, h);

  it("text clears photo dots around the letters", () => {
    const text = blank(W, H), clear = blank(W, H);
    black(text, 396, 348, 360, 24);
    black(clear, 384, 336, 384, 48);
    const photoBits = new Uint8Array(DW * DH).fill(1);
    const b = renderLabel({ paint: blank(W, H), text, clear, photoBits, width: DW, height: DH, dpmm: 8 });
    for (let x = 140; x < 245; x++) {
      expect(b.bits[118 * DW + x], `letter at ${x}`).toBe(1);
      expect(b.bits[113 * DW + x], `ring above at ${x}`).toBe(0);
      expect(b.bits[126 * DW + x], `ring below at ${x}`).toBe(0);
    }
    expect(b.bits[10 * DW + 10]).toBe(1);
    expect(b.bits[200 * DW + 300]).toBe(1);
  });

  it("coloured text prints its crayon tile with a black rim", () => {
    const text = blank(W, H);
    rect(text, 2, 426, 210, 300, 300);
    const b = renderLabel({ paint: blank(W, H), text, width: DW, height: DH, dpmm: 8 });
    const tile = INKS[1].tile;
    for (let y = 100; y < 140; y++) for (let x = 170; x < 214; x++) {
      expect(b.bits[y * DW + x], `${x},${y}`).toBe(tile[y % tile.length][x % tile[0].length] === "#" ? 1 : 0);
    }
    for (let y = 80; y < 160; y++) expect(b.bits[y * DW + 142], `rim at row ${y}`).toBe(1);
  });

  it("clear removes paint under it", () => {
    const paint = blank(W, H);
    rect(paint, 7, 0, 0, W, H);
    const clear = blank(W, H);
    black(clear, 300, 300, 300, 120);
    const b = renderLabel({ paint, clear, width: DW, height: DH, dpmm: 8 });
    for (let y = 106; y < 134; y++) for (let x = 106; x < 194; x++) expect(b.bits[y * DW + x], `${x},${y}`).toBe(0);
  });

  it("no text input changes nothing", () => {
    const paint = blank(W, H);
    rect(paint, 5, 100, 100, 600, 300);
    const lines = blank(W, H);
    black(lines, 0, 360, W, 9);
    const photoBits = new Uint8Array(DW * DH).map((_, i) => i % 3 === 0 ? 1 : 0);
    const before = renderLabel({ paint, lines, photoBits, width: DW, height: DH, dpmm: 8 });
    const after = renderLabel({ paint, lines, photoBits, text: undefined, clear: undefined, width: DW, height: DH, dpmm: 8 });
    expect(Array.from(after.bits)).toEqual(Array.from(before.bits));
  });
});
