import assert from "node:assert/strict";
import { join } from "node:path";
import {
  boxOf,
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

async function newPage(width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await gotoApp(page, preview.url);
  return { context, page };
}

try {
  // Home layout at the measured sizes.
  const homeLayouts = [
    {
      size: [412, 915],
      gear: { x: 12, y: 8, width: 56, height: 56 },
      dotty: { x: 344, y: 8, width: 56, height: 56 },
      pics: { x: 278, y: 8, width: 56, height: 56 },
      hero: { x: 117, y: 200, width: 178, height: 196 },
      draw: { x: 12, y: 397, width: 388, height: 157 },
      colour: { x: 12, y: 568, width: 388, height: 157 },
      camera: { x: 12, y: 740, width: 388, height: 157 },
    },
    {
      size: [390, 664],
      gear: { x: 12, y: 8, width: 56, height: 56 },
      hero: { x: 117, y: 126, width: 156, height: 172 },
      draw: { x: 12, y: 301, width: 366, height: 106 },
      colour: { x: 12, y: 421, width: 366, height: 106 },
      camera: { x: 12, y: 540, width: 366, height: 106 },
    },
    {
      size: [844, 340],
      hero: { x: 350, y: 4, width: 145, height: 159 },
      draw: { x: 12, y: 169, width: 264, height: 153 },
      colour: { x: 290, y: 169, width: 264, height: 153 },
      camera: { x: 568, y: 169, width: 264, height: 153 },
    },
    {
      size: [1180, 746],
      hero: { x: 458, y: 95, width: 264, height: 291 },
      draw: { x: 20, y: 387, width: 371, height: 341 },
      colour: { x: 405, y: 387, width: 371, height: 341 },
      camera: { x: 789, y: 387, width: 371, height: 341 },
    },
  ];
  for (const l of homeLayouts) {
    const { context, page } = await newPage(l.size[0], l.size[1]);
    await page.locator(".screen.home").waitFor();
    await page.waitForTimeout(600);
    if (l.gear) near(await boxOf(page.getByRole("button", { name: "For grown-ups" })), l.gear, 4, "gear");
    if (l.dotty) near(await boxOf(page.getByRole("button", { name: "Dotty" })), l.dotty, 4, "dotty");
    if (l.pics) near(await boxOf(page.getByRole("button", { name: "My pictures" })), l.pics, 4, "pics");
    near(await boxOf(page.locator(".hero")), l.hero, 4, "big Dotty");
    near(await boxOf(page.getByRole("button", { name: "Draw", exact: true })), l.draw, 4, "Draw card");
    if (l.colour) near(await boxOf(page.getByRole("button", { name: "Colour in" })), l.colour, 4, "Colour card");
    if (l.camera) near(await boxOf(page.getByRole("button", { name: "Camera" })), l.camera, 4, "Camera card");
    console.log(`home layout ok: ${l.size.join("x")}`);
    await context.close();
  }

  // Sketches layout: categories, seasonal order, columns, tiles.
  for (const [width, height, cols] of [
    [390, 664, 2],
    [412, 915, 2],
    [844, 340, 4],
    [1180, 746, 6],
    [820, 1106, 4],
  ]) {
    const { context, page } = await newPage(width, height);
    await page.getByRole("button", { name: "Colour in" }).click();
    await page.locator(".sketch-grid .sketch-tile").first().waitFor();
    const month = await page.evaluate(() => new Date().getMonth());
    const expectedFirst = month === 11 ? "party" : month === 9 ? "fairy" : "animals";
    const cats = page.locator(".cat-row .cat");
    assert.equal(await cats.count(), 10, "10 categories");
    assert.equal(await cats.first().getAttribute("data-category"), expectedFirst, "seasonal first category");
    const back = await boxOf(page.locator(".sketch-top > .btn"));
    assert.ok(Math.abs(back.width - 72) <= 2 && Math.abs(back.height - 72) <= 2, "back 72");
    const firstCat = await boxOf(cats.first());
    assert.ok(Math.abs(firstCat.height - 72) <= 2, "category 72 high");
    const row = await page.locator(".cat-row").evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      overflowX: getComputedStyle(el).overflowX,
    }));
    assert.equal(row.overflowX, "auto", "category row overflow auto");
    if (width < 1100) assert.ok(row.scrollWidth > row.clientWidth, "category row scrolls sideways");
    const gridCols = await page.locator(".sketch-grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    assert.equal(gridCols, cols, `${width}x${height} grid columns`);
    const tile = await boxOf(page.locator(".sketch-tile").nth(1));
    assert.ok(Math.abs(tile.width - tile.height) <= 1, "tile square");
    const img = await boxOf(page.locator(".sketch-tile").nth(1).locator("img"));
    assert.ok(Math.abs(img.width / tile.width - 0.8) <= 0.03, `sketch fills 80% (${img.width / tile.width})`);
    console.log(`sketches layout ok: ${width}x${height} (${cols} cols)`);
    await context.close();
  }

  // Three taps from home: Colour in -> first sketch -> tap page to fill.
  {
    const { context, page } = await newPage(412, 915);
    const cdp = await context.newCDPSession(page);
    const tapCenter = async (locator) => {
      const b = await boxOf(locator);
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    await tapCenter(page.getByRole("button", { name: "Colour in" })); // tap 1
    await page.locator(".sketch-grid .sketch-tile").first().waitFor();
    await tapCenter(page.locator(".sketch-grid .sketch-tile").nth(1)); // tap 2: first real sketch
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.waitForTimeout(250);
    const linesPixels = await page.evaluate(() => {
      const c = document.querySelector('canvas[data-layer="lines"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    assert.ok(linesPixels > 1000, `sketch drawn on lines layer (${linesPixels})`);
    assert.ok((await page.getByRole("button", { name: "Paint bucket", exact: true }).getAttribute("class")).includes("on"), "fill tool selected");
    assert.equal(await page.getByRole("button", { name: "orange" }).getAttribute("aria-pressed"), "true", "orange crayon selected");
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    await page.touchscreen.tap(sheet.x + sheet.width / 2, sheet.y + sheet.height / 2); // tap 3: fill
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas[data-layer="paint"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n > 5000;
    }, undefined, { timeout: 8000 });
    console.log("sketch opened and coloured in 3 taps ok");
    await context.close();
  }

  // Stamps tray: 12 tabs, letters (26), numbers (10), sizes 3, stamps draw on lines, undo covers stamps.
  {
    const { context, page } = await newPage(412, 915);
    const cdp = await context.newCDPSession(page);
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    const center = [sheet.x + sheet.width / 2, sheet.y + sheet.height / 2];
    const linesCount = () =>
      page.evaluate(() => {
        const c = document.querySelector('canvas[data-layer="lines"]');
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
        return n;
      });

    await page.getByRole("button", { name: "Stamps", exact: true }).click();
    const tray = page.getByRole("dialog", { name: "Stamps" });
    await tray.waitFor();
    assert.equal(await tray.getByRole("tab").count(), 12, "10 categories + letters + numbers");
    assert.equal(await tray.locator(".size-choice").count(), 3, "three stamp sizes");
    await tray.getByRole("tab", { name: "Letters" }).click();
    assert.equal(await tray.locator(".stamp-choice").count(), 26, "26 English letters");
    await tray.getByRole("button", { name: "A", exact: true }).click();
    await tray.waitFor({ state: "detached" });
    await touchStroke(cdp, [center]);
    await page.waitForTimeout(120);
    const afterLetter = await linesCount();
    assert.ok(afterLetter > 50, `letter stamp drawn (${afterLetter})`);
    assert.equal(await page.getByRole("button", { name: "One step back" }).isDisabled(), false, "undo enabled after stamp");
    await page.getByRole("button", { name: "One step back" }).click();
    await page.waitForTimeout(80);
    assert.equal(await linesCount(), 0, "undo removes stamp");

    await page.getByRole("button", { name: "Stamps", exact: true }).click();
    await tray.waitFor();
    await tray.getByRole("tab", { name: "Numbers" }).click();
    assert.equal(await tray.locator(".stamp-choice").count(), 10, "10 digits");
    await tray.locator(".size-choice").nth(2).click();
    assert.equal(await tray.locator(".size-choice").nth(2).getAttribute("aria-pressed"), "true", "stamp size changes");
    await tray.getByRole("tab", { name: "Animals" }).click();
    await tray.locator(".stamp-choice").first().click();
    await tray.waitFor({ state: "detached" });
    await touchStroke(cdp, [center]);
    await page.waitForTimeout(150);
    assert.ok((await linesCount()) > 200, "sketch stamp drawn");
    console.log("stamps, letters and numbers ok");
    await context.close();
  }

  // Gear: short tap wiggles; hold 2 s opens parents.
  {
    const { context, page } = await newPage(412, 915);
    const gear = page.getByRole("button", { name: "For grown-ups" });
    const g = await boxOf(gear);
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(100);
    await page.mouse.up();
    await page.waitForTimeout(50);
    assert.ok((await gear.getAttribute("class")).includes("wiggle"), "short tap wiggles");
    assert.equal(await page.locator(".screen.home").count(), 1, "short tap stays home");
    await page.mouse.down();
    await page.waitForTimeout(2150);
    await page.mouse.up();
    const gate = page.getByRole("dialog", { name: "Solve to open the grown-ups area" });
    await gate.waitFor();
    const q = (await gate.locator(".gate-question").textContent()) || "";
    const m = q.match(/(\d+)\s*×\s*(\d+)/);
    const answer = Number(m[1]) * Number(m[2]);
    for (const digit of String(answer)) await gate.locator(".gate-key", { hasText: new RegExp("^" + digit + "$") }).click();
    await page.locator('main[data-screen="parents"]').waitFor();
    console.log("gear hold opens gate, solving opens parents, short tap wiggles ok");
    await context.close();
  }

  // Screenshots for visual validation at the four required sizes.
  for (const [width, height] of [
    [390, 664],
    [412, 915],
    [844, 340],
    [1180, 746],
  ]) {
    const { context, page } = await newPage(width, height);
    await page.locator(".screen.home").waitFor();
    await page.screenshot({ path: join(screenshotDir(), `phase3-home-${width}x${height}.png`) });
    await page.getByRole("button", { name: "Colour in" }).click();
    await page.locator(".sketch-grid .sketch-tile").first().waitFor();
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(screenshotDir(), `phase3-sketches-${width}x${height}.png`) });
    await context.close();
  }
  console.log("phase 3 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
