import { describe, expect, it } from "vitest";
import { cssFont, layoutText, TEXT_SIZES_MM, type Measure } from "../src/core/textLayout.ts";

const measure: Measure = (s) => s.length * 10;
const box = (text: string, width: number) => ({ text, width, size: 2 as const });

describe("layoutText", () => {
  it("uses the sizes from the design", () => {
    expect(TEXT_SIZES_MM).toEqual([3.5, 5, 7, 10, 14]);
  });

  it("keeps a short line whole", () => {
    const laid = layoutText(box("Hi", 400), measure);
    expect(laid.lines).toEqual(["Hi"]);
    expect(laid.lineHeight).toBeCloseTo(201.6);
    expect(laid.height).toBeCloseTo(201.6);
  });

  it("wraps at spaces", () => {
    expect(layoutText(box("aa bb cc", 50), measure).lines).toEqual(["aa bb", "cc"]);
  });

  it("wraps after a hyphen", () => {
    expect(layoutText(box("Geburtstags-Torte", 120), measure).lines).toEqual(["Geburtstags-", "Torte"]);
  });

  it("breaks a word wider than the box between letters", () => {
    const word = "Geburtstagsüberraschung";
    const { lines } = layoutText(box(word, 100), measure);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(10);
    expect(lines.join("")).toBe(word);
  });

  it("keeps typed line breaks and empty lines", () => {
    expect(layoutText(box("a\n\nb", 400), measure).lines).toEqual(["a", "", "b"]);
  });

  it("empty text has no lines", () => {
    const laid = layoutText(box("", 400), measure);
    expect(laid.lines).toEqual([]);
    expect(laid.height).toBe(0);
  });

  it("does not count the space at the end of a line", () => {
    // "aaaa " is 50 wide with its space, 40 without: it fits a 45 box.
    expect(layoutText(box("aaaa bbbb", 45), measure).lines).toEqual(["aaaa", "bbbb"]);
  });
});

describe("cssFont", () => {
  it("writes weight, style, size and the font stack", () => {
    const f = cssFont({ font: "classic", size: 2, bold: true, italic: true, ink: 1 }, 168);
    expect(f.startsWith("italic 800 168px ")).toBe(true);
    expect(f).toContain('"Noto Serif Variable"');
    expect(cssFont({ font: "round", size: 2, bold: false, italic: false, ink: 1 }, 50).startsWith("normal 500 50px ")).toBe(true);
  });

  it("keeps the pixel font light enough that its letters stay open", () => {
    expect(cssFont({ font: "pixel", size: 0, bold: false, italic: false, ink: 1 }, 84).startsWith("normal 400 84px ")).toBe(true);
    expect(cssFont({ font: "pixel", size: 0, bold: true, italic: false, ink: 1 }, 84).startsWith("normal 600 84px ")).toBe(true);
  });
});
