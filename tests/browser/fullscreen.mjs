// Dotty itself never leaves full screen: through every screen, drawing, words, photos, preview, gallery and Back.
// (When a person uses Android's own Back or Home, Android shows its bars for a moment; no app can change that.)
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boxOf, launchBrowser, startPreview } from "./helpers.mjs";

const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const preview = await startPreview();
const browser = await launchBrowser(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A picture to pick from "the device".
const dir = mkdtempSync(join(tmpdir(), "dotty-fullscreen-"));
const file = join(dir, "picture.png");
{
  const p = await browser.newPage();
  const png = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 600;
    const g = c.getContext("2d");
    g.fillStyle = "#777";
    g.fillRect(0, 0, 900, 600);
    return c.toDataURL("image/png").split(",")[1];
  });
  await p.close();
  writeFileSync(file, Buffer.from(png, "base64"));
}

const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, userAgent: ANDROID });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const cdp = await context.newCDPSession(page);
const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
async function tapAt(x, y) {
  await touch("touchStart", [[x, y]]);
  await sleep(60);
  await touch("touchEnd", []);
  await sleep(250);
}
async function tap(locator) {
  await locator.waitFor();
  const b = await boxOf(locator);
  await tapAt(b.x + b.width / 2, b.y + b.height / 2);
}
const button = (name) => page.getByRole("button", { name, exact: true });
const screen = (name) => page.locator(`main[data-screen="${name}"]`).waitFor();

// Every exit from full screen is recorded, whenever it happens, not only when a step is checked.
await page.addInitScript(() => {
  window.__exits = [];
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) window.__exits.push(document.querySelector("main.screen")?.dataset.screen ?? "?");
  });
});

const steps = [];
async function stillFull(step) {
  await sleep(300);
  const state = await page.evaluate(() => ({ full: !!document.fullscreenElement, exits: window.__exits }));
  steps.push(step);
  assert.ok(state.full, `left full screen at: ${step}`);
  assert.deepEqual(state.exits, [], `left full screen during: ${step}`);
}

try {
  await page.goto(preview.url, { waitUntil: "networkidle" });
  await sleep(800);
  await tapAt(40, 300); // empty sky at home: the first tap turns full screen on
  await stillFull("first tap at home");

  await tap(button("Draw"));
  await screen("draw");
  const sheet = await boxOf(page.locator(".draw .sheet"));
  await touch("touchStart", [[sheet.x + 40, sheet.y + 60]]);
  for (let i = 1; i <= 8; i++) {
    await touch("touchMove", [[sheet.x + 40 + i * 30, sheet.y + 60 + i * 20]]);
    await sleep(16);
  }
  await sleep(80);
  await touch("touchEnd", []);
  await sleep(400);
  await stillFull("drawing a line");

  await tap(button("Words"));
  await tapAt(sheet.x + sheet.width / 2, sheet.y + sheet.height * 0.6);
  await page.locator(".text-editor-layer.open").waitFor();
  await page.keyboard.type("Hallo");
  await tap(button("Done"));
  await stillFull("writing words");

  await tap(button("Big paper"));
  await stillFull("big paper");
  await tap(page.locator(".big-controls .float.right"));
  await stillFull("leaving big paper");

  await tap(button("Print!"));
  await screen("preview");
  await stillFull("print preview");
  await tap(button("Back"));
  await screen("draw");
  await stillFull("back to drawing from the preview");

  await tap(button("Start page"));
  await screen("home");
  await stillFull("home button");

  await tap(button("Colour in"));
  await screen("sketches");
  await stillFull("sketches");
  await tap(page.locator(".sketch-tile:not(.surprise)").first());
  await screen("draw");
  await stillFull("colouring a sketch");

  // Android's Back button inside the app (history back).
  await page.goBack();
  await screen("home");
  await stillFull("Back to home");

  await tap(button("My pictures"));
  await screen("gallery");
  await stillFull("my pictures");
  await tap(button("Start page"));
  await screen("home");

  await tap(button("Camera"));
  await screen("camera");
  await sleep(600);
  await stillFull("camera");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), tap(button("Photos"))]);
  await chooser.setFiles(file);
  await screen("looks");
  await stillFull("photo looks");
  await tap(button("Smaller"));
  await tap(page.locator(".looks-screen .big"));
  await screen("draw");
  await stillFull("drawing on a photo");

  await page.goBack();
  await screen("home");
  await stillFull("Back to home again");

  console.log(`fullscreen: stayed full screen through ${steps.length} steps`);
} finally {
  await context.close();
  await browser.close();
  await preview.stop();
}
