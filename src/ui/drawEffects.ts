import type { FillPatch } from "../core/paintEngine.ts";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Lets a fill run outwards from the finger like real paint. The engine has already painted the area, so this lays the
 * old picture on top of it and eats a growing hole into that. Nothing here can change the drawing itself.
 */
export function revealFill(below: HTMLCanvasElement, page: { width: number; height: number }, patch: FillPatch): void {
  if (reduced()) return;
  const { before, x, y, atX, atY } = patch;
  const veil = document.createElement("canvas");
  veil.width = before.width;
  veil.height = before.height;
  veil.className = "fill-veil";
  Object.assign(veil.style, {
    inset: "auto",
    left: `${(x / page.width) * 100}%`,
    top: `${(y / page.height) * 100}%`,
    width: `${(before.width / page.width) * 100}%`,
    height: `${(before.height / page.height) * 100}%`,
  });
  const ctx = veil.getContext("2d")!;
  ctx.putImageData(before, 0, 0);
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, veil.width, veil.height);
  ctx.globalCompositeOperation = "destination-out";
  below.after(veil);

  const cx = atX - x, cy = atY - y;
  const reach = Math.max(...[[0, 0], [veil.width, 0], [0, veil.height], [veil.width, veil.height]].map(([px, py]) => Math.hypot(px - cx, py - cy)));
  // A few lumps on the edge, so it looks like spilled paint and not like a circle.
  const lumps = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2 + Math.random() * 0.5, far: 0.86 + Math.random() * 0.2, size: 0.22 + Math.random() * 0.16 }));
  const start = performance.now(), time = 260 + Math.min(260, reach * 0.35);
  const step = (now: number) => {
    // The first frame can carry a time from just before `start`.
    const t = Math.min(1, Math.max(0, (now - start) / time)), r = reach * 1.12 * (1 - (1 - t) ** 2) + 10;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    for (const l of lumps) {
      const lx = cx + Math.cos(l.a) * r * l.far, ly = cy + Math.sin(l.a) * r * l.far;
      ctx.moveTo(lx + r * l.size, ly);
      ctx.arc(lx, ly, r * l.size, 0, Math.PI * 2);
    }
    ctx.fill();
    if (t < 1 && veil.isConnected) requestAnimationFrame(step);
    else veil.remove();
  };
  requestAnimationFrame(step);
}

/** The stamp drops onto the page. The engine has already printed it there. */
export function dropStamp(sheet: HTMLElement, sticker: CanvasImageSource, clientX: number, clientY: number, sizeShare: number): void {
  if (reduced()) return;
  const box = sheet.getBoundingClientRect(), side = box.width * sizeShare;
  const c = document.createElement("canvas");
  c.width = c.height = 220;
  c.getContext("2d")!.drawImage(sticker, 0, 0, 220, 220);
  c.className = "stamp-drop";
  Object.assign(c.style, { inset: "auto", left: `${clientX - box.left - side / 2}px`, top: `${clientY - box.top - side / 2}px`, width: `${side}px`, height: `${side}px` });
  c.addEventListener("animationend", () => c.remove());
  sheet.appendChild(c);
}
