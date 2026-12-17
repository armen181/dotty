import { useEffect, type RefObject } from "react";

/**
 * Dotty's eyes follow the finger: sets --gx / --gy (SVG units) on the element that holds Dotty.
 * `every` limits how often, in ms: each step repaints Dotty, and next to a drawing finger that time belongs to the line.
 */
export function useGaze(ref: RefObject<HTMLElement | null>, every = 0): void {
  useEffect(() => {
    let frame = 0, last = -Infinity, rest: number | undefined;
    const look = (gx: number, gy: number) => {
      ref.current?.style.setProperty("--gx", `${gx.toFixed(1)}px`);
      ref.current?.style.setProperty("--gy", `${gy.toFixed(1)}px`);
    };
    const onMove = (e: PointerEvent) => {
      if (e.timeStamp - last < every) return;
      last = e.timeStamp;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        const dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height * 0.4;
        const far = Math.hypot(dx, dy) || 1, pull = Math.min(1, far / 60);
        look((dx / far) * 9 * pull, (dy / far) * 8 * pull);
      });
      clearTimeout(rest);
      rest = window.setTimeout(() => look(0, 0), 2500);
    };
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(rest);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onMove);
    };
  }, [ref, every]);
}
