import { describe, expect, it } from "vitest";
import { nextHeight } from "../src/app/steadyHeight.ts";

const phone = { width: 416, height: 657 };

describe("nextHeight", () => {
  it("keeps the size while Android's bars shrink the window a little", () => {
    expect(nextHeight(phone, { width: 416, height: 620 })).toBe("keep");
  });
  it("follows a window that grows, turns or unfolds at once", () => {
    expect(nextHeight(phone, { width: 416, height: 700 })).toBe("follow");
    expect(nextHeight(phone, { width: 657, height: 416 })).toBe("follow");
    expect(nextHeight(phone, { width: 884, height: 657 })).toBe("follow");
  });
  it("follows a big shrink at once (split screen, a keyboard that resizes the page)", () => {
    expect(nextHeight(phone, { width: 416, height: 400 })).toBe("follow");
  });
});
