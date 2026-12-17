import {
  ImageEncoder,
  LabelType,
  NiimbotBluetoothClient,
  NiimbotSerialClient,
  PageColorType,
  PrintError,
  PrinterErrorCode,
  type ImageSource,
  type NiimbotAbstractClient,
  type PrintPacketProgressEvent,
  type PrintProgressEvent,
  type PrintTaskName,
} from "@mmote/niimbluelib";
import type { Bitmap1 } from "./printPipeline.ts";

export type PrinterStatus = "unsupported" | "off" | "connecting" | "ready" | "printing" | "asleep";
export type PrintProblem = "coverOpen" | "noPaper" | "lowBattery" | "tooHot" | "busy" | "disconnected" | "unknown";

export type PrinterState = {
  status: PrinterStatus;
  name?: string;
  batteryPercents?: number;
  dpmm: number;
  headDots: number;
  /** From the RFID tag in the label roll; undefined when the printer does not report it (normal for B1). */
  paperMm?: { width: number; height: number };
  rollBarcode?: string;
  labelsLeft?: number;
  problem?: PrintProblem;
};

export class PrintFailure extends Error {
  readonly problem: PrintProblem;
  constructor(problem: PrintProblem, cause?: unknown) {
    super(problem, { cause });
    this.problem = problem;
  }
}

/** How to open a link. Real printer: `bluetoothLink` or `serialLink`. Development without hardware: `simulatedLink`. */
export type PrinterLink = {
  client: NiimbotAbstractClient;
  /** Shows the browser's device chooser. Must run directly inside a tap handler. `showAll` drops the name filter. */
  choose: (showAll?: boolean) => Promise<void>;
  /** Connects to the device picked by the last choose(). Needs no tap, so it also works for silent reconnects. */
  open: () => Promise<unknown>;
  hasDevice: () => boolean;
  /** Finds the printer used last time without a chooser. Only where the browser offers getDevices(). */
  restore?: () => Promise<boolean>;
  /** Stops a connection attempt that takes too long. */
  abort?: () => void;
};

const LAST_PRINTER = "dotty.printer";
const CONNECT_LIMIT_MS = 20_000;
const NIIMBOT_SERVICE = "e7810a71-73ae-499d-8c15-faa9aef0c3f2";

export const bluetoothSupported = (): boolean =>
  typeof window !== "undefined" && window.isSecureContext && NiimbotBluetoothClient.isAvailable();

export function bluetoothLink(): PrinterLink {
  const client = new NiimbotBluetoothClient();
  let device: BluetoothDevice | undefined;
  return {
    client,
    async choose(showAll = false) {
      // We pick the device ourselves (not the library) so we can keep it and reconnect later without the chooser.
      const optionalServices = [NIIMBOT_SERVICE];
      device = await navigator.bluetooth.requestDevice(
        showAll
          ? { acceptAllDevices: true, optionalServices }
          : { filters: [{ namePrefix: "B1" }, { namePrefix: "B21" }, { services: [NIIMBOT_SERVICE] }], optionalServices },
      );
      localStorage.setItem(LAST_PRINTER, device.id);
    },
    async restore() {
      const id = localStorage.getItem(LAST_PRINTER);
      if (!id || typeof navigator.bluetooth.getDevices !== "function") return false;
      device = (await navigator.bluetooth.getDevices()).find((d) => d.id === id);
      return device !== undefined;
    },
    abort: () => device?.gatt?.disconnect(),
    open: () => client.connect({ authorizedDevice: device }),
    hasDevice: () => device !== undefined,
  };
}

export const serialSupported = (): boolean =>
  typeof window !== "undefined" && window.isSecureContext && NiimbotSerialClient.isAvailable();

/**
 * For browsers without web Bluetooth, above all Chrome on Linux. A printer paired in the computer's own Bluetooth
 * settings, or on a USB cable, is a serial port there.
 */
export function serialLink(): PrinterLink {
  const client = new NiimbotSerialClient();
  let port: SerialPort | undefined;
  // Ports have no id. This tells the printer from other serial devices.
  const kind = (p: SerialPort) => JSON.stringify(p.getInfo());
  return {
    client,
    async choose() {
      port = await navigator.serial.requestPort();
      localStorage.setItem(LAST_PRINTER, kind(port));
    },
    async restore() {
      const last = localStorage.getItem(LAST_PRINTER);
      port = (await navigator.serial.getPorts()).find((p) => kind(p) === last);
      return port !== undefined;
    },
    abort: () => void client.disconnect().catch(() => {}),
    async open() {
      await client.connect({ authorizedPort: port });
      return { deviceName: client.getModelMetadata()?.model }; // the library only knows the port's numbers
    },
    hasDevice: () => port !== undefined,
  };
}

const PROBLEMS: Partial<Record<number, PrintProblem>> = {
  [PrinterErrorCode.CoverOpen]: "coverOpen",
  [PrinterErrorCode.LackPaper]: "noPaper",
  [PrinterErrorCode.PaperOutException]: "noPaper",
  [PrinterErrorCode.ECheckPaper]: "noPaper",
  [PrinterErrorCode.WrongPaper]: "noPaper",
  [PrinterErrorCode.LowBattery]: "lowBattery",
  [PrinterErrorCode.BatteryException]: "lowBattery",
  [PrinterErrorCode.Overheat]: "tooHot",
  [PrinterErrorCode.PrinterBusy]: "busy",
  [PrinterErrorCode.Disconnect]: "disconnected",
};

/** Feeds our dots to the encoder directly, so the bytes sent are the preview, not a second rendering of it. */
const bitmapSource = (b: Bitmap1): ImageSource => ({
  width: b.width,
  height: b.height,
  getPixelColor: (x, y, direction) => {
    const p = direction === "left" ? (b.height - 1 - x) * b.width + y : y * b.width + x;
    return b.bits[p] ? 0x000000 : 0xffffff;
  },
});

export class PrinterService {
  private state: PrinterState;
  private listeners = new Set<(s: PrinterState) => void>();
  private readonly link: PrinterLink | undefined;
  /** The last attempt to reach the chosen device failed, so it may be the wrong one. */
  private openFailed = false;

  constructor(link: PrinterLink | undefined) {
    this.link = link;
    this.state = { status: link ? "off" : "unsupported", dpmm: 8, headDots: 384 };
    if (!link) return;
    const { client } = link;

    client.on("disconnect", () => this.set({ status: link.hasDevice() ? "asleep" : "off" }));
    client.on("printerinfofetched", ({ info }) =>
      this.set({
        batteryPercents: info.batteryPercents,
        headDots: info.printheadWidth ?? 384,
        dpmm: (client.getModelMetadata()?.dpi ?? 203) === 300 ? 11.81 : 8,
      }),
    );
    client.on("rfidinfofetched", ({ info }) => {
      const tag = info.labelRfidInfo;
      const paper = info.paperInfo;
      this.set({
        rollBarcode: tag?.tagPresent ? tag.barCode : undefined,
        labelsLeft: tag?.tagPresent ? Math.max(0, tag.allPaper - tag.usedPaper) : undefined,
        paperMm: paper?.paperWidth && paper.paperHeight ? { width: paper.paperWidth, height: paper.paperHeight } : undefined,
      });
    });
    client.on("heartbeat", ({ data }) =>
      this.set({
        batteryPercents: data.batteryPercents ?? this.state.batteryPercents,
        problem: data.lidClosed === false ? "coverOpen" : this.state.problem === "coverOpen" ? undefined : this.state.problem,
      }),
    );
  }

  getState = (): PrinterState => this.state;
  /** The printer is reached through a serial port, so it must be paired or plugged in outside the browser first. */
  get bySerial(): boolean {
    return this.link?.client.getType() === "serial";
  }
  /** True once a device has been chosen in this page visit (or restored after a reload). */
  hasDevice(): boolean {
    return !!this.link?.hasDevice();
  }
  subscribe = (fn: (s: PrinterState) => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(patch: Partial<PrinterState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn(this.state));
  }

  /** Call straight from the parent's tap. Resolves false when the chooser was closed without picking. */
  async connect(showAll = false): Promise<boolean> {
    if (!this.link) return false;
    try {
      await this.link.choose(showAll);
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotFoundError") return false;
      throw e;
    }
    return this.reopen();
  }

  /** After a page reload: reconnect to the last printer without a chooser, where the browser allows it. */
  async restore(): Promise<boolean> {
    const { status } = this.state;
    if (status !== "off" && status !== "asleep") return status === "ready" || status === "printing";
    return (await this.link?.restore?.().catch(() => false)) ? this.reopen() : false;
  }

  /**
   * The big green button: wakes the known printer without a list. If that failed last time, or no printer was
   * chosen yet, it shows the list. Call straight from the tap.
   */
  wake(): Promise<boolean> {
    return this.hasDevice() && !this.openFailed ? this.reopen() : this.connect();
  }

  /** Silent reconnect to the printer chosen earlier in this page visit. */
  async reopen(): Promise<boolean> {
    if (!this.link?.hasDevice()) return false;
    this.set({ status: "connecting", problem: undefined });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const opening = this.link.open();
      opening.catch(() => {}); // the time limit may win the race
      const limit = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          this.link?.abort?.();
          reject(new Error("connect timeout"));
        }, CONNECT_LIMIT_MS);
      });
      const info = (await Promise.race([opening, limit])) as { deviceName?: string } | undefined;
      this.openFailed = false;
      this.set({ status: "ready", name: info?.deviceName });
      return true;
    } catch (e) {
      console.warn("printer connect failed", e);
      this.openFailed = true;
      this.set({ status: "asleep" });
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async disconnect(): Promise<void> {
    await this.link?.client.disconnect();
    this.set({ status: "off" });
  }

  /**
   * Prints the exact preview bitmap. `method` overrides the automatic print method (parents' "trouble" setting).
   * `onProgress` runs 0..1 (0..0.6 sending, 0.6..1 paper moving).
   * Throws PrintFailure.
   */
  async print(bitmap: Bitmap1, o: { copies: number; density?: number; method?: PrintTaskName; onProgress?: (p: number) => void }): Promise<void> {
    if (this.state.status === "printing") throw new PrintFailure("busy");
    if (this.state.status !== "ready" && !(await this.reopen())) throw new PrintFailure("disconnected");

    const client = this.link!.client;
    const meta = client.getModelMetadata();
    const density = Math.max(meta?.densityMin ?? 1, Math.min(meta?.densityMax ?? 5, o.density ?? meta?.densityDefault ?? 3));
    const encoded = ImageEncoder.encode(bitmapSource(bitmap), PageColorType.SingleColor, meta?.printDirection ?? "top");
    const task = client.protocol.newPrintTask(o.method ?? client.getPrintTaskType() ?? "B1", {
      totalPages: o.copies,
      density,
      labelType: client.getRfidInfo().labelRfidInfo?.consumablesType || LabelType.WithGaps,
      pageColor: PageColorType.SingleColor,
      statusPollIntervalMs: 150,
      statusTimeoutMs: 8_000,
    });

    let best = 0;
    const report = (p: number) => o.onProgress?.((best = Math.max(best, Math.min(1, p))));
    const onSend = (e: PrintPacketProgressEvent) => report((e.progress / 100) * 0.6);
    const onPage = (e: PrintProgressEvent) => {
      const done = Math.max(0, e.page - 1) + (e.pagePrintProgress + e.pageFeedProgress) / 200;
      report(0.6 + 0.4 * (done / o.copies));
    };

    this.set({ status: "printing", problem: undefined });
    client.stopHeartbeat();
    client.on("printpacketprogress", onSend);
    client.on("printprogress", onPage);
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    try {
      const job = (async () => {
        await task.printInit();
        await task.printPage(encoded, o.copies);
        await task.waitForPageFinished();
        await task.waitForFinished();
      })();
      job.catch(() => {}); // the watchdog may win the race
      // The library polls for ever when the printer stays on page 0, so we need our own limit.
      const limit = new Promise<never>((_, reject) => {
        watchdog = setTimeout(() => reject(new PrintFailure("unknown")), 30_000 + 10_000 * o.copies);
      });
      await Promise.race([job, limit]);
      report(1);
    } catch (e) {
      const problem: PrintProblem =
        e instanceof PrintFailure ? e.problem
        : e instanceof PrintError ? (PROBLEMS[e.reasonId] ?? "unknown")
        : client.isConnected() ? "unknown" : "disconnected";
      this.set({ problem });
      throw new PrintFailure(problem, e);
    } finally {
      clearTimeout(watchdog);
      client.protocol.cancelStatusPoll();
      client.off("printpacketprogress", onSend);
      client.off("printprogress", onPage);
      if (client.isConnected()) {
        await task.printEnd().catch((e: unknown) => console.warn("printEnd failed", e));
        client.startHeartbeat();
        this.set({ status: "ready" });
      } else {
        this.set({ status: "asleep" });
      }
    }
  }
}
