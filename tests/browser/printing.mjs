import assert from "node:assert/strict";
import { join } from "node:path";
import {
  boxOf,
  gotoApp,
  launchBrowser,
  screenshotDir,
  startPreview,
} from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();
const ROLL = { id: "50x30", widthMm: 50, heightMm: 30, round: false };
const ROLLS = JSON.stringify({ "10262260": ROLL });

async function newSimPage({ width = 412, height = 915, query = "?sim=1", init = [], seedRoll = true } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: false,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(({ rolls, seed }) => {
    localStorage.setItem("dotty.rollLabels", seed ? rolls : "{}");
    localStorage.setItem("dotty.label", JSON.stringify({ id: "50x30", widthMm: 50, heightMm: 30, round: false }));
  }, { rolls: ROLLS, seed: seedRoll });
  for (const fn of init) await context.addInitScript(fn);
  const page = await context.newPage();
  await gotoApp(page, preview.url + query);
  return { context, page };
}

async function drawAndOpenPreview(page) {
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await page.locator(".screen.draw .sheet canvas").first().waitFor();
  const sheet = await boxOf(page.locator(".screen.draw .sheet"));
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
  await page.getByRole("button", { name: "Print!", exact: true }).click();
  await page.locator(".screen.prev .label").waitFor();
  await page.waitForTimeout(1900);
}

try {
  // Full simulated print from preview: connect sheet -> label question -> prints -> done -> again.
  {
    const { context, page } = await newSimPage({ seedRoll: false });
    await drawAndOpenPreview(page);
    const previewBits = await page.evaluate(() => {
      const c = document.querySelector(".preview-dots");
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      const bits = [];
      for (let i = 0; i < d.length; i += 4) bits.push(d[i] === 0 ? 1 : 0);
      return { width: c.width, height: c.height, bits };
    });
    await page.locator(".prev .big").click();
    const sheet = page.locator(".connect-sheet");
    await sheet.waitFor();
    assert.equal(await sheet.locator(".power-picture").count(), 1, "power button picture shown");
    assert.ok((await sheet.locator(".sr-only").textContent()).length > 0, "Dotty speaks connect line");
    // Help link expands instructions and show-all button.
    await sheet.getByRole("button", { name: "The printer is not in the list" }).click();
    await sheet.getByText("Close the NIIMBOT app on all phones").waitFor();
    assert.equal(await sheet.getByRole("button", { name: "Show all Bluetooth devices" }).count(), 1);
    await sheet.locator('[data-action="connect"]').click();
    // Label question follows because the roll has no remembered size yet.
    await sheet.locator(".label-question").waitFor({ timeout: 8000 });
    const choices = sheet.locator(".label-choice");
    assert.equal(await choices.count(), 6, "six label shapes");
    const shape50x30 = await boxOf(choices.nth(0).locator(".label-shape"));
    const shape50x80 = await boxOf(choices.nth(4).locator(".label-shape"));
    assert.ok(Math.abs(shape50x30.width / shape50x30.height - 50 / 30) < 0.1, "label shape true proportion 50x30");
    assert.ok(Math.abs(shape50x80.width / shape50x80.height - 50 / 80) < 0.15, "label shape true proportion 50x80");
    await choices.nth(0).click();
    // Sheet closes after 1 s and printing starts automatically because size and resolution did not change.
    await sheet.waitFor({ state: "detached", timeout: 5000 });
    await page.locator('main[data-screen="printing"]').waitFor({ timeout: 5000 });
    await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
    const pageNow = await page.evaluate(() => {
      const sim = window.__dottySim;
      const p = sim.pages[0];
      return {
        pages: sim.pages.length,
        width: p.width,
        height: p.height,
        bits: Array.from(p.bits),
      };
    });
    assert.equal(pageNow.pages, 1, "one simulated page printed");
    assert.equal(pageNow.width, 384);
    assert.equal(pageNow.height, 240);
    // Exact same Bitmap1 as the preview, only turned 90 degrees clockwise.
    const turned = new Array(previewBits.width * previewBits.height);
    for (let y = 0; y < previewBits.height; y++) {
      for (let x = 0; x < previewBits.width; x++) {
        turned[x * previewBits.height + (previewBits.height - 1 - y)] = previewBits.bits[y * previewBits.width + x];
      }
    }
    assert.deepEqual(pageNow.bits, turned, "printed dots equal the preview (turned)");
    const strip = await boxOf(page.locator(".print-strip"));
    assert.ok(strip.width > 0 && strip.height > 0, "printed label strip visible");
    await page.locator('.print-actions [data-action="again"]').waitFor({ timeout: 4000 });
    await page.locator('.print-actions [data-action="again"]').click();
    await page.locator(".screen.prev .label").waitFor();
    const printBtn = page.locator(".prev .big");
    assert.equal(await printBtn.isDisabled(), true, "print locked after printing");
    await page.waitForTimeout(2100);
    assert.equal(await printBtn.isDisabled(), false, "print unlock after 3 s");
    // Roll size remembered for this barcode.
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("dotty.rollLabels")));
    assert.equal(saved["10262260"].widthMm, 50);
    console.log("simulated print, label question, exact dots, lock and roll memory ok");
    await context.close();
  }

  // Each problem shows its scene and retry recovers (tooHot waits 20 s).
  const problemIcons = {
    coverOpen: "1F6AA",
    noPaper: "1F9FB",
    lowBattery: "1F50B",
    tooHot: "1F321",
    disconnected: "1F4A4",
    busy: "1F504",
    unknown: "1F504",
  };
  for (const problem of Object.keys(problemIcons)) {
    const { context, page } = await newSimPage({ query: `?sim=1&problem=${problem}` });
    await drawAndOpenPreview(page);
    await page.locator(".prev .big").click();
    const sheet = page.locator(".connect-sheet");
    await sheet.waitFor();
    await sheet.locator('[data-action="connect"]').click();
    await sheet.waitFor({ state: "detached", timeout: 6000 });
    const stage = page.locator(`main[data-screen="printing"][data-problem="${problem}"]`);
    await stage.waitFor({ timeout: 15000 });
    assert.equal(await stage.locator(".needs-help").count(), 1, "Dotty leans for help");
    const bubbleImg = await stage.locator(".problem-bubble img").getAttribute("src");
    assert.ok(bubbleImg.includes(problemIcons[problem]), `${problem} icon ${bubbleImg}`);
    assert.ok((await stage.locator(".sr-only").first().textContent()).trim().length > 0, `${problem} spoken line shown`);
    const retry = stage.locator('[data-action="retry"]');
    assert.equal(await retry.count(), 1, "retry available");
    assert.equal(await stage.locator('[data-action="home"]').count(), 1, "home always available");
    if (problem === "tooHot") {
      assert.equal(await retry.isDisabled(), true, "tooHot retry waits 20 s");
      assert.equal(await stage.locator(".too-hot-wait").count(), 1, "animated wait shown");
    } else {
      assert.equal(await retry.isDisabled(), false, `${problem} retry enabled`);
      await retry.click();
      await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
    }
    console.log(`problem scene ok: ${problem}`);
    await context.close();
  }

  // Two failures in a row show the grown-ups technical panel with print method choice.
  {
    const { context, page } = await newSimPage({ query: "?sim=1&problem=noPaper" });
    await drawAndOpenPreview(page);
    await page.locator(".prev .big").click();
    const sheet = page.locator(".connect-sheet");
    await sheet.waitFor();
    await sheet.locator('[data-action="connect"]').click();
    await sheet.waitFor({ state: "detached", timeout: 6000 });
    await page.locator('main[data-screen="printing"][data-problem="noPaper"]').waitFor({ timeout: 15000 });
    assert.equal(await page.getByRole("button", { name: "For grown-ups" }).count(), 0, "no tech link after 1st failure");
    await page.evaluate(() => {
      window.__dottySim.failWith = 2; // LackPaper again
    });
    await page.locator('[data-action="retry"]').click();
    await page.waitForTimeout(250);
    await page.locator('main[data-screen="printing"][data-problem="noPaper"]').waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "For grown-ups" }).click();
    await page.locator(".tech-panel").waitFor();
    assert.ok((await page.locator(".tech-text").textContent()).length > 0, "technical text shown");
    const select = page.locator(".tech-method select");
    await select.selectOption("B1");
    assert.equal(await select.inputValue(), "B1");
    await page.locator('[data-action="retry"]').click();
    await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
    console.log("two-failure tech panel and print method choice ok");
    await context.close();
  }

  // Daily limit: sleeping Dotty and dailyLimit phrase.
  {
    const today = new Date().toLocaleDateString("sv"); // the local day, as the app counts it: 2026-01-31
    const { context, page } = await newSimPage();
    await page.evaluate(
      ({ d, t }) => localStorage.setItem("dotty.dailyCount", JSON.stringify({ date: t, count: d })),
      { d: 20, t: today },
    );
    await page.reload({ waitUntil: "networkidle" });
    await drawAndOpenPreview(page);
    await page.locator(".prev .big").click();
    await page.locator('main[data-screen="printing"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".printing-center .dotty-asleep").count(), 1, "Dotty sleeps at daily limit");
    assert.ok((await page.locator('.printing-center .sr-only').textContent()).includes("More tomorrow"), "dailyLimit phrase shown");
    await page.locator('.print-actions [data-action="home"]').waitFor({ timeout: 4000 });
    console.log("daily limit scene ok");
    await context.close();
  }

  // iPhone unsupported page: beacio help + save picture.
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });
    await context.addInitScript(() => {
      // A real iPhone without beacio has neither web Bluetooth nor serial ports.
      Object.defineProperty(navigator, "bluetooth", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "serial", { value: undefined, configurable: true });
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await page.getByRole("button", { name: "Dotty" }).click();
    const sheet = page.locator(".connect-sheet");
    await sheet.waitFor();
    const text = await sheet.textContent();
    assert.ok(text.includes("beacio"), "beacio instructions shown");
    assert.ok(text.includes("Manage Extensions"), "Safari extension steps shown");
    assert.equal(await sheet.getByRole("button", { name: "Save the picture" }).count(), 0, "nothing to save yet");
    await sheet.locator(".sheet-close").click();
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.locator(".draw .top .btn").first().click();
    await page.locator(".screen.home").waitFor();
    await page.getByRole("button", { name: "Dotty" }).click();
    await sheet.waitFor();
    assert.equal(await sheet.getByRole("button", { name: "Save the picture" }).count(), 1, "save picture share button");
    console.log("iPhone unsupported page ok");
    await context.close();
  }

  // Screenshots for visual validation: done at 4 sizes + connect, label question, problem, limit.
  for (const [width, height] of [
    [390, 664],
    [412, 915],
    [844, 340],
    [1180, 746],
  ]) {
    const { context, page } = await newSimPage({ width, height, seedRoll: width !== 412 });
    await drawAndOpenPreview(page);
    await page.locator(".prev .big").click();
    const sheet = page.locator(".connect-sheet");
    await sheet.waitFor();
    if (width === 412) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(screenshotDir(), "phase5-connect.png") });
      await sheet.locator('[data-action="connect"]').click();
      await sheet.locator(".label-question").waitFor({ timeout: 8000 });
      await page.screenshot({ path: join(screenshotDir(), "phase5-label-question.png") });
      await sheet.locator(".label-choice").nth(0).click();
    } else {
      await sheet.locator('[data-action="connect"]').click();
    }
    await sheet.waitFor({ state: "detached", timeout: 6000 });
    await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
    await page.locator('.print-actions [data-action="again"]').waitFor({ timeout: 4000 });
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(screenshotDir(), `phase5-printing-${width}x${height}.png`) });
    await context.close();
  }
  {
    const { context, page } = await newSimPage({ query: "?sim=1&problem=noPaper" });
    await drawAndOpenPreview(page);
    await page.locator(".prev .big").click();
    const sheet = page.locator(".connect-sheet");
    await sheet.waitFor();
    await sheet.locator('[data-action="connect"]').click();
    await sheet.waitFor({ state: "detached", timeout: 6000 });
    await page.locator('main[data-screen="printing"][data-problem="noPaper"]').waitFor({ timeout: 15000 });
    await page.screenshot({ path: join(screenshotDir(), "phase5-problem.png") });
    await context.close();
  }
  {
    const today = new Date().toLocaleDateString("sv"); // the local day, as the app counts it: 2026-01-31
    const { context, page } = await newSimPage();
    await page.evaluate(
      ({ t }) => localStorage.setItem("dotty.dailyCount", JSON.stringify({ date: t, count: 20 })),
      { t: today },
    );
    await page.reload({ waitUntil: "networkidle" });
    await drawAndOpenPreview(page);
    await page.locator(".prev .big").click();
    await page.locator('main[data-screen="printing"]').waitFor({ timeout: 5000 });
    await page.locator('.print-actions [data-action="home"]').waitFor({ timeout: 4000 });
    await page.screenshot({ path: join(screenshotDir(), "phase5-limit.png") });
    await context.close();
  }
  console.log("phase 5 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
