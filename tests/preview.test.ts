import { describe, expect, it } from "vitest";
import { INKS } from "../src/core/inks.ts";
import { coverage, type Rgba } from "../src/core/printPipeline.ts";
import { photoToBits } from "../src/core/photoLooks.ts";
import { LABELS, geometryFor, type Label } from "../src/app/label.ts";
import { composePreview, previewPlanFor, type PreviewPicture } from "../src/app/previewRender.ts";

const byId = (id: string): Label => LABELS.find((l) => l.id === id)!;
const blank = (width: number, height: number): Rgba => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
const fill = (width: number, height: number, rgb: readonly [number, number, number]): Rgba => {
  const a = blank(width, height);
  for (let p = 0; p < width * height; p++) a.data.set([...rgb, 255], p * 4);
  return a;
};

describe("label geometry", () => {
  const table: [string, number, number, number, number, number, number, boolean, boolean][] = [
    // id, uprightW, uprightH, sidewaysW, sidewaysH, dots203W, dots203H, uprightRotated, sidewaysRotated
    ["50x30", 720, 1152, 1152, 720, 384, 240, true, false],
    ["40x30", 720, 960, 960, 720, 320, 240, true, false],
    ["50x50", 1152, 1200, 1152, 1200, 384, 400, false, false],
    ["40x60", 960, 1440, 1440, 960, 320, 480, false, true],
    ["50x80", 1152, 1920, 1920, 1152, 384, 640, false, true],
    ["50round", 1152, 1200, 1152, 1200, 384, 400, false, false],
  ];
  it("matches the page pixel sizes and rotation rules in 4.2", () => {
    for (const [id, uw, uh, sw, sh, dw, dh, ur, sr] of table) {
      const label = byId(id);
      const up = geometryFor(label, "upright", 8, 384);
      const side = geometryFor(label, "sideways", 8, 384);
      expect([up.pageW, up.pageH], id).toEqual([uw, uh]);
      expect([side.pageW, side.pageH], id).toEqual([sw, sh]);
      expect([up.dotsAcross, up.dotsAlong], id).toEqual([dw, dh]);
      expect([side.dotsAcross, side.dotsAlong], id).toEqual([dw, dh]);
      expect(up.rotated, id).toBe(ur);
      expect(side.rotated, id).toBe(sr);
    }
  });
  it("computes 300 dpi dot sizes from the formula", () => {
    const expected: Record<string, [number, number]> = {
      "50x30": [560, 354],
      "40x30": [472, 354],
      "50x50": [560, 590],
      "40x60": [472, 708],
      "50x80": [560, 944],
      "50round": [560, 590],
    };
    for (const label of LABELS) {
      const g = geometryFor(label, "upright", 11.81, 576);
      expect([g.dotsAcross, g.dotsAlong], label.id).toEqual(expected[label.id]);
    }
  });
  it("sets display label aspect and printable margins", () => {
    const g = geometryFor(byId("50x30"), "upright", 8, 384);
    expect([g.displayW, g.displayH, g.pw, g.ph]).toEqual([30, 50, 100, 96]);
    expect([g.dotsW, g.dotsH]).toEqual([240, 384]); // tall preview, not rotated
    const side = geometryFor(byId("50x30"), "sideways", 8, 384);
    expect([side.displayW, side.displayH, side.pw, side.ph]).toEqual([50, 30, 96, 100]);
    expect([side.dotsW, side.dotsH]).toEqual([384, 240]);
    const tall = geometryFor(byId("50x80"), "upright", 8, 384);
    expect([tall.pw, tall.ph]).toEqual([96, 100]);
    expect([tall.dotsW, tall.dotsH]).toEqual([384, 640]);
  });
  it("accepts a custom label up to 50 x 120", () => {
    const custom: Label = { id: "custom", widthMm: 30, heightMm: 40, round: false };
    const g = geometryFor(custom, "upright", 8, 384);
    expect([g.pageW, g.pageH]).toEqual([720, 960]);
    expect([g.dotsAcross, g.dotsAlong]).toEqual([240, 320]);
  });
});

describe("composePreview", () => {
  const pic = (paint: Rgba, width = 720, height = 1152, label = byId("50x30")): PreviewPicture => ({
    width,
    height,
    label,
    orientation: "upright",
    paint,
  });

  it("prints nothing for an empty page on every label", () => {
    for (const label of LABELS) {
      const g = geometryFor(label, "upright", 8, 384);
      const { bitmap } = composePreview(pic(blank(g.pageW, g.pageH), g.pageW, g.pageH, label), label);
      expect(coverage(bitmap), label.id).toBe(0);
      expect([bitmap.width, bitmap.height]).toEqual([g.dotsW, g.dotsH]);
    }
  });

  it("fills a full label but keeps the 1 mm safety margin and round mask white", () => {
    const full = fill(720, 1152, INKS[0].rgb);
    const rect = composePreview(pic(full), byId("50x30"));
    expect(rect.bitmap.width).toBe(240);
    expect(rect.bitmap.height).toBe(384);
    expect(coverage(rect.bitmap)).toBeGreaterThan(0.4);
    for (let x = 0; x < rect.bitmap.width; x++) {
      expect(rect.bitmap.bits[x]).toBe(0);
      expect(rect.bitmap.bits[(rect.bitmap.height - 1) * rect.bitmap.width + x]).toBe(0);
    }
    for (let y = 0; y < rect.bitmap.height; y++) {
      expect(rect.bitmap.bits[y * rect.bitmap.width]).toBe(0);
      expect(rect.bitmap.bits[y * rect.bitmap.width + rect.bitmap.width - 1]).toBe(0);
    }
    expect(rect.bitmap.bits[Math.round(rect.bitmap.height / 2) * rect.bitmap.width + Math.round(rect.bitmap.width / 2)]).toBe(1);

    const round = composePreview(
      pic(fill(1152, 1200, INKS[0].rgb), 1152, 1200, byId("50round")),
      byId("50round"),
    );
    expect(round.bitmap.bits[0]).toBe(0);
    expect(round.bitmap.bits[round.bitmap.width - 1]).toBe(0);
    expect(round.bitmap.bits[round.bitmap.width * (round.bitmap.height - 1)]).toBe(0);
    expect(round.bitmap.bits[Math.round(round.bitmap.height / 2) * round.bitmap.width + Math.round(round.bitmap.width / 2)]).toBe(1);
  });

  it("shows the photo only where nothing is drawn", () => {
    const page = pic(blank(720, 1152));
    const photo = new Uint8Array(240 * 384).fill(1);
    const { bitmap } = composePreview(page, byId("50x30"), 8, 384, photo);
    expect(bitmap.bits[20 * 240 + 120]).toBe(1); // photo shows through paper
    // Pain on top hides the photo underneath.
    const painted = blank(720, 1152);
    for (let y = 0; y < 576; y++) for (let x = 0; x < 720; x++) painted.data.set([...INKS[1].rgb, 255], (y * 720 + x) * 4);
    const withPaint = composePreview(pic(painted), byId("50x30"), 8, 384, photo);
    expect(withPaint.bitmap.bits[20 * 240 + 120]).toBe(0); // top half drawn black patterns, not photo
    expect(withPaint.bitmap.bits[300 * 240 + 120]).toBe(1); // bottom half still photo
  });

  it("makes photo dots through photoToBits for a photo label", () => {
    const src = blank(240, 384);
    for (let y = 0; y < 384; y++) {
      for (let x = 0; x < 240; x++) {
        const v = x < 80 ? 255 : x < 160 ? 128 : 0;
        src.data.set([v, v, v, 255], (y * 240 + x) * 4);
      }
    }
    const photoBits = photoToBits(src, "photo", 8);
    const { bitmap } = composePreview(pic(blank(720, 1152)), byId("50x30"), 8, 384, photoBits);
    const darkShare = (x0: number) => {
      let dark = 0, total = 0;
      for (let y = 40; y < 340; y++) for (let x = x0; x < x0 + 40; x++, total++) dark += bitmap.bits[y * bitmap.width + x];
      return dark / total;
    };
    expect(darkShare(30)).toBeLessThan(0.1);
    expect(darkShare(100)).toBeGreaterThan(0.1);
    expect(darkShare(100)).toBeLessThan(0.7);
    expect(darkShare(190)).toBeGreaterThan(0.8);
  });

  it("scales an old picture to fit another label and centres it with white around", () => {
    const oldPicture = pic(fill(720, 1152, INKS[0].rgb));
    const label = byId("50x50");
    const plan = previewPlanFor(oldPicture, label, 8, 384);
    expect(plan.sameStock).toBe(false);
    expect(plan.geom.dotsW).toBe(384);
    expect(plan.geom.dotsH).toBe(400);
    expect(plan.fit.width).toBeLessThan(384);
    expect(plan.fit.height).toBe(400);
    const { bitmap } = composePreview(oldPicture, label);
    expect(bitmap.bits[0]).toBe(0);
    expect(bitmap.bits[Math.round(bitmap.height / 2) * bitmap.width + Math.round(bitmap.width / 2)]).toBe(1);
  });
  it("text scales with a picture made for another label", () => {
    const text = blank(720, 1152);
    for (let y = 456; y < 696; y++) for (let x = 240; x < 480; x++) text.data.set([...INKS[0].rgb, 255], (y * 720 + x) * 4);
    const clear = text;
    const oldPicture = pic(blank(720, 1152));
    const label = byId("50x50");
    const centre = (b: { width: number; height: number; bits: Uint8Array }) => b.bits[Math.round(b.height / 2) * b.width + Math.round(b.width / 2)];
    expect(centre(composePreview(oldPicture, label).bitmap)).toBe(0);
    expect(centre(composePreview({ ...oldPicture, text, clear }, label).bitmap)).toBe(1);
  });
});
