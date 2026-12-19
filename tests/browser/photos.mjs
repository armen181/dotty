// Photos from the device: pick a picture, fit it to the sticker, decorate it and print it.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boxOf, launchBrowser, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]);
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
    console.log(`FAIL  ${name}\n      ${String(e.message ?? e).split("\n").slice(0, 3).join("\n      ")}`);
  }
}

const dir = mkdtempSync(join(tmpdir(), "dotty-photos-"));
/** A wide picture (1600 x 800): dark grey everywhere, with a white square left of the middle, so moving shows. */
async function makeFiles() {
  const page = await browser.newPage();
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 800;
    const g = c.getContext("2d");
    g.fillStyle = "#505050";
    g.fillRect(0, 0, 1600, 800);
    g.fillStyle = "#fff";
    g.fillRect(500, 250, 300, 300);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.close();
  const wide = join(dir, "wide.png");
  writeFileSync(wide, Buffer.from(png, "base64"));
  const broken = join(dir, "broken.png");
  writeFileSync(broken, "this is not a picture");
  const page2 = await browser.newPage();
  const darkPng = await page2.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const g = c.getContext("2d");
    g.fillStyle = "#151515";
    g.fillRect(0, 0, 800, 600);
    g.fillStyle = "#ffd21f";
    g.beginPath();
    g.arc(400, 300, 60, 0, 7);
    g.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  await page2.close();
  const dark = join(dir, "night.png");
  writeFileSync(dark, Buffer.from(darkPng, "base64"));
  return { wide, broken, dark };
}
const files = await makeFiles();

async function open({ settings, init } = {}) {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  if (settings) await context.addInitScript((s) => localStorage.setItem("dotty.settings", JSON.stringify(s)), settings);
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(preview.url, { waitUntil: "networkidle" });
  await sleep(600);
  return { context, page, cdp: await context.newCDPSession(page) };
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function openCamera(page) {
  await button(page, "Camera").click();
  await page.locator('[data-screen="camera"]').waitFor();
  await sleep(600);
}
async function pick(page, file) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(page, "Photos").click()]);
  await chooser.setFiles(file);
}
/** Black dots of the big look preview: all of them, and those in the top tenth. */
const dots = (page) =>
  page.locator(".looks-screen .roll canvas").evaluate((c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let all = 0, top = 0, hash = 0;
    for (let p = 0; p < d.length / 4; p++) {
      const black = d[p * 4] === 0;
      hash = (hash * 31 + (black ? 1 : 0)) | 0;
      if (!black) continue;
      all++;
      if (p / c.width < c.height * 0.1) top++;
    }
    return { all, top, hash };
  });
const touch = (cdp, type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
async function drag(cdp, [x0, y0], [x1, y1]) {
  await touch(cdp, "touchStart", [[x0, y0]]);
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, "touchMove", [[x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10]]);
    await sleep(20);
  }
  await touch(cdp, "touchEnd", []);
  await sleep(400);
}

/** Records what Dotty says (the test browser has no voices of its own). */
const voiceSpy = () => {
  window.__said = [];
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  SpeechSynthesis.prototype.speak = function (u) {
    window.__said.push(u.text);
  };
  SpeechSynthesis.prototype.cancel = () => {};
  Object.defineProperty(SpeechSynthesis.prototype, "getVoices", { value: () => [{ lang: "en-US", name: "x" }] });
};

await check("a family that had switched the camera off keeps it off after the update", async () => {
  const { context, page } = await open({ settings: { version: 1, lang: "en", cameraOn: false, chooseFromPhotos: false } });
  const card = await button(page, "Camera").count();
  await context.close();
  assert.equal(card, 0, "no Camera card, so no photos either");
});

await check("Photos waits while the camera counts down", async () => {
  const { context, page } = await open();
  await openCamera(page);
  await button(page, "Take a photo").click();
  await sleep(400);
  const disabled = await button(page, "Photos").isDisabled();
  await context.close();
  assert.equal(disabled, true);
});

await check("a dark picture from the device does not ask for more light", async () => {
  const { context, page } = await open({ init: voiceSpy });
  await openCamera(page);
  await pick(page, files.dark);
  await page.locator('[data-screen="looks"]').waitFor();
  await sleep(600);
  const sun = await page.locator(".dark-warning").count();
  const said = await page.evaluate(() => window.__said);
  await context.close();
  assert.equal(sun, 0, "no sun sign");
  assert.ok(!said.some((t) => /light/i.test(t)), `Dotty said: ${JSON.stringify(said)}`);
});

await check("the camera screen has a Photos button, on by default", async () => {
  const { context, page } = await open();
  await openCamera(page);
  const photos = await button(page, "Photos").count();
  const shutter = await button(page, "Take a photo").count();
  await context.close();
  assert.equal(photos, 1);
  assert.equal(shutter, 1, "the camera still works");
});

await check("settings saved before this change get Photos switched on", async () => {
  const { context, page } = await open({ settings: { version: 1, lang: "en", chooseFromPhotos: false } });
  await openCamera(page);
  const photos = await button(page, "Photos").count();
  await context.close();
  assert.equal(photos, 1);
});

await check("parents can switch Photos off", async () => {
  const { context, page } = await open({ settings: { version: 2, lang: "en", chooseFromPhotos: false } });
  await openCamera(page);
  const photos = await button(page, "Photos").count();
  await context.close();
  assert.equal(photos, 0);
});

await check("camera switched off, photos on: the card stays and offers only photos", async () => {
  const spy = () => {
    window.__cameraAsked = 0;
    const md = navigator.mediaDevices;
    if (md) md.getUserMedia = () => (window.__cameraAsked++, Promise.reject(new Error("no")));
  };
  const { context, page } = await open({ settings: { version: 2, lang: "en", cameraOn: false, chooseFromPhotos: true }, init: spy });
  const card = await button(page, "Camera").count();
  await openCamera(page);
  const photos = await button(page, "Photos").count();
  const take = await button(page, "Take a photo").count();
  const asked = await page.evaluate(() => window.__cameraAsked);
  await context.close();
  assert.equal(card, 1, "Camera card on the home screen");
  assert.equal(photos, 1, "Photos button");
  assert.equal(take, 0, "no camera button");
  assert.equal(asked, 0, "the camera is not asked for");
});

await check("pick a wide picture, move and zoom it to fit, then decorate and print it", async () => {
  const { context, page, cdp } = await open();
  await openCamera(page);
  await pick(page, files.wide);
  await page.locator('[data-screen="looks"]').waitFor();
  await sleep(500);
  const filled = await dots(page);
  const tile = () => page.locator('.look[data-look="photo"] canvas').evaluate((c) => c.toDataURL());
  const tileBefore = await tile();
  const label = await boxOf(page.locator(".looks-screen .roll .label"));
  const mid = [label.x + label.width / 2, label.y + label.height / 2];
  await drag(cdp, mid, [mid[0] + 120, mid[1]]);
  const moved = await dots(page);
  const tileAfter = await tile();
  for (let i = 0; i < 12 && !(await button(page, "Smaller").isDisabled()); i++) {
    await button(page, "Smaller").click();
    await sleep(120);
  }
  await sleep(300);
  const whole = await dots(page);
  await button(page, "Bigger").click();
  await sleep(300);
  const bigger = await dots(page);
  // Back to the whole picture, so the page gets white paper above and below it.
  await button(page, "Smaller").click();
  await sleep(300);
  await page.locator(".looks-screen .big").click();
  await page.locator('[data-screen="draw"]').waitFor();
  await sleep(500);
  const photoLayer = await page.evaluate(() => {
    const c = document.querySelector('canvas[data-layer="photo"]');
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let black = 0, top = 0;
    for (let p = 0; p < d.length / 4; p++) {
      if (d[p * 4 + 3] === 0 || d[p * 4] >= 50) continue;
      black++;
      if (p / c.width < c.height * 0.1) top++;
    }
    return { black, top };
  });
  await button(page, "Print!").click();
  await page.locator('[data-screen="preview"]').waitFor();
  await sleep(800);
  const printed = await page.locator(".preview-dots").evaluate((c) => {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] === 0) n++;
    return n;
  });
  await context.close();
  assert.ok(filled.top > 50, `filled: the picture reaches the top (${filled.top})`);
  assert.notEqual(moved.hash, filled.hash, "dragging moves the picture");
  assert.equal(whole.top, 0, "whole picture: white paper above it");
  assert.ok(whole.all > 1000, "the picture is still there");
  assert.notEqual(bigger.hash, whole.hash, "Bigger zooms in again");
  assert.notEqual(tileAfter, tileBefore, "the small looks follow when the finger lifts");
  assert.ok(photoLayer.black > 1000, `the photo is on the page: ${photoLayer.black}`);
  assert.equal(photoLayer.top, 0, "the page gets the picture as fitted, not stretched");
  assert.ok(printed > 1000, `and in the print: ${printed}`);
});

await check("a file that is not a picture: Dotty says oops and the camera stays", async () => {
  const { context, page } = await open({ init: voiceSpy });
  await openCamera(page);
  await pick(page, files.broken);
  await sleep(800);
  const screen = await page.locator("main.screen").getAttribute("data-screen");
  const errorScreen = await page.locator(".camera-error").count();
  const said = await page.evaluate(() => window.__said);
  await context.close();
  assert.equal(screen, "camera");
  assert.equal(errorScreen, 0, "the camera is not switched off");
  assert.ok(said.includes("Oops! Let's try again."), `Dotty said: ${JSON.stringify(said)}`);
});

await browser.close();
await preview.stop();
console.log(failed ? `${failed} photo checks FAILED` : "all photo checks passed");
process.exitCode = failed ? 1 : 0;
