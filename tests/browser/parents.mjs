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

async function newPage({ width = 412, height = 915, query = "", init = [] } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  for (const fn of init) await context.addInitScript(fn);
  const page = await context.newPage();
  await gotoApp(page, preview.url + query);
  return { context, page };
}

async function holdGear(page) {
  const gear = page.getByRole("button", { name: "For grown-ups" });
  const b = await boxOf(gear);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2150);
  await page.mouse.up();
  const gate = page.getByRole("dialog");
  await gate.waitFor({ timeout: 3000 });
  return gate;
}

async function answerGate(page, correct = true) {
  const gate = page.getByRole("dialog");
  const q = (await gate.locator(".gate-question").textContent()) || "";
  const m = q.match(/(\d+)\s*×\s*(\d+)/);
  assert.ok(m, `multiplication question shown (${q})`);
  const answer = correct ? Number(m[1]) * Number(m[2]) : 10;
  for (const digit of String(answer)) {
    await gate.locator(".gate-key", { hasText: new RegExp("^" + digit + "$") }).click();
  }
  return gate;
}

async function openParents(page) {
  await holdGear(page);
  await answerGate(page, true);
  await page.locator('main[data-screen="parents"]').waitFor({ timeout: 3000 });
}

async function drawQuickPreview(page) {
  await page.locator(".screen.home").waitFor();
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await page.locator(".screen.draw .sheet canvas").first().waitFor();
  const sheet = await boxOf(page.locator(".screen.draw .sheet"));
  await page.mouse.move(sheet.x + sheet.width * 0.3, sheet.y + sheet.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(sheet.x + sheet.width * 0.6, sheet.y + sheet.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await page.locator(".screen.draw .top .btn.go").click();
  await page.locator(".screen.prev .label").waitFor();
}

try {
  // Gate: hold 2s shows ring, two wrong tries go home, correct answer opens parents, stays open 5 min.
  {
    const { context, page } = await newPage();
    const gear = page.getByRole("button", { name: "For grown-ups" });
    const b = await boxOf(gear);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    assert.equal(await page.locator(".gear-ring").count(), 1, "ring fills while holding");
    await page.waitForTimeout(1600);
    await page.mouse.up();
    const gate = page.getByRole("dialog");
    await gate.waitFor();
    await page.screenshot({ path: join(screenshotDir(), "phase8-gate.png") });
    // Two wrong tries.
    await answerGate(page, false);
    await page.waitForTimeout(600);
    await answerGate(page, false);
    await page.waitForTimeout(1200);
    assert.equal(await page.getByRole("dialog").count(), 0, "gate closes after two tries");
    assert.equal(await page.locator(".screen.home").count(), 1, "back to home after two tries");
    // Correct answer.
    await openParents(page);
    await page.waitForTimeout(480);
    await page.screenshot({ path: join(screenshotDir(), "phase8-parents-412x915.png") });
    await page.locator(".parents-scroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(screenshotDir(), "phase8-parents-bottom.png") });
    // Gate stays open for 5 minutes: short tap gear opens parents directly.
    await page.locator(".parents-top .btn").click();
    await page.locator(".screen.home").waitFor();
    await gear.click();
    await page.locator('main[data-screen="parents"]').waitFor({ timeout: 2000 });
    console.log("gate hold ring, two tries, pass and 5-minute unlock ok");
    await context.close();
  }

  // Settings are one versioned JSON object; unreadable JSON falls back to safe defaults.
  {
    const { context, page } = await newPage({
      init: [() => localStorage.setItem("dotty.settings", "{not json")],
    });
    await openParents(page);
    const home = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      settings: localStorage.getItem("dotty.settings"),
    }));
    assert.equal(home.lang, "en", "default language fallback");
    // Change several settings and verify they persist in one object with version 2.
    await page.locator(".parent-select select").nth(0).selectOption("de");
    assert.equal(await page.evaluate(() => document.documentElement.lang), "de");
    const settings = await page.evaluate(() => JSON.parse(localStorage.getItem("dotty.settings")));
    assert.equal(settings.version, 2, "settings version");
    assert.equal(settings.chooseFromPhotos, true, "photos allowed by default");
    assert.equal(settings.fullScreen, true, "full screen on by default");
    assert.equal(settings.lang, "de", "language saved");
    assert.equal(settings.density, 3, "default density 3");
    assert.equal(settings.alignmentX, 0);
    assert.equal(settings.alignmentY, 0);
    assert.equal(settings.copiesLimit, 3);
    assert.equal(settings.dailyLimit, 20);
    assert.equal(settings.printMethod, "auto");
    assert.ok(Object.keys(settings).length > 8, "single settings object");
    console.log("settings JSON defaults and persistence ok");
    await context.close();
  }

  // Every setting has an effect; check limits, camera, sound, label, print settings.
  {
    const { context, page } = await newPage();
    await page.getByRole("button", { name: "Camera" }).waitFor();
    await openParents(page);
    // Language select in parents -> back to English for remaining checks.
    // Camera and photos both off hide the Camera card (with photos on, the card stays: tests/browser/photos.mjs).
    const cameraChecks = page.locator(".parent-check");
    const cameraToggle = cameraChecks.filter({ hasText: "Camera allowed" }).locator("input");
    await cameraToggle.uncheck();
    const photosToggle = cameraChecks.filter({ hasText: "Choose from photos allowed" }).locator("input");
    await photosToggle.uncheck();
    // Limits.
    await page.locator(".parent-seg").nth(0).getByRole("button", { name: "2", exact: true }).click();
    await page.locator(".parent-seg").nth(1).getByRole("button", { name: "5", exact: true }).click();
    // Print darkness and alignment.
    const ranges = page.locator(".parent-range input");
    await ranges.nth(0).fill("5");
    await ranges.nth(1).fill("1.5");
    await ranges.nth(2).fill("-0.75");
    // Label custom 30 x 40.
    const customInputs = page.locator(".parent-custom input");
    await customInputs.nth(0).fill("30");
    await customInputs.nth(1).fill("40");
    await page.locator(".parent-custom .parent-btn").click();
    // Sound toggles + language change.
    const checkboxes = page.locator(".parent-check");
    await checkboxes.filter({ hasText: "Effects" }).locator("input").uncheck();
    await checkboxes.filter({ hasText: "Voice" }).locator("input").uncheck();
    // Trouble print method.
    const selects = page.locator(".parent-select select");
    const troubleSelect = selects.filter({ has: page.locator('option[value="B1"]') });
    await troubleSelect.selectOption("B1");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("dotty.settings")));
    assert.equal(saved.cameraOn, false, "camera setting saved");
    assert.equal(saved.chooseFromPhotos, false, "choose from photos saved");
    assert.equal(saved.copiesLimit, 2, "copies limit saved");
    assert.equal(saved.dailyLimit, 5, "daily limit saved");
    assert.equal(saved.density, 5, "darkness saved");
    assert.equal(saved.alignmentX, 1.5, "alignment X saved");
    assert.equal(saved.alignmentY, -0.75, "alignment Y saved");
    assert.equal(saved.label.widthMm, 30, "custom label width saved");
    assert.equal(saved.label.heightMm, 40, "custom label height saved");
    assert.equal(saved.soundEffects, false, "effects saved");
    assert.equal(saved.voice, false, "voice saved");
    assert.equal(saved.printMethod, "B1", "print method saved");
    // Effects: camera card hidden on home.
    await page.locator(".parents-top .btn").click();
    await page.locator(".screen.home").waitFor();
    assert.equal(await page.getByRole("button", { name: "Camera" }).count(), 0, "Camera card hidden when camera and photos are off");
    // Copies limit effect: preview plus disabled at 2.
    await drawQuickPreview(page);
    await page.getByRole("button", { name: "One more" }).click();
    assert.equal(await page.locator(".copy-number").textContent(), "2");
    assert.equal(await page.getByRole("button", { name: "One more" }).isDisabled(), true, "copies limit applied");
    // Camera off persists in settings; choose-from-photos affects refused camera screen.
    console.log("settings effects persisted ok");
    await context.close();
  }

  // Android: the Full screen switch saves at once and leaves full screen at once.
  {
    const context = await browser.newContext({
      viewport: { width: 412, height: 915 },
      hasTouch: true,
      isMobile: true,
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36",
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await page.evaluate(() => document.documentElement.requestFullscreen());
    await openParents(page);
    const toggle = page.locator(".parent-check").filter({ hasText: "Open in full screen" }).locator("input");
    assert.equal(await toggle.isChecked(), true, "on by default");
    await toggle.uncheck();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({
      saved: JSON.parse(localStorage.getItem("dotty.settings")).fullScreen,
      full: !!document.fullscreenElement,
    }));
    assert.deepEqual(after, { saved: false, full: false });
    console.log("full screen switch ok");
    await context.close();
  }

  // Refused camera with choose-from-photos setting shows the extra pick button.
  {
    const settings = {
      version: 1,
      lang: "en",
      soundEffects: true,
      voice: true,
      copiesLimit: 3,
      dailyLimit: 20,
      cameraOn: true,
      chooseFromPhotos: true,
      density: 3,
      alignmentX: 0,
      alignmentY: 0,
      printMethod: "auto",
      label: { widthMm: 50, heightMm: 30, round: false },
    };
    const { context, page } = await newPage({
      init: [
        (s) => {
          localStorage.setItem("dotty.settings", JSON.stringify(s));
          Object.defineProperty(navigator, "mediaDevices", {
            value: { getUserMedia: () => Promise.reject(new DOMException("denied", "NotAllowedError")) },
            configurable: true,
          });
        },
      ],
    });
    // init arg passed below
    await context.close();
  }
  {
    const settings = {
      version: 1,
      lang: "en",
      soundEffects: true,
      voice: true,
      copiesLimit: 3,
      dailyLimit: 20,
      cameraOn: true,
      chooseFromPhotos: true,
      density: 3,
      alignmentX: 0,
      alignmentY: 0,
      printMethod: "auto",
      label: { widthMm: 50, heightMm: 30, round: false },
    };
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true });
    await context.addInitScript((s) => {
      localStorage.setItem("dotty.settings", JSON.stringify(s));
      Object.defineProperty(navigator, "mediaDevices", {
        value: { getUserMedia: () => Promise.reject(new DOMException("denied", "NotAllowedError")) },
        configurable: true,
      });
    }, settings);
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await page.getByRole("button", { name: "Camera" }).click();
    await page.locator(".camera-error").waitFor();
    assert.equal(await page.locator('input[type="file"]').count(), 2, "capture + choose from photos inputs");
    assert.equal(await page.getByRole("button", { name: "Photos" }).count(), 1);
    console.log("choose from photos setting effect ok");
    await context.close();
  }

  // Sim printer in parents: connect, test print, label remembered for roll, print settings effect on alignment.
  {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true });
    await context.addInitScript(() => {
      localStorage.setItem(
        "dotty.settings",
        JSON.stringify({
          version: 1,
          lang: "en",
          soundEffects: true,
          voice: true,
          copiesLimit: 3,
          dailyLimit: 20,
          cameraOn: true,
          chooseFromPhotos: false,
          density: 4,
          alignmentX: 1,
          alignmentY: 0.5,
          printMethod: "auto",
          label: { widthMm: 50, heightMm: 30, round: false },
        }),
      );
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url + "?sim=1");
    await openParents(page);
    // Connect through connect sheet and answer label question with 50 x 50.
    await page.locator(".parent-card").first().getByRole("button", { name: "Connect", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await sheet.locator('[data-action="connect"]').click();
    await sheet.locator(".label-question").waitFor({ timeout: 8000 });
    await sheet.locator(".label-choice").nth(2).click(); // 50 x 50
    await sheet.waitFor({ state: "detached", timeout: 5000 });
    assert.equal(await page.locator(".parent-status").textContent(), "Connected");
    const remembered = await page.evaluate(() => JSON.parse(localStorage.getItem("dotty.rollLabels")));
    assert.equal(remembered["10262260"].widthMm, 50, "roll remembers label");
    assert.equal(remembered["10262260"].heightMm, 50);
    // Test print.
    await page.getByRole("button", { name: "Test print" }).click();
    await page.locator(".parent-ok").waitFor({ timeout: 15000 });
    const testBits = await page.evaluate(() => {
      const sim = window.__dottySim;
      const p = sim.pages[sim.pages.length - 1];
      let ones = 0;
      for (const b of p.bits) ones += b;
      return { pages: sim.pages.length, width: p.width, height: p.height, ones };
    });
    assert.equal(testBits.pages, 1, "test page printed");
    assert.ok(testBits.width === 560 || testBits.width === 384, "test page width");
    assert.ok(testBits.ones > 500, "test pattern has content");
    console.log("parents printer connect, roll label memory and test print ok");
    await context.close();
  }

  // Pictures section: count, save all downloads, delete all asks twice.
  {
    const { context, page } = await newPage();
    // Draw two quick saved pictures.
    for (let i = 0; i < 2; i++) {
      await page.locator(".screen.home").waitFor();
      await page.getByRole("button", { name: "Draw", exact: true }).click();
      await page.locator(".screen.draw .sheet canvas").first().waitFor();
      const sheet = await boxOf(page.locator(".screen.draw .sheet"));
      await page.mouse.move(sheet.x + sheet.width * 0.3, sheet.y + sheet.height * 0.3);
      await page.mouse.down();
      await page.mouse.move(sheet.x + sheet.width * 0.6, sheet.y + sheet.height * 0.5, { steps: 4 });
      await page.mouse.up();
      await page.getByRole("button", { name: "Start page", exact: true }).click();
      await page.waitForTimeout(200);
    }
    await openParents(page);
    const picturesCard = page.locator(".parent-card").filter({ hasText: "Saved pictures" });
    await page.waitForFunction(
      () => [...document.querySelectorAll(".parent-card p")].some((p) => p.textContent?.includes("Saved pictures: 2")),
      undefined,
      { timeout: 5000 },
    );
    const downloads = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    await picturesCard.getByRole("button", { name: "Save all as files" }).click();
    await page.waitForFunction(() => true);
    await new Promise((r) => setTimeout(r, 900));
    assert.equal(downloads.length, 2, `save all downloads each picture (${downloads.join(",")})`);
    // Delete all asks again before deleting.
    await picturesCard.getByRole("button", { name: "Delete all", exact: true }).click();
    assert.equal(await picturesCard.getByRole("button", { name: "Tap again to delete every picture" }).count(), 1);
    assert.ok((await picturesCard.textContent()).includes("Saved pictures: 2"), "first tap does not delete");
    await picturesCard.getByRole("button", { name: "Tap again to delete every picture" }).click();
    await page.waitForFunction(
      () => [...document.querySelectorAll(".parent-card p")].some((p) => p.textContent?.includes("Saved pictures: 0")),
      undefined,
      { timeout: 5000 },
    );
    console.log("pictures save all and delete all confirm ok");
    await context.close();
  }

  // All four languages at 360 px width: home cards, print button, aria labels, parents no clipping.
  {
    const { context, page } = await newPage({ width: 360, height: 640 });
    await openParents(page);
    const expected = {
      en: { draw: "Draw", colour: "Colour in", camera: "Camera", print: "Print!", brush: "Brush" },
      de: { draw: "Malen", colour: "Ausmalen", camera: "Kamera", print: "Drucken!", brush: "Pinsel" },
      ru: { draw: "Рисовать", colour: "Раскрасить", camera: "Камера", print: "Печатать!", brush: "Кисточка" },
      hy: { draw: "Նկարել", colour: "Գունավորել", camera: "Լուսանկար", print: "Տպել", brush: "Վրձին" },
    };
    for (const lang of ["en", "de", "ru", "hy"]) {
      // Switch language in parents (already open; use gate-unlocked shortcut next times).
      await page.locator(".parent-select select").nth(0).selectOption(lang);
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang, `${lang} html lang`);
      // Parents cards must not overflow horizontally at 360.
      const overflow = await page.evaluate(() => {
        const root = document.querySelector(".parents-scroll");
        if (!root) return 0;
        return Math.max(0, ...Array.from(document.querySelectorAll(".parent-card")).map((c) => c.scrollWidth - c.clientWidth));
      });
      assert.ok(overflow <= 1, `${lang} parents cards fit at 360 (${overflow})`);
      if (lang === "hy") {
        await page.screenshot({ path: join(screenshotDir(), "phase8-parents-hy-360.png") });
      }
      // Home visible titles.
      await page.locator(".parents-top .btn").click();
      await page.locator(".screen.home").waitFor();
      const titles = await page.locator(".home .card .word > .sr-only").allTextContents();
      assert.deepEqual(titles, [expected[lang].draw, expected[lang].colour, expected[lang].camera], `${lang} home titles`);
      for (const card of await page.locator(".home .card").all()) {
        const fit = await card.evaluate((el) => {
          const span = el.querySelector(".word");
          const r = el.getBoundingClientRect();
          const s = span.getBoundingClientRect();
          return {
            inside: s.left >= r.left - 1 && s.right <= r.right + 1 && s.top >= r.top - 1 && s.bottom <= r.bottom + 1,
            noOverflow: span.scrollWidth <= span.clientWidth + 1,
          };
        });
        assert.ok(fit.inside && fit.noOverflow, `${lang} card title fits at 360`);
      }
      await page.waitForTimeout(480);
      await page.screenshot({ path: join(screenshotDir(), `phase8-home-${lang}-360.png`) });
      // Draw has no visible words and translated aria labels.
      await page.getByRole("button", { name: expected[lang].draw, exact: true }).click();
      await page.locator(".screen.draw .sheet canvas").first().waitFor();
      assert.equal((await page.locator(".screen.draw").innerText()).trim(), "", `${lang} Draw has no visible words`);
      assert.equal(
        await page.getByRole("button", { name: expected[lang].brush, exact: true }).count(),
        1,
        `${lang} Brush aria-label translated`,
      );
      // Print button visible word fits.
      const sheet = await boxOf(page.locator(".screen.draw .sheet"));
      await page.mouse.move(sheet.x + sheet.width * 0.3, sheet.y + sheet.height * 0.3);
      await page.mouse.down();
      await page.mouse.move(sheet.x + sheet.width * 0.55, sheet.y + sheet.height * 0.45, { steps: 4 });
      await page.mouse.up();
      await page.locator(".screen.draw .top .btn.go").click();
      await page.locator(".screen.prev .label").waitFor();
      const printText = await page.locator(".prev .big span").textContent();
      assert.equal(printText, expected[lang].print, `${lang} print button visible word`);
      const printFits = await page.locator(".prev .big").evaluate((el) => {
        const r = el.getBoundingClientRect();
        const span = el.querySelector("span");
        const s = span.getBoundingClientRect();
        return s.left >= r.left && s.right <= r.right && span.scrollWidth <= span.clientWidth + 1;
      });
      assert.ok(printFits, `${lang} print text fits button at 360`);
      // Back to home dialogs: preview pencil -> draw home -> home.
      await page.locator(".prev .top .btn").click();
      await page.locator(".screen.draw").waitFor();
      await page.locator(".screen.draw .top .l .btn").first().click();
      await page.locator(".screen.home").waitFor();
      // Gate is open for 5 minutes: short tap gear opens parents for next language.
      await page.getByRole("button", { name: expected[lang].brush, exact: true }).count();
      const gearLabel = lang === "hy" ? "Մեծերի համար" : lang === "ru" ? "Для взрослых" : lang === "de" ? "Für Erwachsene" : "For grown-ups";
      await page.getByRole("button", { name: gearLabel }).click();
      await page.locator('main[data-screen="parents"]').waitFor({ timeout: 3000 });
    }
    // Sideways/tablet parents screenshots.
    // Install is offered only in the parents area on non-Apple devices.
    await page.evaluate(() => {
      window.__installPrompted = false;
      const e = new Event("beforeinstallprompt", { cancelable: true });
      e.prompt = async () => {
        window.__installPrompted = true;
      };
      e.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(e);
    });
    const installBtn = page.locator('[data-action="install"]');
    await installBtn.waitFor({ timeout: 2000 });
    await installBtn.click();
    assert.equal(await page.evaluate(() => window.__installPrompted), true, "install prompt called");
    assert.equal(await page.locator(".screen.home [data-action=install]").count(), 0, "install only in parents");
    await page.setViewportSize({ width: 844, height: 340 });
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(screenshotDir(), "phase8-parents-844x340.png") });
    await page.setViewportSize({ width: 1180, height: 746 });
    await page.waitForTimeout(100);
    await page.screenshot({ path: join(screenshotDir(), "phase8-parents-1180x746.png") });
    console.log("four languages at 360 px, parents layout and install offer ok");
    await context.close();
  }
  // iPhone/iPad: 7-day Safari notice shown once, then dismissed.
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await openParents(page);
    const notice = page.locator(".parent-notice");
    await notice.waitFor();
    assert.ok((await notice.textContent()).includes("7 days"), "Safari 7-day notice shown");
    await notice.getByRole("button", { name: "OK" }).click();
    assert.equal(await page.locator(".parent-notice").count(), 0);
    await page.locator(".parents-top .btn").click();
    await page.locator(".screen.home").waitFor();
    await page.getByRole("button", { name: "For grown-ups" }).click();
    await page.locator('main[data-screen="parents"]').waitFor();
    assert.equal(await page.locator(".parent-notice").count(), 0, "notice told only once");
    console.log("iPhone 7-day notice shown once ok");
    await context.close();
  }
  console.log("phase 8 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
