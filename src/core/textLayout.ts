import { INK_BY_ID } from "./inks.ts";
import { DOC_PX_PER_MM } from "./paintEngine.ts";

/**
 * Text boxes on the page. One layout and one drawing function serve the screen, the thumbnails and the print,
 * so a word can never wrap differently on the sticker than on the screen.
 */
export type TextFont = "round" | "classic" | "pixel" | "hand" | "bubbles";
export type TextStyle = { font: TextFont; size: 0 | 1 | 2 | 3 | 4; bold: boolean; italic: boolean; ink: number };
/** x, y (top left) and width are page pixels; the height follows from the text. */
export type TextBox = TextStyle & { id: string; text: string; x: number; y: number; width: number };

/** Font size in label millimetres. */
export const TEXT_SIZES_MM = [3.5, 5, 7, 10, 14] as const;
export const TEXT_MAX = 120;
/** White edge around every letter, so words stay readable on photos and colours. */
export const EDGE_MM = 0.5;
export const MIN_WIDTH_MM = 10;
const LINE_HEIGHT = 1.2;

/** Every stack ends in the round fonts, so letters a font lacks (Armenian in Hand and Bubbles) still show. */
const ROUND = '"Nunito Variable", "Noto Sans Armenian Variable", sans-serif';
export const FONT_STACKS: Record<TextFont, string> = {
  round: ROUND,
  classic: `"Noto Serif Variable", "Noto Serif Armenian Variable", ${ROUND}`,
  pixel: `"Tiny5 Variable", ${ROUND}`,
  hand: `"Pangolin", ${ROUND}`,
  bubbles: `"Rubik Bubbles", ${ROUND}`,
};
export const TEXT_FONTS: readonly TextFont[] = ["round", "classic", "pixel", "hand", "bubbles"];

export const textPx = (size: TextStyle["size"]): number => TEXT_SIZES_MM[size] * DOC_PX_PER_MM;

/** The pixel font fills its letters in from about 700, so it stays lighter. */
export const textWeight = (style: Pick<TextStyle, "font" | "bold">): number =>
  style.font === "pixel" ? (style.bold ? 600 : 400) : style.bold ? 800 : 500;

export function cssFont(style: TextStyle, px: number): string {
  return `${style.italic ? "italic" : "normal"} ${textWeight(style)} ${px}px ${FONT_STACKS[style.font]}`;
}

export type Measure = (text: string) => number;
export type Laid = { lines: string[]; lineHeight: number; height: number };

/** Pieces that may end a line: a word with the spaces after it, or a part of a word up to its hyphen. */
function tokens(paragraph: string): string[] {
  return paragraph.match(/[^ -]*-+ *|[^ -]+ *| +/g) ?? [];
}

/** Greedy wrapping inside the box width. A word wider than the box breaks between letters. */
export function layoutText(box: Pick<TextBox, "text" | "size" | "width">, measure: Measure): Laid {
  const lineHeight = textPx(box.size) * LINE_HEIGHT;
  if (!box.text) return { lines: [], lineHeight, height: 0 };
  const fits = (s: string) => measure(s.trimEnd()) <= box.width;
  const lines: string[] = [];
  for (const paragraph of box.text.split("\n")) {
    let line = "";
    for (const token of tokens(paragraph)) {
      if (fits(line + token)) {
        line += token;
        continue;
      }
      if (line) lines.push(line.trimEnd());
      line = "";
      if (fits(token)) {
        line = token;
        continue;
      }
      for (const ch of Array.from(token)) {
        if (line && !fits(line + ch)) {
          lines.push(line.trimEnd());
          line = "";
        }
        line += ch;
      }
    }
    lines.push(line.trimEnd());
  }
  return { lines, lineHeight, height: lines.length * lineHeight };
}

/**
 * Draw every box. "display": white edge and letters (screen, thumbnails, sharing).
 * "letters": the letters alone, for the print. "clear": edge and letters as one mask; the print leaves it paper.
 */
export function drawTexts(ctx: CanvasRenderingContext2D, boxes: readonly TextBox[], part: "display" | "letters" | "clear"): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 2 * EDGE_MM * DOC_PX_PER_MM;
  for (const box of boxes) {
    ctx.font = cssFont(box, textPx(box.size));
    const { lines, lineHeight } = layoutText(box, (s) => ctx.measureText(s).width);
    const cx = box.x + box.width / 2;
    const rowY = (i: number) => box.y + lineHeight * (i + 0.5);
    if (part === "letters") {
      // As on screen: this box's white edge covers the letters of boxes under it, so those must not print.
      ctx.globalCompositeOperation = "destination-out";
      lines.forEach((line, i) => {
        ctx.strokeText(line, cx, rowY(i));
        ctx.fillText(line, cx, rowY(i));
      });
      ctx.globalCompositeOperation = "source-over";
    } else {
      ctx.strokeStyle = part === "clear" ? "#000" : "#fff";
      lines.forEach((line, i) => ctx.strokeText(line, cx, rowY(i)));
    }
    ctx.fillStyle = part === "clear" ? "#000" : (INK_BY_ID.get(box.ink)?.hex ?? "#2B2440");
    lines.forEach((line, i) => ctx.fillText(line, cx, rowY(i)));
  }
  ctx.restore();
}
