/**
 * Fitting a picked picture to the page: where it sits and how big it is. Pure maths, so it is tested without a browser.
 * zoom 1 = the picture just fills the page (like the camera); the smallest zoom shows the whole picture with white
 * around it. (cx, cy) is the point of the picture, in its own pixels, that sits in the middle of the page.
 */
export type Frame = { zoom: number; cx: number; cy: number };

export const MAX_ZOOM = 4;

const cover = (sw: number, sh: number, ow: number, oh: number) => Math.max(ow / sw, oh / sh);

/** The zoom at which the whole picture fits on the page. */
export const minZoom = (sw: number, sh: number, ow: number, oh: number): number =>
  Math.min(ow / sw, oh / sh) / cover(sw, sh, ow, oh);

export const startFrame = (sw: number, sh: number): Frame => ({ zoom: 1, cx: sw / 2, cy: sh / 2 });

/** Keep the zoom in range, and the page inside the picture wherever the picture is bigger than the page. */
function clamp(f: Frame, sw: number, sh: number, ow: number, oh: number): Frame {
  const zoom = Math.min(MAX_ZOOM, Math.max(minZoom(sw, sh, ow, oh), f.zoom));
  const s = cover(sw, sh, ow, oh) * zoom;
  const axis = (c: number, size: number, out: number) => {
    const half = out / 2 / s;
    return size * s <= out ? size / 2 : Math.min(size - half, Math.max(half, c));
  };
  return { zoom, cx: axis(f.cx, sw, ow), cy: axis(f.cy, sh, oh) };
}

export const zoomBy = (f: Frame, factor: number, sw: number, sh: number, ow: number, oh: number): Frame =>
  clamp({ ...f, zoom: f.zoom * factor }, sw, sh, ow, oh);

/** A finger moved the picture by (dx, dy) page pixels. */
export function moveBy(f: Frame, dx: number, dy: number, sw: number, sh: number, ow: number, oh: number): Frame {
  const s = cover(sw, sh, ow, oh) * f.zoom;
  return clamp({ ...f, cx: f.cx - dx / s, cy: f.cy - dy / s }, sw, sh, ow, oh);
}

/** Where the picture is drawn on a page of ow x oh. */
export function placement(f: Frame, sw: number, sh: number, ow: number, oh: number) {
  const s = cover(sw, sh, ow, oh) * f.zoom;
  return { x: ow / 2 - f.cx * s, y: oh / 2 - f.cy * s, w: sw * s, h: sh * s };
}

/** The framed picture on white paper, at page size. */
export function drawFramed(source: HTMLCanvasElement, f: Frame, ow: number, oh: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ow;
  c.height = oh;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, ow, oh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const p = placement(f, source.width, source.height, ow, oh);
  ctx.drawImage(source, p.x, p.y, p.w, p.h);
  return c;
}
