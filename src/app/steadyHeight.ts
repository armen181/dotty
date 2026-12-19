/**
 * Android shows its bars for a few seconds after Back or Home, and that makes the window a little shorter. If Dotty
 * followed, the whole page would jump smaller and back. So a small shrink is ignored for a while (the bars then simply
 * lie over the bottom edge); a window that grows, turns, unfolds or shrinks a lot is followed at once, and a small
 * shrink that lasts is followed after a few seconds. Layout reads the height from the CSS variable --app-h.
 */
type Size = { width: number; height: number };

/** Android's bars are about 30 to 80 px; a bigger change is something else. */
const MAX_BAR_SHRINK = 120;
/** Android hides its bars again after about 3 s. */
const SETTLE_MS = 4000;

export function nextHeight(kept: Size, now: Size): "keep" | "follow" {
  if (now.width !== kept.width || now.height >= kept.height) return "follow";
  return kept.height - now.height > MAX_BAR_SHRINK ? "follow" : "keep";
}

export function keepSteadyHeight(root: HTMLElement = document.documentElement): () => void {
  let kept: Size = { width: innerWidth, height: innerHeight };
  let timer: number | undefined;
  const follow = () => {
    kept = { width: innerWidth, height: innerHeight };
    root.style.setProperty("--app-h", `${kept.height}px`);
  };
  const onResize = () => {
    clearTimeout(timer);
    if (nextHeight(kept, { width: innerWidth, height: innerHeight }) === "follow") return follow();
    timer = window.setTimeout(() => {
      if (nextHeight(kept, { width: innerWidth, height: innerHeight }) === "keep") follow();
    }, SETTLE_MS);
  };
  follow();
  addEventListener("resize", onResize);
  return () => {
    clearTimeout(timer);
    removeEventListener("resize", onResize);
  };
}
