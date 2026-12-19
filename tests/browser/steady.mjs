// When Android shows its bars for a moment, the window gets a little shorter: Dotty must not jump.
import assert from "node:assert/strict";
import { boxOf, launchBrowser, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
const page = await context.newPage();
const where = async () => ({
  print: await boxOf(page.getByRole("button", { name: "Print!", exact: true })),
  sheet: await boxOf(page.locator(".draw .sheet")),
  tools: await boxOf(page.locator(".draw .tools")),
});
try {
  await page.goto(preview.url, { waitUntil: "networkidle" });
  await sleep(600);
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await page.locator('main[data-screen="draw"]').waitFor();
  await sleep(500);
  const before = await where();

  // The bars show: 37 px shorter, as measured on a Galaxy phone, then gone again after about 3 s.
  await page.setViewportSize({ width: 412, height: 878 });
  await sleep(400);
  const during = await where();
  await page.setViewportSize({ width: 412, height: 915 });
  await sleep(400);
  const after = await where();
  assert.deepEqual(during, before, "nothing moves while the bars show");
  assert.deepEqual(after, before, "nothing moves when they go");

  // A shorter window that stays shorter: Dotty adapts after a few seconds.
  await page.setViewportSize({ width: 412, height: 878 });
  await sleep(4600);
  const lasting = await where();
  assert.ok(lasting.tools.y + lasting.tools.height <= 878 + 0.5, `tools fit the shorter window: ${JSON.stringify(lasting.tools)}`);

  // Turning the phone: at once.
  await page.setViewportSize({ width: 915, height: 412 });
  await sleep(500);
  const sideways = await boxOf(page.locator("main.screen"));
  assert.ok(Math.abs(sideways.height - 412) < 1, `sideways at once: ${sideways.height}`);
  console.log("steady: no jump while Android's bars come and go; lasting changes and turning still adapt");
} finally {
  await context.close();
  await browser.close();
  await preview.stop();
}
