import { describe, expect, it, vi } from "vitest";
import { PrinterErrorCode } from "@mmote/niimbluelib";
import { renderLabel, rotateCw, type Rgba } from "../src/core/printPipeline.ts";
import { PrinterService, PrintFailure } from "../src/core/printerService.ts";
import { simulatedLink } from "../src/core/simulatedPrinter.ts";
import { INKS } from "../src/core/inks.ts";

vi.spyOn(console, "warn").mockImplementation(() => {});

/** Portrait doc, 30 x 48 mm at 24 px/mm, with one block of every ink and one hairline. */
function sample(): Rgba {
  const a: Rgba = { width: 720, height: 1152, data: new Uint8ClampedArray(720 * 1152 * 4) };
  INKS.forEach((k, i) => {
    for (let y = 0; y < 150; y++) for (let x = 0; x < 200; x++)
      a.data.set([...k.rgb, 255], ((40 + ((i / 3) | 0) * 250 + y) * 720 + 30 + (i % 3) * 225 + x) * 4);
  });
  for (let y = 20; y < 1130; y++) for (let x = 712; x < 716; x++) a.data.set([...INKS[0].rgb, 255], (y * 720 + x) * 4);
  return a;
}
const label = () => rotateCw(renderLabel({ paint: sample(), width: 240, height: 384, dpmm: 8 }));

describe("PrinterService with a simulated B1", () => {
  it("reads the printer and the roll", async () => {
    const s = new PrinterService(simulatedLink());
    expect(await s.connect()).toBe(true);
    expect(s.getState()).toMatchObject({ status: "ready", name: "B1-SIMULATED", dpmm: 8, headDots: 384, batteryPercents: 100, labelsLeft: 123, rollBarcode: "10262260" });
    await s.disconnect();
    expect(s.getState().status).toBe("off");
  });

  it("prints exactly the preview dots and reports rising progress", async () => {
    const link = simulatedLink();
    const s = new PrinterService(link);
    await s.connect();
    const bmp = label();
    const seen: number[] = [];
    await s.print(bmp, { copies: 2, onProgress: (p) => seen.push(p) });
    expect(link.client.pages).toHaveLength(1);
    expect(link.client.pages[0].width).toBe(384);
    expect(link.client.pages[0].height).toBe(240);
    expect(Buffer.compare(Buffer.from(link.client.pages[0].bits), Buffer.from(bmp.bits))).toBe(0);
    expect(seen.at(-1)).toBe(1);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(s.getState().status).toBe("ready");
    await s.disconnect();
  }, 30_000);

  it("remembers a chosen device for silent reconnect without a list", async () => {
    const link = simulatedLink();
    const s = new PrinterService(link);
    expect(s.hasDevice()).toBe(false);
    await s.connect();
    expect(s.hasDevice()).toBe(true);
    await s.disconnect();
    expect(s.getState().status).toBe("off");
    expect(await s.reopen()).toBe(true);
    expect(s.getState().status).toBe("ready");
    await s.disconnect();
  }, 30_000);

  it("does not reconnect a printer that is already connected", async () => {
    const link = simulatedLink();
    let opened = 0;
    const open = link.open;
    link.open = () => (opened++, open());
    link.restore = async () => true; // a browser that offers getDevices()
    const s = new PrinterService(link);
    await s.connect();
    expect(await s.restore()).toBe(true);
    expect(opened).toBe(1);
    await s.disconnect();
  }, 30_000);

  it("shows the device list again after the chosen printer could not be reached", async () => {
    const link = simulatedLink();
    let lists = 0;
    const choose = link.choose;
    link.choose = async (all) => {
      lists++;
      await choose(all);
    };
    const open = link.open;
    link.open = async () => {
      throw new Error("wrong device");
    };
    const s = new PrinterService(link);
    expect(await s.wake()).toBe(false);
    expect(lists).toBe(1);
    link.open = open;
    expect(await s.wake()).toBe(true);
    expect(lists).toBe(2);
    await s.disconnect();
    // A printer that did work is woken silently.
    expect(await s.wake()).toBe(true);
    expect(lists).toBe(2);
    await s.disconnect();
  }, 30_000);

  it("maps an open lid to a child-friendly problem and recovers", async () => {
    const link = simulatedLink();
    const s = new PrinterService(link);
    await s.connect();
    link.client.failWith = PrinterErrorCode.CoverOpen;
    const err = await s.print(label(), { copies: 1 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PrintFailure);
    expect((err as PrintFailure).problem).toBe("coverOpen");
    expect(s.getState()).toMatchObject({ status: "ready", problem: "coverOpen" });
    await s.print(label(), { copies: 1 });
    expect(s.getState().problem).toBeUndefined();
    await s.disconnect();
  }, 30_000);

  it("reconnects silently when the printer fell asleep", async () => {
    const link = simulatedLink();
    const s = new PrinterService(link);
    await s.connect();
    await link.client.disconnect();
    expect(s.getState().status).toBe("asleep");
    await s.print(label(), { copies: 1 });
    expect(link.client.pages).toHaveLength(1);
    await s.disconnect();
  }, 30_000);

  it("accepts a print method chosen by the parent", async () => {
    const link = simulatedLink();
    const s = new PrinterService(link);
    await s.connect();
    const used = vi.spyOn(link.client.protocol, "newPrintTask");
    await s.print(label(), { copies: 1, method: "B1" });
    expect(used.mock.calls[0][0]).toBe("B1");
    await s.disconnect();
  }, 30_000);

  it("gives up connecting after 20 seconds instead of waiting for ever", async () => {
    vi.useFakeTimers();
    const link = { ...simulatedLink(), open: () => new Promise(() => {}), abort: vi.fn() };
    const s = new PrinterService(link);
    const result = s.connect();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toBe(false);
    expect(link.abort).toHaveBeenCalled();
    expect(s.getState().status).toBe("asleep");
    vi.useRealTimers();
  });
});
