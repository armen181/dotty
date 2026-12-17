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
const browser = await launchBrowser([
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
]);

const spyInit = () => {
  const actx = { ctx: 0, osc: [], noise: 0 };
  window.__audio = actx;
  const AC = window.AudioContext;
  if (AC) {
    window.AudioContext = class extends AC {
      constructor() {
        super();
        actx.ctx++;
      }
      createOscillator() {
        const o = super.createOscillator();
        const start = o.start.bind(o);
        o.start = (...a) => {
          actx.osc.push(o.type);
          return start(...a);
        };
        return o;
      }
      createBufferSource() {
        actx.noise++;
        return super.createBufferSource();
      }
    };
  }
  window.__spoken = [];
  Object.defineProperty(window, "speechSynthesis", {
    value: {
      getVoices: () => [{ lang: "en-US", name: "Test" }],
      speak: (u) => window.__spoken.push(u.text),
      cancel: () => {},
    },
    configurable: true,
  });
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
      this.lang = "";
    }
  };
};

async function newPage({ width = 412, height = 915, query = "", reducedMotion = "no-preference", camera = false, init = [spyInit] } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    reducedMotion,
    permissions: camera ? ["camera"] : [],
  });
  for (const fn of init) await context.addInitScript(fn);
  const page = await context.newPage();
  await gotoApp(page, preview.url + query);
  return { context, page };
}

try {
  // AudioContext is created only on the first tap, sounds and voice fire, tool names speak 3 times.
  {
    const { context, page } = await newPage();
    await page.waitForTimeout(650);
    assert.equal(await page.evaluate(() => window.__audio.ctx), 0, "AudioContext waits for first tap");
    // First tap beside the buttons: Dotty says hello. (On a card, the card's own name is spoken instead.)
    await page.mouse.click(206, 40);
    await page.waitForTimeout(50);
    const drawCard = page.getByRole("button", { name: "Draw", exact: true });
    const card = await boxOf(drawCard);
    await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
    await page.locator(".screen.draw .sheet").waitFor();
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => window.__audio.ctx), 1, "one AudioContext after first tap");
    const spoken = await page.evaluate(() => [...window.__spoken]);
    assert.ok(spoken.some((s) => s.startsWith("Hi!")), "hello spoken on first home tap");
    assert.ok(spoken.includes("Draw"), "card name spoken");
    const oscAfterClick = await page.evaluate(() => window.__audio.osc.length);
    assert.ok(oscAfterClick > 0, "click/card sound played");
    // Tool: fill name spoken only first 3 times.
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    const fillCount = await page.evaluate(
      () => window.__spoken.filter((s) => s === "Paint bucket").length,
    );
    assert.equal(fillCount, 3, "tool name spoken only first 3 times");
    // Crayon plays triangle tune; selected crayon animates jump.
    await page.getByRole("button", { name: "Red", exact: true }).click();
    const oscTypes = await page.evaluate(() => [...window.__audio.osc]);
    assert.ok(oscTypes.includes("triangle"), "crayon triangle note played");
    const crayonAnim = await page.locator(".crayon.on i").evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(crayonAnim.includes("crayon-jump"), `crayon jump animation (${crayonAnim})`);
    // Crayon returned to Brush; selected tool animation + tray open animation on second tap.
    const toolAnim = await page.getByRole("button", { name: "Brush", exact: true }).evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(toolAnim.includes("tool-pick"), `tool pick animation (${toolAnim})`);
    await page.getByRole("button", { name: "Brush", exact: true }).click();
    const tray = page.getByRole("dialog", { name: "Brush", exact: true });
    await tray.waitFor();
    const trayAnim = await tray.evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(trayAnim.includes("tray-open"), `tray open animation (${trayAnim})`);
    await page.locator(".tray-backdrop").click({ position: { x: 4, y: 4 } });
    // Draw a stroke -> sparks on shared canvas + scribble noise, then undo tilt.
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    const noiseBefore = await page.evaluate(() => window.__audio.noise);
    await page.mouse.move(sheet.x + sheet.width * 0.2, sheet.y + sheet.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.75, sheet.y + sheet.height * 0.4, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(60);
    assert.equal(await page.locator(".particle-canvas").count(), 1, "shared particle canvas exists");
    assert.ok((await page.evaluate(() => window.__audio.noise)) > noiseBefore, "scribble noise played");
    await page.getByRole("button", { name: "One step back", exact: true }).click();
    await page.waitForTimeout(60);
    assert.ok((await page.locator(".sheet").getAttribute("class")).includes("undo-tilt"), "undo tilt class");
    assert.ok((await page.getByRole("button", { name: "One step back", exact: true }).getAttribute("class")).includes("spin-arrow"), "undo arrow spins");
    await page.screenshot({ path: join(screenshotDir(), "phase9-draw-joy.png") });
    // Big paper toggles.
    await page.locator(".tools .btn").nth(4).click();
    assert.equal(await page.locator(".screen.draw.big-paper").count(), 1);
    await page.locator(".big-controls .float.right").click();
    assert.equal(await page.locator(".screen.draw.big-paper").count(), 0);
    console.log("sounds, voice, tool limit, particles and draw animations ok");
    await context.close();
  }

  // Empty Print blocked shake + emptyPage voice; Preview magic wipe and sounds.
  {
    const { context, page } = await newPage();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await page.locator(".screen.draw .sheet").waitFor();
    await page.locator(".screen.draw .top .btn.go").click();
    await page.waitForTimeout(40);
    assert.ok((await page.locator(".sheet").getAttribute("class")).includes("shake"), "blocked page shakes");
    assert.ok((await page.evaluate(() => window.__spoken)).includes("Draw something first!"), "emptyPage spoken");
    await page.waitForTimeout(300);
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    await page.mouse.move(sheet.x + sheet.width * 0.12, sheet.y + sheet.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.9, sheet.y + sheet.height * 0.35, { steps: 10 });
    await page.mouse.up();
    await page.locator(".screen.draw .top .btn.go").click();
    await page.locator(".screen.prev .label").waitFor();
    assert.equal(await page.locator(".screen-wipe .wipe-circle").count(), 4, "screen wipe: hole and three paint rings");
    const wipeAnim = await page.locator(".wipe-circle").first().evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(wipeAnim.includes("wipe-circle"), `wipe circle animation (${wipeAnim})`);
    await page.waitForTimeout(1050);
    assert.equal(await page.locator(".sparkle").count(), 1, "magic wipe sparkle line visible");
    await page.screenshot({ path: join(screenshotDir(), "phase9-preview-wipe.png") });
    await page.waitForTimeout(700);
    const clip = await page.locator(".preview-dots").evaluate((el) => el.style.clipPath);
    assert.ok(clip.includes("0%") && !clip.includes("100%"), "magic wipe completes");
    const spoken = await page.evaluate(() => [...window.__spoken]);
    assert.ok(spoken.includes("This is how your sticker will look!"), "preview spoken");
    assert.ok(spoken.includes("Print!"), "print spoken");
    console.log("empty page shake, preview magic wipe and screen transition ok");
    await context.close();
  }

  // Camera countdown + shutter sounds, Looks lift/cross-fade, Dotty moods via sim print done.
  {
    const { context, page } = await newPage({ camera: true });
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Camera" }).click();
    await page.locator(".camera-frame video").waitFor();
    await page.waitForFunction(() => document.querySelector(".camera-frame video")?.videoWidth > 0);
    const cameraNoiseBefore = await page.evaluate(() => window.__audio.noise);
    await page.locator(".shutter").click();
    await page.locator(".countdown").waitFor({ timeout: 2000 });
    const cdAnim = await page.locator(".countdown").evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(cdAnim.includes("countdown-pop"), `countdown animation (${cdAnim})`);
    assert.ok((await page.evaluate(() => window.__spoken)).includes("Smile! Three, two, one!"), "smile spoken");
    await page.locator(".looks-screen").waitFor({ timeout: 8000 });
    assert.ok((await page.evaluate(() => window.__audio.noise)) > cameraNoiseBefore + 1, "shutter noise bursts played");
    await page.getByRole("button", { name: "Comic" }).click();
    const lift = await page.getByRole("button", { name: "Comic" }).evaluate((el) => getComputedStyle(el).transform);
    assert.ok(lift !== "none", "chosen look lifts");
    const lookFade = await page.locator(".looks-screen .label canvas").evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(lookFade.includes("look-fade"), `look cross-fade animation (${lookFade})`);
    assert.ok((await page.evaluate(() => window.__spoken)).includes("Comic"), "look name spoken");
    console.log("camera countdown/shutter and looks animations ok");
    await context.close();
  }

  // Dotty moods: asleep on home, awake after simulated connect, proud/confetti on done, problem lean.
  {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true });
    await context.addInitScript(spyInit);
    await context.addInitScript(() => {
      localStorage.setItem("dotty.secretSeen", "1");
      localStorage.setItem("dotty.rollLabels", JSON.stringify({ "10262260": { id: "50x30", widthMm: 50, heightMm: 30, round: false } }));
      localStorage.setItem("dotty.settings", JSON.stringify({ version: 1, lang: "en", soundEffects: true, voice: true, copiesLimit: 3, dailyLimit: 20, cameraOn: true, chooseFromPhotos: false, density: 3, alignmentX: 0, alignmentY: 0, printMethod: "auto", label: { widthMm: 50, heightMm: 30, round: false } }));
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url + "?sim=1");
    await page.waitForTimeout(600);
    assert.equal(await page.locator('.printer-btn[data-awake="false"] .snore').count(), 1, "printer button sleeps when disconnected");
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await page.locator(".screen.draw .sheet").waitFor();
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
    await page.locator(".screen.draw .top .btn.go").click();
    await page.locator(".screen.prev .label").waitFor();
    await page.waitForTimeout(1900);
    await page.locator(".prev .big").click();
    const sheetConnect = page.locator(".connect-sheet");
    await sheetConnect.waitFor();
    await sheetConnect.locator('[data-action="connect"]').click();
    await sheetConnect.waitFor({ state: "detached", timeout: 6000 });
    await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
    assert.equal(await page.locator(".printing-stage .dotty-proud").count(), 1, "Dotty proud on done");
    assert.equal(await page.locator(".particle-canvas").count(), 1, "confetti canvas on done");
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(screenshotDir(), "phase9-printing-done.png") });
    const spoken = await page.evaluate(() => [...window.__spoken]);
    assert.ok(spoken.includes("Ta-da! Your sticker is ready!"), "done spoken");
    await page.locator('.print-actions [data-action="home"]').waitFor({ timeout: 4000 });
    await page.locator('.print-actions [data-action="home"]').click();
    await page.locator(".screen.home").waitFor();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.printer-btn[data-awake="true"]').count(), 1, "printer button awake when connected");
    console.log("Dotty moods asleep/awake/proud and confetti ok");
    await context.close();
  }

  // Home idle pulse (A4) and card rise/tilt animations.
  {
    const { context, page } = await newPage();
    await page.waitForTimeout(100);
    const names = await page.locator(".home .card").first().evaluate((el) => getComputedStyle(el).animationName);
    assert.ok(names.includes("card-rise"), `home card rise (${names})`);
    const art = await page.evaluate(() => [".uncover i", ".window", ".snapshot"].map((s) => getComputedStyle(document.querySelector(s)).animationName));
    assert.deepEqual(art, ["uncover", "run-down", "snapshot"], "every card shows what it does");
    await page.waitForTimeout(8300);
    assert.ok((await page.locator(".home .card").first().getAttribute("class")).includes("pulse"), "idle Draw card pulses after 8 s");
    console.log("home card rise/tilt and 8s idle pulse ok");
    await context.close();
  }

  // Reduced motion: no loops/particles/shaking; screen fade and magic wipe short fades.
  {
    const { context, page } = await newPage({ reducedMotion: "reduce" });
    await page.waitForTimeout(100);
    const cardDur = await page.locator(".home .card").first().evaluate((el) => getComputedStyle(el).animationDuration);
    assert.ok(cardDur === "0.001s" || parseFloat(cardDur) <= 0.01, `card animation disabled (${cardDur})`);
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await page.locator(".screen.draw .sheet").waitFor();
    const wipeReduced = await page.locator(".screen-wipe").evaluate((el) => ({ dur: getComputedStyle(el).animationDuration }));
    assert.ok(parseFloat(wipeReduced.dur) <= 0.25, `reduced screen fade (${wipeReduced.dur})`);
    await page.waitForTimeout(50);
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    await page.mouse.move(sheet.x + sheet.width * 0.25, sheet.y + sheet.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.65, sheet.y + sheet.height * 0.45, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(100);
    assert.equal(await page.locator(".particle-canvas").count(), 0, "no particles under reduced motion");
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    await page.mouse.click(sheet.x + sheet.width * 0.85, sheet.y + sheet.height * 0.85);
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".particle-canvas").count(), 0, "no fill drops under reduced motion");
    await page.locator(".screen.draw .top .btn.go").click();
    await page.locator(".screen.prev .label").waitFor();
    await page.waitForTimeout(350);
    const clip = await page.locator(".preview-dots").evaluate((el) => el.style.clipPath);
    assert.ok(clip.includes("0%") && !clip.includes("100%"), `reduced motion magic wipe quick (${clip})`);
    console.log("reduced motion ok");
    await context.close();
  }
  function switchName(s) {
    return `${s.name} ${s.dur}`;
  }
  console.log("phase 9 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
