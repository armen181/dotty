// Going back: Dotty's own buttons and Android's Back do the same, one step at a time, closing pop-ups first.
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

const dir = mkdtempSync(join(tmpdir(), "dotty-back-"));
const picture = join(dir, "picture.png");
{
  const p = await browser.newPage();
  const png = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const g = c.getContext("2d");
    g.fillStyle = "#888";
    g.fillRect(0, 0, 800, 600);
    return c.toDataURL("image/png").split(",")[1];
  });
  await p.close();
  writeFileSync(picture, Buffer.from(png, "base64"));
}

async function open() {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(preview.url, { waitUntil: "networkidle" });
  await sleep(600);
  return { context, page };
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const screenIs = (page) => page.locator("main.screen").getAttribute("data-screen");
/** Android's Back (the browser's history back). */
async function androidBack(page) {
  await page.goBack();
  await sleep(500);
}
async function toDraw(page) {
  await button(page, "Draw").click();
  await page.locator('main[data-screen="draw"]').waitFor();
  await sleep(400);
}

await check("back buttons show the new back arrow; the hooked arrow is only Undo", async () => {
  const { context, page } = await open();
  const backIcon = async () =>
    button(page, "Back").first().evaluate((b) => ({ arrow: !!b.querySelector(".back-icon"), hook: !!b.querySelector('img[src*="21A9"]') }));
  await button(page, "Colour in").click();
  await page.locator('main[data-screen="sketches"]').waitFor();
  const sketches = await backIcon();
  await button(page, "Back").first().click();
  await button(page, "Camera").click();
  await page.locator('main[data-screen="camera"]').waitFor();
  await sleep(500);
  const camera = await backIcon();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(page, "Photos").click()]);
  await chooser.setFiles(picture);
  await page.locator('main[data-screen="looks"]').waitFor();
  const looks = await backIcon();
  await button(page, "Back").first().click();
  await button(page, "Back").first().click();
  await toDraw(page);
  const undo = await button(page, "One step back").evaluate((b) => !!b.querySelector('img[src*="21A9"]'));
  await context.close();
  for (const [where, icon] of Object.entries({ sketches, camera, looks })) assert.deepEqual(icon, { arrow: true, hook: false }, where);
  assert.equal(undo, true, "Undo keeps the hooked arrow");
});

await check("the grown-up gate closes with ×", async () => {
  const { context, page } = await open();
  const gear = await boxOf(button(page, "For grown-ups"));
  await page.mouse.move(gear.x + gear.width / 2, gear.y + gear.height / 2);
  await page.mouse.down();
  await sleep(2150);
  await page.mouse.up();
  const gate = page.getByRole("dialog");
  await gate.waitFor();
  await gate.getByRole("button", { name: "Close", exact: true }).click();
  await sleep(300);
  const open_ = await page.getByRole("dialog").count();
  const screen = await screenIs(page);
  await context.close();
  assert.equal(open_, 0);
  assert.equal(screen, "home");
});

await check("Back from the photo looks goes to the camera, not home", async () => {
  const { context, page } = await open();
  await button(page, "Camera").click();
  await page.locator('main[data-screen="camera"]').waitFor();
  await sleep(500);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(page, "Photos").click()]);
  await chooser.setFiles(picture);
  await page.locator('main[data-screen="looks"]').waitFor();
  await androidBack(page);
  const first = await screenIs(page);
  await androidBack(page);
  const second = await screenIs(page);
  await context.close();
  assert.equal(first, "camera");
  assert.equal(second, "home");
});

await check("Back from the print preview goes to the drawing", async () => {
  const { context, page } = await open();
  await toDraw(page);
  const sheet = await boxOf(page.locator(".draw .sheet"));
  await page.mouse.move(sheet.x + 50, sheet.y + 80);
  await page.mouse.down();
  await page.mouse.move(sheet.x + 250, sheet.y + 300, { steps: 8 });
  await page.mouse.up();
  await button(page, "Print!").click();
  await page.locator('main[data-screen="preview"]').waitFor();
  await androidBack(page);
  const screen = await screenIs(page);
  await context.close();
  assert.equal(screen, "draw");
});

await check("Back closes an open tray or the text editor first, then leaves the drawing", async () => {
  const { context, page } = await open();
  await toDraw(page);
  // The brush is already chosen, so one tap opens its tray.
  await button(page, "Brush").click();
  await page.locator(".brush-tray").waitFor();
  await androidBack(page);
  const tray = await page.locator(".brush-tray").count();
  const afterTray = await screenIs(page);
  await button(page, "Words").click();
  const sheet = await boxOf(page.locator(".draw .sheet"));
  await page.mouse.click(sheet.x + sheet.width / 2, sheet.y + sheet.height / 2);
  await page.locator(".text-editor-layer.open").waitFor();
  await androidBack(page);
  const editor = await page.locator(".text-editor-layer.open").count();
  const afterEditor = await screenIs(page);
  await androidBack(page);
  const last = await screenIs(page);
  await context.close();
  assert.equal(tray, 0, "tray closed");
  assert.equal(afterTray, "draw", "still drawing");
  assert.equal(editor, 0, "editor closed");
  assert.equal(afterEditor, "draw", "still drawing");
  assert.equal(last, "home", "then home");
});

await check("Back while printing does nothing", async () => {
  const { context, page } = await open();
  await page.goto(preview.url + "?sim=1", { waitUntil: "networkidle" });
  await sleep(600);
  await toDraw(page);
  const sheet = await boxOf(page.locator(".draw .sheet"));
  await page.mouse.move(sheet.x + 50, sheet.y + 80);
  await page.mouse.down();
  await page.mouse.move(sheet.x + 250, sheet.y + 300, { steps: 8 });
  await page.mouse.up();
  await button(page, "Print!").click();
  await page.locator('main[data-screen="preview"]').waitFor();
  await page.locator(".prev .big").click();
  // The simulated printer: connect, then name the label size.
  const connect = page.locator(".connect-sheet");
  await connect.waitFor();
  await connect.locator('[data-action="connect"]').click();
  await connect.locator(".label-question").waitFor({ timeout: 8000 });
  await connect.locator(".label-choice").first().click();
  await page.locator('main[data-screen="printing"]').waitFor({ timeout: 15000 });
  await androidBack(page);
  const screen = await screenIs(page);
  await context.close();
  assert.equal(screen, "printing");
});

await browser.close();
await preview.stop();
console.log(failed ? `${failed} back checks FAILED` : "all back checks passed");
process.exitCode = failed ? 1 : 0;
