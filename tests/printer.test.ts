import { describe, expect, it, vi } from "vitest";
import { PacketParser, PrinterErrorCode } from "@mmote/niimbluelib";
import { renderLabel, rotateCw, type Rgba } from "../src/core/printPipeline.ts";
import { PrinterService, PrintFailure, serialLink } from "../src/core/printerService.ts";
import { SimulatedB1Client, simulatedLink } from "../src/core/simulatedPrinter.ts";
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

/** A serial port with a B1 behind it: what Chrome on Linux offers for a printer paired in the system settings. */
function serialB1(info: SerialPortInfo = { bluetoothServiceClassId: "00001101-0000-1000-8000-00805f9b34fb" }) {
  const b1 = new SimulatedB1Client() as unknown as { pages: SimulatedB1Client["pages"]; handle(cmd: number, d: Uint8Array): Uint8Array | undefined };
  let opened = 0;
  const port = Object.assign(new EventTarget(), {
    readable: null as ReadableStream<Uint8Array> | null,
    writable: null as WritableStream<Uint8Array> | null,
    getInfo: () => info,
    async open() {
      if (port.readable) throw new Error("The port is already open.");
      opened++;
      let answers!: ReadableStreamDefaultController<Uint8Array>;
      port.readable = new ReadableStream({ start: (c) => void (answers = c) });
      port.writable = new WritableStream({
        write(data) {
          for (const p of PacketParser.parsePacketBundle(data[0] === 0x03 ? data.slice(1) : data)) {
            const answer = b1.handle(p.command, p.data);
            if (answer) answers.enqueue(answer);
          }
        },
      });
    },
    async close() {
      if (port.readable?.locked || port.writable?.locked) throw new Error("Cannot close a locked port");
      port.readable = port.writable = null;
    },
  });
  return { port, pages: b1.pages, opened: () => opened };
}

describe("PrinterService over a serial port (browsers without web Bluetooth)", () => {
  function stubBrowser(ports: ReturnType<typeof serialB1>[]) {
    const saved = new Map<string, string>();
    let lists = 0;
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
    vi.stubGlobal("navigator", { serial: { requestPort: async () => (lists++, ports[0].port), getPorts: async () => ports.map((p) => p.port).reverse() } });
    return { lists: () => lists };
  }

  it("connects, prints exactly the preview dots and connects again without the list", async () => {
    const b1 = serialB1();
    const browser = stubBrowser([b1]);
    const s = new PrinterService(serialLink());
    expect(await s.wake()).toBe(true);
    expect(s.getState()).toMatchObject({ status: "ready", name: "B1", headDots: 384, labelsLeft: 123, rollBarcode: "10262260" });
    const bmp = label();
    await s.print(bmp, { copies: 1 });
    expect(b1.pages).toHaveLength(1);
    expect(Buffer.compare(Buffer.from(b1.pages[0].bits), Buffer.from(bmp.bits))).toBe(0);
    await s.disconnect();
    expect(await s.reopen()).toBe(true);
    expect(browser.lists()).toBe(1);
    expect(b1.opened()).toBe(2);
    await s.disconnect();
  }, 30_000);

  it("finds the same printer again after a reload, not another serial device", async () => {
    const b1 = serialB1();
    const board = serialB1({ usbVendorId: 0x303a, usbProductId: 0x1001 });
    stubBrowser([b1, board]);
    const first = new PrinterService(serialLink());
    await first.connect();
    await first.disconnect();
    const reloaded = new PrinterService(serialLink());
    expect(await reloaded.restore()).toBe(true);
    expect([b1.opened(), board.opened()]).toEqual([2, 0]);
    await reloaded.disconnect();
  }, 30_000);
});
