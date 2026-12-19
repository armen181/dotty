// One check per bug found in the audit of 17 December 2026 or reported later. Real touch events, real browser rules.
import assert from "node:assert/strict";
import { boxOf, launchBrowser, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv[2];
let failed = 0;

async function check(name, fn) {
  if (only && !name.includes(only)) return;
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(e.message ?? e).split("\n")[0]}`);
  }
}

async function open({ query = "", init, ua, width = 412, height = 915 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    acceptDownloads: true,
    ...(ua ? { userAgent: ua } : {}),
  });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(preview.url + query, { waitUntil: "networkidle" });
  await sleep(900);
  return { context, page, cdp: await context.newCDPSession(page) };
}

const touch = (cdp, type, points) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })) });

async function tapAt(cdp, x, y) {
  await touch(cdp, "touchStart", [[x, y]]);
  await sleep(60);
  await touch(cdp, "touchEnd", []);
}
async function tap(cdp, locator) {
  await locator.waitFor();
  const b = await boxOf(locator);
  await tapAt(cdp, b.x + b.width / 2, b.y + b.height / 2);
}

/** Draws one line. `during` runs while the finger is still down. */
async function stroke(page, cdp, from, to, during) {
  const b = await boxOf(page.locator(".screen.draw .sheet"));
  const at = (t) => [
    b.x + b.width * (from[0] + (to[0] - from[0]) * t),
    b.y + b.height * (from[1] + (to[1] - from[1]) * t),
  ];
  await touch(cdp, "touchStart", [at(0)]);
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, "touchMove", [at(i / 10)]);
    await sleep(16);
  }
  await sleep(80);
  const result = during ? await during() : undefined;
  await touch(cdp, "touchEnd", []);
  await sleep(500);
  return result;
}

async function openDraw(page, cdp) {
  await tap(cdp, page.getByRole("button", { name: "Draw", exact: true }));
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(700);
}
const goHome = async (page, cdp) => {
  await tap(cdp, page.locator(".draw .top .btn").first());
  await page.locator(".screen.home").waitFor();
  await sleep(700);
};

const liveInk = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('canvas[data-layer="live"]');
    if (!c.width || !c.height) return 0;
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });

/** A fake voice, so spoken lines can be counted. */
const voiceSpy = () => {
  window.__said = [];
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  SpeechSynthesis.prototype.speak = function (u) {
    window.__said.push({ text: u.text, allowed: navigator.userActivation.hasBeenActive });
  };
  SpeechSynthesis.prototype.cancel = () => {};
  Object.defineProperty(SpeechSynthesis.prototype, "getVoices", { value: () => [{ lang: "en-US", name: "x" }] });
};

/** Multiplies the one saved picture until `total` are stored. */
const fillGallery = (page, total) =>
  page.evaluate(async (total) => {
    const db = await new Promise((res) => {
      const r = indexedDB.open("dotty-pictures");
      r.onsuccess = () => res(r.result);
    });
    const tx = db.transaction("pictures", "readwrite");
    const store = tx.objectStore("pictures");
    const read = (k) => new Promise((res) => (store.get(k).onsuccess = (e) => res(e.target.result)));
    const ids = await read("gallery:index");
    const record = await read(`picture:${ids[0]}`);
    for (let i = ids.length; i < total; i++) {
      store.put({ ...record, id: `copy-${i}`, createdAt: record.createdAt - i * 1000 }, `picture:copy-${i}`);
      ids.push(`copy-${i}`);
    }
    store.put(ids, "gallery:index");
    await new Promise((res) => (tx.oncomplete = res));
    db.close();
  }, total);

await check("line stays visible under the finger after a visit to the preview", async () => {
  const { context, page, cdp } = await open();
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.2, 0.2], [0.8, 0.3]);
  await tap(cdp, page.locator(".draw .top .btn.go"));
  await page.locator(".prev .label").waitFor();
  await sleep(700);
  await tap(cdp, page.locator(".prev .top .btn"));
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(700);
  const ink = await stroke(page, cdp, [0.2, 0.5], [0.8, 0.6], () => liveInk(page));
  await context.close();
  assert.ok(ink > 500, `pixels shown while the finger is down: ${ink}`);
});

await check("Back during a print waits; the print finishes, counts the sticker and Print stays usable", async () => {
  const { context, page, cdp } = await open({ query: "?sim=1" });
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.2, 0.2], [0.8, 0.3]);
  await tap(cdp, page.locator(".draw .top .btn.go"));
  await page.locator(".prev .big").waitFor();
  await sleep(800);
  await tap(cdp, page.locator(".prev .big"));
  await sleep(600);
  await tap(cdp, page.locator(".connect-go"));
  await page.locator(".label-choice").first().waitFor({ timeout: 15000 });
  await sleep(300);
  await tap(cdp, page.locator(".label-choice").first());
  await page.locator(".screen.printing").waitFor({ timeout: 10000 });
  await sleep(900);
  // Back while the printer works does nothing (19 December 2026): the child stays with the print.
  await page.goBack();
  await sleep(500);
  const during = await page.locator("main.screen").getAttribute("data-screen");
  await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
  await page.locator('.print-actions [data-action="home"]').waitFor({ timeout: 5000 });
  await tap(cdp, page.locator('.print-actions [data-action="home"]'));
  await page.locator(".screen.home").waitFor();
  await sleep(600);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("dotty.dailyCount") ?? "{}").count);
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.2, 0.2], [0.8, 0.3]);
  await tap(cdp, page.locator(".draw .top .btn.go"));
  await page.locator(".prev .big").waitFor();
  await sleep(1200);
  const disabled = await page.locator(".prev .big").isDisabled();
  await context.close();
  assert.equal(during, "printing", "Back waits while printing");
  assert.equal(disabled, false, "Print stays locked");
  assert.equal(stored, 1, `sticker counted: ${stored}`);
});

await check("a drawing made with a full gallery is kept, and the gallery asks for room", async () => {
  const { context, page, cdp } = await open();
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.2, 0.2], [0.8, 0.3]);
  await goHome(page, cdp);
  await fillGallery(page, 60);
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.1, 0.1], [0.9, 0.9]);
  await tap(cdp, page.locator(".draw .top .btn").first());
  await page.locator(".gallery-grid.throw-mode").waitFor({ timeout: 4000 });
  await sleep(500);
  const cards = await page.locator(".pic-card").count();
  const first = await page.locator(".pic-card").first().getAttribute("data-id");
  await context.close();
  assert.equal(cards, 61, `cards: ${cards}`);
  assert.ok(first.startsWith("pic-"), "newest drawing first");
});

await check("full screen opens on the first real finger tap (Android)", async () => {
  const { context, page, cdp } = await open({ ua: ANDROID });
  // Raw touch: Playwright's own calls would count as a user gesture and hide the bug.
  await tapAt(cdp, 206, 500);
  await sleep(1200);
  const full = await page.evaluate(() => !!document.fullscreenElement);
  await context.close();
  assert.equal(full, true, "not in full screen");
});

/** Counts every request to enter full screen, and still lets it happen. */
const countFullscreen = () => {
  window.__fsCalls = 0;
  const original = Element.prototype.requestFullscreen;
  Element.prototype.requestFullscreen = function (...args) {
    window.__fsCalls++;
    return original.apply(this, args);
  };
};

await check("full screen is asked once per visit, so its notice shows once (Android)", async () => {
  const { context, page, cdp } = await open({ ua: ANDROID, init: countFullscreen });
  // Empty sky on the home screen, so the app stays at home between the taps.
  await tapAt(cdp, 40, 300);
  await sleep(800);
  const first = await page.evaluate(() => ({ calls: window.__fsCalls, full: !!document.fullscreenElement }));
  await page.evaluate(() => document.exitFullscreen?.().catch(() => {}));
  await sleep(400);
  await tapAt(cdp, 40, 300);
  await sleep(800);
  const calls = await page.evaluate(() => window.__fsCalls);
  const screen = await page.locator("main.screen").getAttribute("data-screen");
  await context.close();
  assert.deepEqual(first, { calls: 1, full: true }, "the first tap goes full screen");
  assert.equal(screen, "home", "still at home");
  assert.equal(calls, 1, "not asked again after leaving full screen");
});

await check("the installed app, already full screen, is not asked again (no notice)", async () => {
  const installed = () => {
    window.__fsCalls = 0;
    Element.prototype.requestFullscreen = function () {
      window.__fsCalls++;
      return Promise.resolve();
    };
    const original = window.matchMedia;
    window.matchMedia = (query) =>
      query.includes("display-mode: fullscreen")
        ? { matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }
        : original.call(window, query);
  };
  const { context, page, cdp } = await open({ ua: ANDROID, init: installed });
  await tapAt(cdp, 206, 500);
  await sleep(800);
  const calls = await page.evaluate(() => window.__fsCalls);
  await context.close();
  assert.equal(calls, 0);
});

await check("the installed app still showing the phone's bars: full screen on and off, so its own full screen takes over and Back works", async () => {
  const installed = () => {
    window.__fsCalls = 0;
    window.__exitCalls = 0;
    Element.prototype.requestFullscreen = function () {
      window.__fsCalls++;
      return Promise.resolve();
    };
    document.exitFullscreen = () => {
      window.__exitCalls++;
      return Promise.resolve();
    };
    const original = window.matchMedia;
    window.matchMedia = (query) =>
      query.includes("display-mode: fullscreen")
        ? { matches: true, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }
        : original.call(window, query);
    // The phone is taller than the page: its status and navigation bars still show.
    Object.defineProperty(screen, "height", { get: () => 990 });
  };
  const { context, page, cdp } = await open({ ua: ANDROID, init: installed });
  await tapAt(cdp, 40, 300);
  await sleep(800);
  const calls = await page.evaluate(() => [window.__fsCalls, window.__exitCalls]);
  await context.close();
  assert.deepEqual(calls, [1, 1], "asked once, left again at once");
});

await check("parents can switch full screen off", async () => {
  const off = () => {
    localStorage.setItem("dotty.settings", JSON.stringify({ version: 2, fullScreen: false }));
    window.__fsCalls = 0;
    Element.prototype.requestFullscreen = function () {
      window.__fsCalls++;
      return Promise.resolve();
    };
  };
  const { context, page, cdp } = await open({ ua: ANDROID, init: off });
  await tapAt(cdp, 206, 500);
  await sleep(800);
  const calls = await page.evaluate(() => window.__fsCalls);
  await context.close();
  assert.equal(calls, 0);
});

await check("hello is said once per visit, and only when the browser allows sound", async () => {
  const { context, page, cdp } = await open({ init: voiceSpy });
  for (let i = 0; i < 3; i++) {
    await openDraw(page, cdp);
    await goHome(page, cdp);
  }
  const said = await page.evaluate(() => window.__said);
  await context.close();
  const hello = said.filter((s) => s.text.startsWith("Hi!"));
  assert.equal(hello.length, 1, `hello said ${hello.length} times`);
  assert.ok(said.every((s) => s.allowed), "a line was spoken before the browser allows it");
});

await check("save all gives the colourful drawing", async () => {
  const { context, page, cdp } = await open();
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.2, 0.2], [0.8, 0.3]);
  await goHome(page, cdp);
  const gear = await boxOf(page.locator(".gear-wrap .btn"));
  await touch(cdp, "touchStart", [[gear.x + 28, gear.y + 28]]);
  await sleep(2300);
  await touch(cdp, "touchEnd", []);
  const [a, b] = (await page.locator(".gate-question").innerText()).match(/\d+/g).map(Number);
  for (const d of String(a * b)) await page.locator(".gate-key", { hasText: new RegExp(`^${d}$`) }).click();
  await page.locator(".parents-scroll").waitFor();
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: /save all/i }).click();
  const stream = await (await waiting).createReadStream();
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  const info = await page.evaluate(async (b64) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
    const c = new OffscreenCanvas(img.width, img.height);
    c.getContext("2d").drawImage(img, 0, 0);
    const d = c.getContext("2d").getImageData(0, 0, img.width, img.height).data;
    let red = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 100) red++;
    return { width: img.width, red };
  }, Buffer.concat(chunks).toString("base64"));
  await context.close();
  assert.ok(info.red > 500, `red pixels in the file: ${info.red}`);
  assert.equal(info.width, 720, "full drawing size");
});

await check("a round label gives a round page", async () => {
  const { context, page, cdp } = await open({
    init: () =>
      localStorage.setItem("dotty.settings", JSON.stringify({ version: 1, label: { widthMm: 50, heightMm: 50, round: true } })),
  });
  await openDraw(page, cdp);
  const hit = await page.evaluate(() => {
    const r = document.querySelector(".draw .sheet").getBoundingClientRect();
    const inSheet = (x, y) => !!document.elementFromPoint(x, y)?.closest(".sheet");
    return { corner: inSheet(r.left + r.width * 0.06, r.top + r.height * 0.06), middle: inSheet(r.left + r.width / 2, r.top + r.height / 2) };
  });
  await context.close();
  assert.deepEqual(hit, { corner: false, middle: true });
});

await check("without any way to print the sheet explains itself and can save the picture", async () => {
  const { context, page, cdp } = await open({
    init: () => {
      for (const way of ["bluetooth", "serial"]) Object.defineProperty(Navigator.prototype, way, { get: () => undefined });
    },
  });
  await openDraw(page, cdp);
  await stroke(page, cdp, [0.2, 0.2], [0.8, 0.3]);
  await tap(cdp, page.locator(".draw .top .btn.go"));
  await page.locator(".prev .big").waitFor();
  await sleep(800);
  await tap(cdp, page.locator(".prev .big"));
  await page.locator(".connect-sheet").waitFor();
  await sleep(400);
  const text = await page.locator(".connect-sheet").innerText();
  const save = await page.getByRole("button", { name: "Save the picture" }).count();
  const dead = await page.locator(".connect-sheet button:disabled").count();
  await context.close();
  assert.ok(text.includes("Chrome"), "says which browser can print");
  assert.equal(save, 1, "offers to save the picture");
  assert.equal(dead, 0, "no greyed-out button");
});

await check("opening many pages keeps one fill worker", async () => {
  const { context, page, cdp } = await open();
  for (let i = 0; i < 4; i++) {
    await openDraw(page, cdp);
    await goHome(page, cdp);
  }
  const workers = page.workers().length;
  await context.close();
  assert.ok(workers <= 1, `workers running: ${workers}`);
});

await check("scribble sound can be heard", async () => {
  const { context, page, cdp } = await open({
    init: () => {
      window.__peak = 0;
      const set = AudioParam.prototype.setValueAtTime;
      const noise = AudioContext.prototype.createBufferSource;
      let scribbling = false;
      AudioContext.prototype.createBufferSource = function () {
        scribbling = window.__drawing === true;
        return noise.call(this);
      };
      AudioParam.prototype.setValueAtTime = function (v, t) {
        if (scribbling && v < 1) window.__peak = Math.max(window.__peak, v);
        return set.call(this, v, t);
      };
    },
  });
  await openDraw(page, cdp);
  await page.evaluate(() => (window.__drawing = true));
  await stroke(page, cdp, [0.1, 0.2], [0.9, 0.3]);
  const peak = await page.evaluate(() => window.__peak);
  await context.close();
  assert.ok(peak >= 0.02 && peak <= 0.06, `loudest scribble: ${peak.toFixed(4)}`);
});

await check("sketch names for screen readers follow the language", async () => {
  const { context, page, cdp } = await open({ query: "?lang=de" });
  await tap(cdp, page.getByRole("button", { name: "Ausmalen" }));
  await page.locator(".sketch-tile").nth(1).waitFor();
  const names = await page.locator(".sketch-tile[data-sketch]").evaluateAll((e) => e.map((x) => x.getAttribute("aria-label")));
  const row = await page.locator(".cat-row").getAttribute("aria-label");
  await context.close();
  assert.ok(names.every((n) => /^\D+ \d+$/.test(n) && !/[a-z]-[a-z]/.test(n)), `names: ${names.slice(0, 3)}`);
  assert.equal(row, "Ausmalen");
});

await check("the category row shows that there is more to scroll to", async () => {
  for (const width of [360, 390, 412]) {
    const { context, page, cdp } = await open({ width, height: 780 });
    await tap(cdp, page.getByRole("button", { name: "Colour in" }));
    await page.locator(".cat").first().waitFor();
    await sleep(600);
    const cut = await page.locator(".cat").evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect()).filter((r) => r.left < innerWidth && r.right > innerWidth).map((r) => (innerWidth - r.left) / r.width),
    );
    await context.close();
    assert.ok(cut.length === 1 && cut[0] > 0.25 && cut[0] < 0.8, `${width}px: cut button shows ${cut}`);
  }
});

/** Chrome on Linux: no web Bluetooth, but a printer paired in the system settings is a serial port. */
function linuxWithPairedB1() {
  // Recorded from a real B1, as in src/core/simulatedPrinter.ts.
  const answers = {
    "c1:01": "5555c20103c0aaaa",
    "a5:01": "5555b5103030032000c80000000f010204019800dfaaaa",
    "40:08": "5555480210005aaaaa",
    "40:0b": "55554b0a473332373037313138353aaaaa",
    "40:0d": "55554d06270307176e8293aaaa",
    "40:0a": "55554a01044faaaa",
    "40:07": "555547010147aaaa",
    "40:03": "555543010143aaaa",
    "40:0c": "55554c02050a41aaaa",
    "40:09": "55554902051658aaaa",
    "dc:03": "5555de0a050a051601800202010048aaaa",
    "dc:04": "5555d9092041044d0000010000f9aaaa",
    "1a:01": "55551b27881d7e4fd997000008313032363232363010505a314732323133323230303432303501140099013daaaa",
  };
  window.lists = 0;
  const port = Object.assign(new EventTarget(), {
    readable: null,
    writable: null,
    getInfo: () => ({ bluetoothServiceClassId: "00001101-0000-1000-8000-00805f9b34fb" }),
    async open() {
      let out;
      port.readable = new ReadableStream({ start: (c) => void (out = c) });
      port.writable = new WritableStream({
        write(chunk) {
          const p = chunk[0] === 3 ? chunk.slice(1) : chunk;
          const hex = (n) => n.toString(16).padStart(2, "0");
          const known = answers[`${hex(p[2])}:${hex(p[4])}`] ?? "555500010100aaaa";
          out.enqueue(Uint8Array.from(known.match(/../g), (b) => parseInt(b, 16)));
        },
      });
    },
    close: async () => void (port.readable = port.writable = null),
  });
  Object.defineProperty(Navigator.prototype, "bluetooth", { get: () => undefined });
  Object.defineProperty(Navigator.prototype, "serial", {
    get: () => ({ requestPort: async () => (window.lists++, port), getPorts: async () => [] }),
  });
}

await check("a computer without web Bluetooth reaches the paired printer through its serial port", async () => {
  const { context, page, cdp } = await open({ init: linuxWithPairedB1, width: 1280, height: 800 });
  await tap(cdp, page.getByRole("button", { name: "Dotty", exact: true }));
  const sheet = page.locator(".connect-sheet");
  await sheet.waitFor();
  await sleep(500);
  await tap(cdp, sheet.getByRole("button", { name: "The printer is not in the list" }));
  const help = await sheet.locator(".connect-help").innerText();
  await tap(cdp, sheet.locator('[data-action="connect"]'));
  await sheet.locator(".label-question").waitFor();
  const lists = await page.evaluate(() => window.lists);
  await context.close();
  assert.equal(lists, 1);
  assert.ok(help.includes("Bluetooth settings"), "says to pair the printer in the computer's settings first");
  assert.ok(!help.includes("Show all"), "no button that does nothing here");
});

await check("the brush tray changes the line from medium to thick to thin; six tools fit", async () => {
  for (const [width, height] of [[360, 600], [390, 664], [412, 915], [844, 340], [820, 1106], [1180, 746], [1024, 520]]) {
    const { context, page, cdp } = await open({ width, height });
    await openDraw(page, cdp);
    assert.equal(await page.locator(".tools .t-size").count(), 0, "thickness is no longer a toolbar button");
    const widths = [];
    // Medium first (the default), then thick (third dot), then thin (first dot), each chosen in the brush tray.
    for (const [y, next] of [[0.2, 2], [0.5, 0], [0.8, null]]) {
      await stroke(page, cdp, [0.2, y], [0.8, y]);
      widths.push(await page.evaluate((at) => {
        const c = document.querySelector('canvas[data-layer="paint"]');
        const d = c.getContext("2d").getImageData(c.width / 2, (at - 0.15) * c.height, 1, c.height * 0.3).data;
        return d.filter((v, i) => i % 4 === 3 && v > 0).length;
      }, y));
      if (next === null) break;
      await tap(cdp, page.locator(".tools .t-brush"));
      await tap(cdp, page.locator(".brush-tray .size-choice").nth(next));
      await sleep(150);
    }
    const tools = [];
    for (const b of await page.locator(".tools .btn").all()) tools.push(await boxOf(b));
    const page_ = await boxOf(page.locator(".draw .sheet"));
    await context.close();
    const [medium, thick, thin] = widths;
    assert.ok(thin > 0 && medium > thin * 1.4 && thick > medium * 1.4, `${width}px: line widths ${widths}`);
    assert.equal(tools.length, 6);
    const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    tools.forEach((a, i) => {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height, `${width}px: tool ${i} on the screen`);
      assert.ok(a.width >= (width < 380 ? 52 : 55.5) && a.height >= (width < 380 ? 52 : 55.5), `${width}px: tool ${i} is ${a.width} x ${a.height}`);
      assert.ok(apart(a, page_), `${width}px: tool ${i} beside the paper`);
      tools.slice(i + 1).forEach((b) => assert.ok(apart(a, b), `${width}px: tools do not overlap`));
    });
  }
});

await browser.close();
await preview.stop();
console.log(failed ? `${failed} regression checks FAILED` : "all regression checks passed");
process.exitCode = failed ? 1 : 0;
