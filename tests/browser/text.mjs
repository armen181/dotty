// The Words tool: typing text onto the page, then moving, resizing, restyling and deleting it. Real touch events.
import assert from "node:assert/strict";
import { boxOf, launchBrowser, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();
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

async function open({ width = 412, height = 915, lang } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  if (lang) await context.addInitScript((lang) => localStorage.setItem("dotty:lang", lang), lang);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(preview.url, { waitUntil: "networkidle" });
  await sleep(700);
  const cdp = await context.newCDPSession(page);
  await tap(cdp, page.locator(".screen.home .card").first());
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(700);
  return { context, page, cdp };
}

const touch = (cdp, type, points) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })) });
async function tapAt(cdp, x, y) {
  await touch(cdp, "touchStart", [[x, y]]);
  await sleep(60);
  await touch(cdp, "touchEnd", []);
  await sleep(120);
}
async function tap(cdp, locator) {
  await locator.waitFor();
  const b = await boxOf(locator);
  await tapAt(cdp, b.x + b.width / 2, b.y + b.height / 2);
}
async function drag(cdp, [x0, y0], [x1, y1]) {
  await touch(cdp, "touchStart", [[x0, y0]]);
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, "touchMove", [[x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10]]);
    await sleep(16);
  }
  await touch(cdp, "touchEnd", []);
  await sleep(300);
}
/** A point on the page, as shares of its width and height. */
async function onPage(page, fx, fy) {
  const b = await boxOf(page.locator(".draw .sheet"));
  return [b.x + b.width * fx, b.y + b.height * fy];
}
const button = (page, name) => page.getByRole("button", { name, exact: true });

/** Pixels of one layer: how many are drawn, how many are dark, how many are red, and which rows have any. */
const layer = (page, name) =>
  page.evaluate((name) => {
    const c = document.querySelector(`canvas[data-layer="${name}"]`);
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let drawn = 0, dark = 0, red = 0, top = c.height, bottom = -1, left = c.width;
    for (let p = 0; p < d.length / 4; p++) {
      if (d[p * 4 + 3] < 200) continue;
      const [r, g, b] = [d[p * 4], d[p * 4 + 1], d[p * 4 + 2]];
      if (r > 240 && g > 240 && b > 240) continue; // the white edge
      drawn++;
      if (r < 90 && g < 90) dark++;
      if (r > 220 && g < 110 && b < 120) red++;
      const y = Math.floor(p / c.width), x = p % c.width;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
    }
    return { drawn, dark, red, top, bottom, left, width: c.width, height: c.height };
  }, name);

/** Words tool, tap the page, type, Done. */
async function write(page, cdp, text, at = [0.5, 0.4]) {
  if (!(await page.locator(".tools .t-text.on").count())) await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, ...at)));
  await page.locator(".text-editor-layer.open").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "TEXTAREA", "the keyboard is up at once");
  if (text) await page.keyboard.type(text);
  await tap(cdp, button(page, "Done"));
  await sleep(300);
}

await check("the Words button takes the place of the thickness button", async () => {
  const { context, page } = await open();
  const labels = await page.locator(".tools .btn").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const sizes = await page.locator(".tools .t-size").count();
  await context.close();
  assert.deepEqual(labels, ["Brush", "Paint bucket", "Stamps", "Eraser", "Words", "Big paper"]);
  assert.equal(sizes, 0);
});

await check("type words onto the page; undo takes them away", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  const open_ = await page.locator(".text-editor-layer.open").count();
  const written = await layer(page, "text");
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const undone = await layer(page, "text");
  await context.close();
  assert.equal(open_, 0, "the editor closes");
  assert.ok(written.drawn > 1500, `words on the page: ${written.drawn}`);
  assert.equal(undone.drawn, 0, "undo removes the words");
});

await check("Done with nothing typed leaves no box and goes back to the brush", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "");
  const text = await layer(page, "text");
  const brush = await page.locator(".tools .t-brush.on").count();
  const boxes = await page.locator(".text-box").count();
  await context.close();
  assert.equal(text.drawn, 0);
  assert.equal(boxes, 0);
  assert.equal(brush, 1, "brush selected again");
});

await check("with Words chosen, a finger on the page does not draw", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await drag(cdp, await onPage(page, 0.2, 0.7), await onPage(page, 0.8, 0.75));
  const paint = await layer(page, "paint");
  const editor = await page.locator(".text-editor-layer.open").count();
  await context.close();
  assert.equal(paint.drawn, 0);
  assert.equal(editor, 0, "a drag is not a tap");
});

await check("thickness is still in the brush tray and in big paper", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Brush"));
  await tap(cdp, button(page, "Brush"));
  const sizes = await page.locator(".brush-tray .size-choice").count();
  await tapAt(cdp, 5, 5);
  await tap(cdp, button(page, "Big paper"));
  await sleep(400);
  const floats = await page.locator(".big-controls .float").count();
  const thickness = await page.locator(".big-controls .float.size").count();
  await context.close();
  assert.equal(sizes, 3);
  assert.equal(floats, 4);
  assert.equal(thickness, 1);
});

await browser.close();
await preview.stop();
console.log(failed ? `${failed} text checks FAILED` : "all text checks passed");
process.exitCode = failed ? 1 : 0;
