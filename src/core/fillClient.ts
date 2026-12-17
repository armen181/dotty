import type { RunFill } from "./paintEngine.ts";

/** Usage: engine.runFill = fillInWorker(); */
export function fillInWorker(): RunFill {
  const worker = new Worker(new URL("./fillWorker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (mask: Uint8Array | null) => void>();
  let next = 0;
  worker.onmessage = ({ data }: MessageEvent<{ id: number; mask: Uint8Array | null }>) => {
    waiting.get(data.id)?.(data.mask);
    waiting.delete(data.id);
  };
  return (wall, w, h, sx, sy, gap, under) =>
    new Promise((resolve) => {
      const id = next++;
      waiting.set(id, resolve);
      worker.postMessage({ id, wall, w, h, sx, sy, gap, under });
    });
}
