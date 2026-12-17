import { describe, expect, it } from "vitest";
import { countToday, localDay } from "../src/app/daily.ts";

describe("stickers per day", () => {
  it("uses the local calendar day, not UTC", () => {
    expect(localDay(new Date(2026, 11, 17, 0, 30))).toBe("2026-12-17");
    expect(localDay(new Date(2026, 11, 17, 23, 30))).toBe("2026-12-17");
  });

  it("starts again at zero on the next day, even when the app was never closed", () => {
    const saved = { date: "2026-12-17", count: 20 };
    expect(countToday(saved, new Date(2026, 11, 17, 22, 0))).toBe(20);
    expect(countToday(saved, new Date(2026, 11, 18, 0, 5))).toBe(0);
  });

  it("treats missing or broken data as zero", () => {
    expect(countToday(null)).toBe(0);
    expect(countToday({ date: localDay(), count: Number.NaN })).toBe(0);
  });
});
