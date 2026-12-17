import assert from "node:assert/strict";
import { join } from "node:path";
import {
  boxOf,
  gotoApp,
  launchBrowser,
  near,
  screenshotDir,
  startPreview,
  touchStroke,
} from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();

async function newPage(width, height, label) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  if (label) {
    await context.addInitScript((l) => localStorage.setItem("dotty.label", JSON.stringify(l)), label);
  }
  const page = await context.newPage();
  await gotoApp(page, preview.url);
  return { context, page };
}

async function drawAndPreview(page, { fill = true } = {}) {
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await page.locator(".screen.draw .sheet canvas").first().waitFor();
  const sheet = await boxOf(page.locator(".screen.draw .sheet"));
  if (fill) {
    // Fill the page with orange so the preview shows vivid patterns.
    await page.getByRole("button", { name: "orange" }).click();
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    await page.mouse.click(sheet.x + sheet.width * 0.5, sheet.y + sheet.height * 0.5);
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas[data-layer="paint"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n > c.width * c.height * 0.8;
    });
  } else {
    await page.getByRole("button", { name: "red" }).click();
    await page.mouse.move(sheet.x + sheet.width * 0.3, sheet.y + sheet.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.6, sheet.y + sheet.height * 0.5, { steps: 6 });
    await page.mouse.up();
  }
  await page.getByRole("button", { name: "Print!", exact: true }).click();
  await page.locator(".screen.prev .label").waitFor();
}

function dotStats(page) {
  return page.evaluate(() => {
    const c = document.querySelector(".preview-dots");
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let black = 0, other = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] !== 255) other++;
      else if (d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0) black++;
      else if (!(d[i] === 255 && d[i + 1] === 255 && d[i + 2] === 255)) other++;
    }
    return { width: c.width, height: c.height, black, other, total: c.width * c.height };
  });
}

try {
  // Measured preview positions and magic wipe at 412 x 915.
  {
    const { context, page } = await newPage(412, 915);
    await drawAndPreview(page);
    near(await boxOf(page.locator(".prev .label")), { x: 39, y: 122, width: 334, height: 556 }, 4, "preview label 412x915");
    near(await boxOf(page.locator(".prev .big")), { x: 26, width: 360, height: 84 }, 4, "print button");
    // Magic wipe starts in colour mode, then turns to dots after 600 ms.
    const clip0 = await page.locator(".preview-dots").evaluate((el) => el.style.clipPath);
    assert.ok(clip0.includes("100%"), `dots hidden at entry (${clip0})`);
    await page.waitForTimeout(1900);
    const clip1 = await page.locator(".preview-dots").evaluate((el) => el.style.clipPath);
    assert.ok(clip1.includes("0%") && !clip1.includes("100%"), `dots revealed after wipe (${clip1})`);
    // Tapping toggles colours -> dots -> colours.
    const hit = page.locator(".label-hit");
    await hit.click({ force: true });
    await page.waitForTimeout(520);
    assert.ok((await page.locator(".preview-dots").evaluate((el) => el.style.clipPath)).includes("100%"), "tap shows colours");
    await hit.click({ force: true });
    await page.waitForTimeout(520);
    assert.ok((await page.locator(".preview-dots").evaluate((el) => el.style.clipPath)).includes("0%"), "tap returns to dots");
    // Canvas is pure black/white, pixelated and the right tall orientation.
    const stats = await dotStats(page);
    assert.equal(stats.width, 240, "tall preview width in dots");
    assert.equal(stats.height, 384, "tall preview height in dots");
    assert.equal(stats.other, 0, "only pure black and white dots");
    assert.ok(stats.black > 1000, "drawing visible");
    const rendering = await page.locator(".preview-dots").evaluate((el) => getComputedStyle(el).imageRendering);
    assert.equal(rendering, "pixelated");
    const canvasBox = await boxOf(page.locator(".preview-dots"));
    const labelBox = await boxOf(page.locator(".prev .label"));
    assert.ok(Math.abs(canvasBox.width - labelBox.width) <= 2, "canvas fills label width");
    assert.ok(Math.abs(canvasBox.height - labelBox.height * 0.96) <= 3, "96% printable share on 50 mm side");
    // Copies: 1..3 with small sticker marks.
    assert.equal(await page.locator(".copy-number").textContent(), "1");
    assert.equal(await page.locator(".copy-stickers i").count(), 1);
    await page.getByRole("button", { name: "One more" }).click();
    await page.getByRole("button", { name: "One more" }).click();
    assert.equal(await page.locator(".copy-number").textContent(), "3");
    assert.equal(await page.locator(".copy-stickers i").count(), 3);
    assert.equal(await page.getByRole("button", { name: "One more" }).isDisabled(), true);
    await page.getByRole("button", { name: "One less" }).click();
    assert.equal(await page.locator(".copy-number").textContent(), "2");
    // Pencil returns to drawing with the picture intact.
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    const paintPixels = await page.evaluate(() => {
      const c = document.querySelector('canvas[data-layer="paint"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    assert.ok(paintPixels > 100000, "drawing kept after returning with pencil");
    console.log("preview layout, wipe, copies and pencil ok");
    await context.close();
  }

  // Sideways phone measured label position (51, 27, 475 x 285) and wide picture not rotated.
  {
    const { context, page } = await newPage(844, 340);
    await drawAndPreview(page);
    near(await boxOf(page.locator(".prev .label")), { x: 51, y: 27, width: 475, height: 285 }, 5, "preview label 844x340");
    const stats = await dotStats(page);
    assert.equal(stats.width, 384);
    assert.equal(stats.height, 240);
    console.log("sideways preview layout ok");
    await context.close();
  }

  // Other label sizes and round label: check label aspect, margins and round mask.
  for (const [label, ratio, pw, ph, round] of [
    [{ id: "40x30", widthMm: 40, heightMm: 30, round: false }, 30 / 40, 100, 100, false],
    [{ id: "50x50", widthMm: 50, heightMm: 50, round: false }, 1, 96, 100, false],
    [{ id: "40x60", widthMm: 40, heightMm: 60, round: false }, 40 / 60, 100, 100, false],
    [{ id: "50x80", widthMm: 50, heightMm: 80, round: false }, 50 / 80, 96, 100, false],
    [{ id: "50round", widthMm: 50, heightMm: 50, round: true }, 1, 96, 100, true],
    [{ id: "custom", widthMm: 30, heightMm: 40, round: false }, 30 / 40, 100, 100, false],
  ]) {
    const { context, page } = await newPage(412, 915, label);
    await drawAndPreview(page);
    const lb = await boxOf(page.locator(".prev .label"));
    assert.ok(Math.abs(lb.width / lb.height - ratio) <= 0.03, `${label.id} label aspect ${lb.width / lb.height} vs ${ratio}`);
    const cb = await boxOf(page.locator(".preview-dots"));
    assert.ok(Math.abs(cb.width - lb.width * (pw / 100)) <= 3, `${label.id} canvas width share`);
    assert.ok(Math.abs(cb.height - lb.height * (ph / 100)) <= 3, `${label.id} canvas height share`);
    const radius = await page.locator(".prev .label").evaluate((el) => getComputedStyle(el).borderRadius);
    if (round) {
      assert.ok(radius.includes("50%") || parseFloat(radius) >= lb.width / 2 - 1, `round radius ${radius}`);
      const corner = await page.evaluate(() => {
        const c = document.querySelector(".preview-dots");
        const ctx = c.getContext("2d");
        return [ctx.getImageData(0, 0, 1, 1).data[0], ctx.getImageData(c.width - 1, c.height - 1, 1, 1).data[0]];
      });
      assert.deepEqual(corner, [255, 255], "round corners white");
    } else {
      assert.ok(!radius.includes("50%"), `${label.id} not round`);
    }
    console.log(`label ${label.id} preview ok`);
    await context.close();
  }

  // Required viewport screenshots for visual validation (default and round, plus sideways).
  for (const [width, height] of [
    [390, 664],
    [412, 915],
    [844, 340],
    [1180, 746],
  ]) {
    const { context, page } = await newPage(width, height);
    await drawAndPreview(page);
    await page.waitForTimeout(1900);
    await page.screenshot({ path: join(screenshotDir(), `phase4-preview-${width}x${height}.png`) });
    await context.close();
  }
  {
    const roundLabel = { id: "50round", widthMm: 50, heightMm: 50, round: true };
    const { context, page } = await newPage(412, 915, roundLabel);
    await drawAndPreview(page);
    await page.waitForTimeout(1900);
    await page.screenshot({ path: join(screenshotDir(), "phase4-preview-round.png") });
    await context.close();
  }
  console.log("phase 4 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
