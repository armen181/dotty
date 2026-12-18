import { describe, expect, it } from "vitest";
import { PaintEngine, type Layers } from "../src/core/paintEngine.ts";

/** Canvases are not available in Node; the undo stack only needs something that answers getContext. */
function fakeLayers(): Layers {
  const layer = () =>
    ({
      width: 10,
      height: 10,
      getContext: () => ({ getImageData: () => ({}), putImageData: () => {} }),
    }) as unknown as HTMLCanvasElement;
  return { paint: layer(), lines: layer(), live: layer() };
}

describe("PaintEngine.pushUndo", () => {
  it("pushUndo then undo runs the step once", () => {
    const engine = new PaintEngine(fakeLayers());
    let runs = 0;
    engine.pushUndo(() => runs++);
    expect(engine.canUndo).toBe(true);
    engine.undo();
    expect(runs).toBe(1);
    expect(engine.canUndo).toBe(false);
    engine.undo();
    expect(runs).toBe(1);
  });

  it("pushUndo fires onChange", () => {
    const engine = new PaintEngine(fakeLayers());
    let changes = 0;
    engine.onChange = () => changes++;
    engine.pushUndo(() => {});
    expect(changes).toBe(1);
    engine.undo();
    expect(changes).toBe(2);
  });

  it("only the last 20 steps are kept", () => {
    const engine = new PaintEngine(fakeLayers());
    const undone: number[] = [];
    for (let i = 0; i < 25; i++) engine.pushUndo(() => undone.push(i));
    for (let i = 0; i < 25; i++) engine.undo();
    expect(undone).toEqual(Array.from({ length: 20 }, (_, k) => 24 - k));
  });
});
