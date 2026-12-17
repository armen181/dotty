import { fillRegion } from "./floodFill.ts";

/** Runs in a Web Worker. Started by fillInWorker() in fillClient.ts. */
export type FillJob = { id: number; wall: Uint8Array; w: number; h: number; sx: number; sy: number; gap: number; under: Uint8Array };

self.onmessage = ({ data: j }: MessageEvent<FillJob>) => {
  const mask = fillRegion(j.wall, j.w, j.h, j.sx, j.sy, j.gap, j.under);
  (self as unknown as Worker).postMessage({ id: j.id, mask }, mask ? [mask.buffer] : []);
};
