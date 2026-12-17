import {
  ConnectEvent,
  ConnectResult,
  DisconnectEvent,
  NiimbotAbstractClient,
  PacketParser,
  RawPacketSentEvent,
  RequestCommandId as TX,
  Utils,
  type ConnectionInfo,
} from "@mmote/niimbluelib";
import type { Bitmap1 } from "./printPipeline.ts";
import type { PrinterLink } from "./printerService.ts";

/** Replies recorded from a real B1 (firmware 5.22), from niimbluelib's MIT-licensed test suite. */
const INFO: Record<string, string> = {
  "c1:01": "5555c20103c0aaaa",
  "a5:01": "5555b51030300320 00c80000000f010204019800dfaaaa",
  "40:08": "5555480210005aaaaa",
  "40:0b": "55554b0a473332373037313138353aaaaa",
  "40:0d": "55554d0627030717 6e8293aaaa",
  "40:0a": "55554a01044faaaa",
  "40:07": "555547010147aaaa",
  "40:03": "555543010143aaaa",
  "40:0c": "55554c02050a41aaaa",
  "40:09": "555549020516 58aaaa",
  "dc:03": "5555de0a050a051601800202010048aaaa",
  "dc:04": "5555d90920 41044d0000010000f9aaaa",
  "1a:01": "55551b27881d7e4fd9970000083130323632323630 10505a3147323231333232303034323035 0114009901 3daaaa",
};

const reply = (cmd: number, data: number[]): Uint8Array => {
  const crc = [cmd, data.length, ...data].reduce((a, b) => a ^ b, 0);
  return new Uint8Array([0x55, 0x55, cmd, data.length, ...data, crc, 0xaa, 0xaa]);
};
const u16 = (d: Uint8Array, at: number) => (d[at] << 8) | d[at + 1];

/** Behaves like a B1 and rebuilds every printed page from the packets, so tests can compare it to the preview. */
export class SimulatedB1Client extends NiimbotAbstractClient {
  readonly pages: Bitmap1[] = [];
  /** Set to a PrinterErrorCode to make the next PageEnd fail. */
  failWith = 0;
  private connected = false;
  private page: Bitmap1 | undefined;
  private copies = 1;
  private polls = 0;
  private ended = false;

  async connect(): Promise<ConnectionInfo> {
    this.connected = true;
    await this.negotiateAndGetPrinterInfo(() => (this.connected = false));
    const info = { deviceName: "B1-SIMULATED", result: this.printerInfo.connectResult ?? ConnectResult.Connected };
    this.emit("connect", new ConnectEvent(info));
    return info;
  }
  async disconnect(): Promise<void> {
    this.stopHeartbeat();
    if (!this.connected) return;
    this.connected = false;
    this.emit("disconnect", new DisconnectEvent());
  }
  isConnected = (): boolean => this.connected;
  getType = (): string => "simulated";
  static override isAvailable = (): boolean => true;

  async sendRaw(data: Uint8Array, force?: boolean): Promise<void> {
    const send = async () => {
      if (!this.connected) throw new Error("Channel is closed");
      await Utils.sleep(this.packetIntervalMs);
      this.emit("rawpacketsent", new RawPacketSentEvent(data));
      const body = data[0] === 0x03 ? data.slice(1) : data;
      for (const p of PacketParser.parsePacketBundle(body)) {
        const answer = this.handle(p.command, p.data);
        if (answer) setTimeout(() => this.connected && this.processRawPacket(answer), 1);
      }
    };
    await (force ? send() : this.mutex.runExclusive(send));
  }

  private handle(cmd: number, d: Uint8Array): Uint8Array | undefined {
    const info = INFO[`${cmd.toString(16).padStart(2, "0")}:${(d[0] ?? 0).toString(16).padStart(2, "0")}`];
    if (info) return Utils.hexToBuf(info.replace(/\s/g, ""));
    switch (cmd) {
      case TX.SetDensity: return reply(0x31, [1]);
      case TX.SetLabelType: return reply(0x33, [1]);
      case TX.PrintStart: this.ended = false; return reply(0x02, [1]);
      case TX.PageStart: return reply(0x04, [1]);
      case TX.SetPageSize: {
        const height = u16(d, 0), width = u16(d, 2);
        this.copies = d.length >= 6 ? u16(d, 4) : 1;
        this.page = { width, height, bits: new Uint8Array(width * height) };
        return reply(0x14, [1]);
      }
      case TX.PrintEmptyRow: return undefined;
      case TX.PrintBitmapRow:
      case TX.PrintBitmapRowIndexed: {
        const { width, bits } = this.page!;
        for (let r = 0; r < d[5]; r++) {
          const row = (u16(d, 0) + r) * width;
          if (cmd === TX.PrintBitmapRow) for (let x = 0; x < width; x++) bits[row + x] = (d[6 + (x >> 3)] >> (7 - (x & 7))) & 1;
          else for (let i = 6; i < d.length; i += 2) bits[row + u16(d, i)] = 1;
        }
        return undefined;
      }
      case TX.PageEnd:
        if (this.failWith) {
          const code = this.failWith;
          this.failWith = 0;
          return reply(0xdb, [code]);
        }
        this.pages.push(this.page!);
        this.polls = 0;
        this.ended = true;
        return reply(0xe4, [1]);
      case TX.PrintStatus: {
        const progress = Math.min(100, ++this.polls * 20);
        const page = this.ended && progress >= 100 ? this.copies : 0;
        return reply(0xb3, [page >> 8, page & 255, progress, progress]);
      }
      case TX.PrintEnd: return reply(0xf4, [1]);
      default: return reply(0x00, [1]);
    }
  }
}

/** Use instead of bluetoothLink() when the URL contains ?sim=1. */
export function simulatedLink(): PrinterLink & { client: SimulatedB1Client } {
  const client = new SimulatedB1Client();
  let chosen = false;
  return {
    client,
    choose: async () => void (chosen = true),
    open: () => client.connect(),
    hasDevice: () => chosen,
  };
}
