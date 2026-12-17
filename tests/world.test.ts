import { describe, expect, it } from "vitest";
import { cutOut } from "../src/app/cutout.ts";
import { dayPart, giftOfTheDay, giftWaiting, season } from "../src/app/world.ts";

/** White page, with `#` drawn in red. */
function page(rows: string[], scale = 8) {
  const height = rows.length * scale, width = rows[0].length * scale;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (rows[(y / scale) | 0][(x / scale) | 0] === "#") data.set([255, 59, 78, 255], (y * width + x) * 4);
  return { width, height, data };
}
const alphaAt = (s: { width: number; data: Uint8ClampedArray }, x: number, y: number) => s.data[(Math.round(y) * s.width + Math.round(x)) * 4 + 3];

describe("cutting a sticker out of a drawing", () => {
  it("removes the paper around the drawing and keeps the white inside it", () => {
    const s = cutOut(page(["..........", ".########.", ".#......#.", ".#......#.", ".#......#.", ".########.", ".........."]))!;
    expect(alphaAt(s, 0, 0)).toBe(0);
    expect(alphaAt(s, s.width / 2, s.height / 2)).toBe(255);
  });

  it("puts a white rim around the drawing and crops the rest away", () => {
    const s = cutOut(page(["..........", "..........", "....##....", "....##....", "..........", ".........."]), { rim: 5 })!;
    expect(s.width).toBe(16 + 10);
    const middle = s.height / 2;
    expect([...s.data.slice((middle * s.width + 1) * 4, (middle * s.width + 1) * 4 + 4)]).toEqual([255, 255, 255, 255]);
  });

  it("does not leak through a small gap in an outline", () => {
    const rows = ["..............", ".############.", ".#..........#.", ".#..........#.", ".#..........#.", ".#####.######.", ".............."];
    const s = cutOut(page(rows), { gap: 5 })!;
    expect(alphaAt(s, s.width / 2, s.height / 2)).toBe(255);
  });

  it("gives nothing for an empty page", () => {
    expect(cutOut(page(["....", "...."]))).toBeNull();
  });
});

describe("the world on the home screen", () => {
  it("follows the clock and the calendar", () => {
    expect([3, 6, 12, 19, 22].map(dayPart)).toEqual(["night", "evening", "day", "evening", "night"]);
    expect([0, 3, 6, 9, 11].map(season)).toEqual(["winter", "spring", "summer", "autumn", "winter"]);
  });

  it("offers one present a day, the same one all day", () => {
    const list = Array.from({ length: 139 }, (_, i) => i);
    const morning = new Date(2026, 11, 17, 8), evening = new Date(2026, 11, 17, 20), tomorrow = new Date(2026, 11, 18, 8);
    expect(giftOfTheDay(list, morning)).toBe(giftOfTheDay(list, evening));
    expect(giftOfTheDay(list, morning)).not.toBe(giftOfTheDay(list, tomorrow));
    expect(giftWaiting("2026-12-17", evening)).toBe(false);
    expect(giftWaiting("2026-12-17", tomorrow)).toBe(true);
    expect(giftWaiting(null, morning)).toBe(true);
  });
});
