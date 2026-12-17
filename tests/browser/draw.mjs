import assert from "node:assert/strict";
import { join } from "node:path";
import {
  boxOf,
  enterDraw,
  gotoApp,
  launchBrowser,
  near,
  paintPixelCount,
  screenshotDir,
  startPreview,
  touchStroke,
} from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();

try {
  // Measured positions from SPEC 6.3 (table). Page and key controls must match within 4 px.
  const layouts = [
    {
      name: "Android phone 412x915",
      size: [412, 915],
      page: { x: 12, y: 82, width: 388, height: 621 },
      print: { x: 294, y: 12, width: 106, height: 56 },
      crayons: { y: 713 },
      crayon: { height: 56 },
      tools: { y: 843 },
      toolBtn: { width: 60, height: 60 },
    },
    {
      name: "iPhone 390x664",
      size: [390, 664],
      page: { x: 59, y: 82, width: 271, height: 434 },
      print: { x: 272, y: 12, width: 106, height: 56 },
      crayons: { y: 526 },
      crayon: { height: 56 },
      tools: { y: 592 },
      toolBtn: { width: 56, height: 56 },
    },
    {
      name: "Small phone 360x560",
      size: [360, 560],
      page: { x: 76, y: 82, width: 209, height: 334 },
      print: { x: 242, y: 12, width: 106, height: 56 },
      crayons: { y: 426 },
      crayon: { height: 56 },
      tools: { y: 492 },
      toolBtn: { width: 53, height: 53 },
    },
    {
      name: "Sideways phone 844x340",
      size: [844, 340],
      page: { x: 141, y: 8, width: 518, height: 324 },
      print: { x: 726, y: 8, width: 106, height: 56 },
      crayons: { x: 668 },
      crayon: { height: 57 },
      tools: { x: 12 },
      toolBtn: { width: 56, height: 56 },
    },
    {
      name: "Sideways tablet 1180x746",
      size: [1180, 746],
      page: { x: 120, y: 153, width: 864, height: 540 },
      print: { x: 1000, y: 8, width: 160, height: 84 },
      crayons: { x: 1000 },
      crayon: {},
      tools: { x: 20 },
      toolBtn: { width: 84, height: 84 },
    },
    {
      name: "Upright tablet 820x1106",
      size: [820, 1106],
      page: { x: 162, y: 112, width: 496, height: 794 },
      print: { x: 640, y: 10, width: 160, height: 84 },
      crayons: { y: 922 },
      crayon: { height: 76 },
      tools: { y: 1014 },
      toolBtn: { width: 84, height: 84 },
    },
  ];

  for (const layout of layouts) {
    const context = await browser.newContext({
      viewport: { width: layout.size[0], height: layout.size[1] },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await enterDraw(page);
    await page.waitForTimeout(300);

    const pageBox = await boxOf(page.locator(".screen.draw .sheet"));
    near(pageBox, layout.page, 4, `${layout.name} page`);
    near(await boxOf(page.locator(".screen.draw .top .btn.go")), layout.print, 4, `${layout.name} print`);
    near(await boxOf(page.locator(".screen.draw .crayons")), layout.crayons, 4, `${layout.name} crayons`);
    near(await boxOf(page.locator(".screen.draw .crayon").first()), layout.crayon, 4, `${layout.name} crayon`);
    near(await boxOf(page.locator(".screen.draw .tools")), layout.tools, 4, `${layout.name} tools`);
    near(await boxOf(page.locator(".screen.draw .tools .btn").first()), layout.toolBtn, 4, `${layout.name} toolBtn`);
    console.log(`layout ok: ${layout.name}`);
    await context.close();
  }

  // Touch drawing, fill and undo at 412 x 915.
  {
    const context = await browser.newContext({
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await enterDraw(page);
    const cdp = await context.newCDPSession(page);
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    const px = (fx, fy) => [sheet.x + sheet.width * fx, sheet.y + sheet.height * fy];

    const undo = page.getByRole("button", { name: "One step back" });
    assert.equal(await undo.isDisabled(), true, "undo starts disabled");
    assert.equal(await paintPixelCount(page), 0, "empty page has no paint");

    // One-finger touch stroke.
    await touchStroke(cdp, [px(0.25, 0.3), px(0.4, 0.35), px(0.55, 0.4), px(0.7, 0.45)]);
    await page.waitForTimeout(100);
    const strokePixels = await paintPixelCount(page);
    assert.ok(strokePixels > 500, `touch stroke painted pixels (${strokePixels})`);
    assert.equal(await undo.isDisabled(), false, "undo enabled after stroke");

    // Undo removes the stroke.
    await undo.click();
    await page.waitForTimeout(80);
    assert.equal(await paintPixelCount(page), 0, "undo removed stroke");
    assert.equal(await undo.isDisabled(), true, "undo disabled again");

    // Draw a stroke, then fill the background with the chosen colour using a touch tap.
    await touchStroke(cdp, [px(0.2, 0.2), px(0.35, 0.22), px(0.5, 0.2)]);
    await page.waitForTimeout(80);
    const beforeFill = await paintPixelCount(page);
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    await touchStroke(cdp, [px(0.8, 0.8)]);
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas[data-layer="paint"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n > c.width * c.height * 0.8;
    }, undefined, { timeout: 8000 });
    const afterFill = await paintPixelCount(page);
    assert.ok(afterFill > beforeFill * 4, `fill painted a large area (${beforeFill} -> ${afterFill})`);

    await undo.click();
    await page.waitForTimeout(80);
    assert.equal(await paintPixelCount(page), beforeFill, "undo removed fill only");

    // Brush tray: select brush, second tap opens tray, choose marker and size.
    await page.getByRole("button", { name: "Brush", exact: true }).click();
    await page.getByRole("button", { name: "Brush", exact: true }).click();
    const tray = page.getByRole("dialog", { name: "Brush", exact: true });
    await tray.waitFor();
    assert.equal(await tray.locator(".btn").count(), 4, "four brushes in tray");
    assert.equal(await tray.locator(".size-choice").count(), 3, "three sizes in tray");
    await tray.getByRole("button", { name: "Marker" }).click();
    assert.equal(await tray.count(), 0, "tray closes after choosing");
    // Tapping outside closes the tray.
    await page.getByRole("button", { name: "Brush", exact: true }).click();
    await tray.waitFor();
    await page.locator(".tray-backdrop").click({ position: { x: 4, y: 4 } });
    assert.equal(await tray.count(), 0, "outside tap closes tray");
    await page.getByRole("button", { name: "Brush", exact: true }).click();
    await tray.waitFor();
    await page.locator(".tray-backdrop").click({ position: { x: 4, y: 4 } });

    // Eraser second tap shows sizes.
    await page.getByRole("button", { name: "Eraser", exact: true }).click();
    await page.getByRole("button", { name: "Eraser", exact: true }).click();
    const eraserTray = page.getByRole("dialog", { name: "Eraser", exact: true });
    await eraserTray.waitFor();
    assert.equal(await eraserTray.locator(".size-choice").count(), 3, "three eraser sizes");
    await page.locator(".tray-backdrop").click({ position: { x: 4, y: 4 } });

    // Crayon returns from eraser to last brush.
    await page.getByRole("button", { name: "yellow" }).click();
    const isBrushSelected = await page.getByRole("button", { name: "Brush", exact: true }).getAttribute("class");
    assert.ok(isBrushSelected.includes("on"), "crayon switches back to brush");

    // Screenshot at this required size with some colour.
    await page.mouse.move(sheet.x + 40, sheet.y + 60);
    await page.mouse.down();
    await page.mouse.move(sheet.x + 160, sheet.y + 120, { steps: 6 });
    await page.mouse.up();
    await page.screenshot({ path: join(screenshotDir(), "phase2-412x915.png") });
    await context.close();
    console.log("touch drawing, fill, undo, trays ok");
  }

  // Big paper on 390 x 664: page grows to 366 x 586 with 12 px side margins.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await enterDraw(page);
    await page.getByRole("button", { name: "Big paper", exact: true }).click();
    await page.locator(".screen.draw.big-paper").waitFor();
    const bigBox = await boxOf(page.locator(".screen.draw .sheet"));
    assert.ok(Math.abs(bigBox.x - 12) <= 2, `big paper left margin ${bigBox.x}`);
    assert.ok(Math.abs(bigBox.width - 366) <= 4, `big paper width ${bigBox.width}`);
    assert.ok(Math.abs(bigBox.height - 586) <= 4, `big paper height ${bigBox.height}`);
    const floats = page.locator(".big-controls .btn");
    assert.equal(await floats.count(), 4, "four floating buttons: crayon, line thickness, undo, leave");
    const opacity = await floats.first().evaluate((el) => getComputedStyle(el).opacity);
    assert.ok(Math.abs(Number(opacity) - 0.9) < 0.02, `floating opacity ${opacity}`);
    // Current crayon opens 4 x 3 sheet.
    await page.locator(".big-controls .float.left").click();
    const sheet = page.getByRole("dialog", { name: "Crayon", exact: true });
    await sheet.waitFor();
    assert.equal(await sheet.locator(".crayon").count(), 12, "12 crayons in big paper sheet");
    const cols = await sheet.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    assert.equal(cols, 4, "4 columns");
    await sheet.getByRole("button", { name: "blue" }).click();
    assert.equal(await sheet.count(), 0, "crayon sheet closes");
    await page.locator(".big-controls .float.right").click();
    assert.equal(await page.locator(".screen.draw.big-paper").count(), 0, "left big paper");
    await context.close();
    console.log("big paper ok");
  }

  // Required viewport screenshots for visual validation.
  for (const [width, height] of [
    [390, 664],
    [412, 915],
    [844, 340],
    [1180, 746],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await enterDraw(page);
    const box = await boxOf(page.locator(".screen.draw .sheet"));
    // Draw a small sample so the page and selected crayon are visible.
    await page.getByRole("button", { name: "red" }).click();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.42, { steps: 8 });
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.62, { steps: 8 });
    await page.mouse.up();
    await page.getByRole("button", { name: "blue" }).click();
    await page.mouse.move(box.x + box.width * 0.32, box.y + box.height * 0.72);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.78, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    await page.screenshot({ path: join(screenshotDir(), `phase2-${width}x${height}.png`) });
    await context.close();
  }
  console.log("screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
