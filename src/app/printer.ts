import { useSyncExternalStore } from "react";
import { PrinterErrorCode } from "@mmote/niimbluelib";
import {
  PrinterService,
  bluetoothLink,
  bluetoothSupported,
  serialLink,
  serialSupported,
} from "../core/printerService.ts";
import { simulatedLink, type SimulatedB1Client } from "../core/simulatedPrinter.ts";

declare global {
  interface Window {
    __dottySim?: SimulatedB1Client;
  }
}

const search = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const sim = search.has("sim");
const link = sim ? simulatedLink() : bluetoothSupported() ? bluetoothLink() : serialSupported() ? serialLink() : undefined;

if (sim && link && "client" in link) {
  const client = link.client as SimulatedB1Client;
  // Development aid for checking every problem scene with ?sim=1&problem=coverOpen etc.
  const problem = search.get("problem");
  const codes: Record<string, number> = {
    coverOpen: PrinterErrorCode.CoverOpen,
    noPaper: PrinterErrorCode.LackPaper,
    lowBattery: PrinterErrorCode.LowBattery,
    tooHot: PrinterErrorCode.Overheat,
    busy: PrinterErrorCode.PrinterBusy,
    disconnected: PrinterErrorCode.Disconnect,
    unknown: 99,
  };
  if (problem && problem in codes) client.failWith = codes[problem];
  window.__dottySim = client;
}

/** One printer service for the whole app. */
export const printer = new PrinterService(link);

export function usePrinterState() {
  return useSyncExternalStore(printer.subscribe, printer.getState);
}
