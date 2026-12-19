import { describe, expect, it } from "vitest";
import { fillsScreen } from "../src/app/device.ts";

describe("fillsScreen", () => {
  it("is true in real full screen, upright and sideways", () => {
    expect(fillsScreen(412, 915, 412, 915)).toBe(true);
    expect(fillsScreen(915, 412, 412, 915)).toBe(true);
    expect(fillsScreen(412, 914, 412, 915)).toBe(true);
  });
  it("is false while the phone's status or navigation bar shows", () => {
    expect(fillsScreen(412, 843, 412, 915)).toBe(false); // status bar and three-button bar
    expect(fillsScreen(412, 875, 412, 915)).toBe(false); // status bar and gesture line
    expect(fillsScreen(890, 412, 412, 915)).toBe(false); // sideways, one bar
  });
});
