import { describe, expect, it } from "vitest";
import { MAX_ZOOM, minZoom, moveBy, placement, startFrame, zoomBy } from "../src/app/framing.ts";

// A wide photo (2000 x 1000) on an upright page of 240 x 384 dots.
const S = { w: 2000, h: 1000 }, O = { w: 240, h: 384 };
const place = (f: ReturnType<typeof startFrame>) => placement(f, S.w, S.h, O.w, O.h);

describe("framing a picked picture", () => {
  it("starts filled and centred, like the camera", () => {
    const p = place(startFrame(S.w, S.h));
    expect(p.w).toBeCloseTo(768);
    expect(p.h).toBeCloseTo(384);
    expect(p.x).toBeCloseTo(-264);
    expect(p.y).toBeCloseTo(0);
  });

  it("zooming all the way out shows the whole picture with white edges", () => {
    const f = zoomBy(startFrame(S.w, S.h), 0.0001, S.w, S.h, O.w, O.h);
    expect(f.zoom).toBeCloseTo(minZoom(S.w, S.h, O.w, O.h));
    const p = place(f);
    expect(p.w).toBeCloseTo(240);
    expect(p.h).toBeCloseTo(120);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(132);
  });

  it("moving stops at the picture's edges", () => {
    const f = startFrame(S.w, S.h);
    expect(place(moveBy(f, 10_000, 0, S.w, S.h, O.w, O.h)).x).toBeCloseTo(0);
    expect(place(moveBy(f, -10_000, 0, S.w, S.h, O.w, O.h)).x).toBeCloseTo(240 - 768);
  });

  it("a direction where the picture is smaller than the page stays centred", () => {
    const whole = zoomBy(startFrame(S.w, S.h), 0.0001, S.w, S.h, O.w, O.h);
    expect(place(moveBy(whole, 50, 80, S.w, S.h, O.w, O.h))).toEqual(place(whole));
  });

  it("zoom stays between the whole picture and four times the filled view", () => {
    const f = startFrame(S.w, S.h);
    expect(zoomBy(f, 100, S.w, S.h, O.w, O.h).zoom).toBe(MAX_ZOOM);
    expect(MAX_ZOOM).toBe(4);
    expect(minZoom(S.w, S.h, O.w, O.h)).toBeCloseTo(0.12 / 0.384);
  });

  it("zooming in keeps the middle of the page on the same spot of the picture", () => {
    const f = moveBy(startFrame(S.w, S.h), 100, 0, S.w, S.h, O.w, O.h);
    const z = zoomBy(f, 2, S.w, S.h, O.w, O.h);
    expect(z.cx).toBeCloseTo(f.cx);
    expect(z.cy).toBeCloseTo(f.cy);
  });
});
