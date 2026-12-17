import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  boxOf,
  gotoApp,
  launchBrowser,
  paintPixelCount,
  screenshotDir,
  startPreview,
} from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();

async function newPage(width = 412, height = 915) {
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

async function drawAndLeave(page, color = "orange", { waitAuto = false } = {}) {
  await page.getByRole("button", { name: "Draw", exact: true }).click();
  await page.locator(".screen.draw .sheet canvas").first().waitFor();
  const sheet = await boxOf(page.locator(".screen.draw .sheet"));
  await page.getByRole("button", { name: color }).click();
  await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
  await page.mouse.click(sheet.x + sheet.width * 0.5, sheet.y + sheet.height * 0.5);
  await page.waitForFunction(() => {
    const c = document.querySelector('canvas[data-layer="paint"]');
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n > c.width * c.height * 0.8;
  });
  if (waitAuto) {
    await page.waitForTimeout(1800);
    return;
  }
  await page.getByRole("button", { name: "Start page", exact: true }).click();
  await page.locator(".screen.home").waitFor();
  await page.waitForTimeout(250);
}

try {
  // Empty gallery state.
  {
    const { context, page } = await newPage();
    await page.getByRole("button", { name: "My pictures" }).click();
    await page.locator(".screen.gallery").waitFor();
    await page.locator(".gallery-empty").waitFor();
    assert.equal(await page.locator(".empty-frame").count(), 1, "Dotty holding empty frame");
    assert.equal(await page.locator(".gallery-empty .dotty").count(), 1);
    assert.equal(await page.locator(".gallery-draw").count(), 1, "big Draw card");
    await page.screenshot({ path: join(screenshotDir(), "phase7-gallery-empty.png") });
    await page.locator(".gallery-draw").click();
    await page.locator(".screen.draw .sheet").waitFor();
    console.log("empty gallery state ok");
    await context.close();
  }

  // Autosave during drawing survives reload; card reopens with drawing intact.
  {
    const { context, page } = await newPage();
    await drawAndLeave(page, "blue", { waitAuto: true });
    const before = await paintPixelCount(page);
    assert.ok(before > 50000, "drawing present before reload");
    // Reload while still on the Draw screen (no leave-save): autosave after 1.5 s must have saved it.
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "My pictures" }).click();
    await page.locator(".gallery-grid .pic-card").first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".gallery-grid .pic-card").count(), 1, "one saved picture after reload");
    const tilt = await page.locator(".pic-card").first().evaluate((el) => parseFloat(el.style.getPropertyValue("--tilt")));
    assert.ok(tilt >= -2.01 && tilt <= 2.01, `card tilt ${tilt}`);
    const thumbLoaded = await page.locator(".pic-thumb").first().evaluate((img) => img.complete && img.naturalWidth > 0);
    assert.ok(thumbLoaded, "thumbnail rendered");
    await page.locator(".pic-card").first().click({ force: true });
    await page.locator(".screen.draw .sheet canvas").first().waitFor({ timeout: 8000 });
    await page.waitForTimeout(200);
    const after = await paintPixelCount(page);
    assert.ok(Math.abs(after - before) < 100, `reloaded drawing pixels preserved (${before} -> ${after})`);
    console.log("autosave survives reload and reopens into Draw ok");
    await context.close();
  }

  // Leaving Draw saves immediately (no 1.5 s wait). Gallery delete flow never deletes silently.
  {
    const { context, page } = await newPage();
    await drawAndLeave(page, "orange");
    await page.getByRole("button", { name: "Draw", exact: true }).click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.getByRole("button", { name: "Start page", exact: true }).click();
    // Blank page should not create a picture.
    await page.getByRole("button", { name: "My pictures" }).click();
    await page.locator(".gallery-grid .pic-card").first().waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".gallery-grid .pic-card").count(), 1, "blank picture not saved");
    // Second real picture via sketch quick open.
    await page.getByRole("button", { name: "Start page" }).click();
    await page.getByRole("button", { name: "Colour in" }).click();
    await page.locator(".sketch-grid .sketch-tile").first().waitFor();
    await page.locator(".sketch-grid .sketch-tile").nth(1).click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.waitForTimeout(700);
    const sketchPage = await boxOf(page.locator(".screen.draw .sheet"));
    await page.mouse.click(sketchPage.x + sketchPage.width / 2, sketchPage.y + sketchPage.height / 2);
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "Start page", exact: true }).click();
    await page.getByRole("button", { name: "My pictures" }).click();
    await page.locator(".gallery-grid .pic-card").nth(1).waitFor({ timeout: 5000 });
    assert.equal(await page.locator(".gallery-grid .pic-card").count(), 2, "second picture saved on leave");
    // Slight tilts in -2..2 range.
    const tilts = await page.locator(".pic-card").evaluateAll((els) =>
      els.map((el) => parseFloat(el.style.getPropertyValue("--tilt"))),
    );
    assert.ok(tilts.every((t) => t >= -2.01 && t <= 2.01), `tilts ${tilts}`);
    // Throw-away mode: cards wobble, show cross, card opens confirm.
    await page.locator('[data-action="trash-mode"]').click();
    assert.equal(await page.locator(".gallery-grid.throw-mode").count(), 1);
    assert.equal(await page.locator(".pic-cross").count(), 2, "red crosses shown");
    await page.screenshot({ path: join(screenshotDir(), "phase7-gallery-throw.png") });
    await page.locator(".pic-card").first().click({ force: true });
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    assert.ok((await dialog.textContent()).includes("Throw this picture away?"), "throwAway phrase");
    const trashBox = await boxOf(dialog.locator('[data-action="confirm-trash"]'));
    const heartBox = await boxOf(dialog.locator('[data-action="keep"]'));
    assert.ok(heartBox.width > trashBox.width && heartBox.height > trashBox.height, "heart is larger");
    await page.screenshot({ path: join(screenshotDir(), "phase7-confirm.png") });
    await dialog.locator('[data-action="keep"]').click();
    assert.equal(await page.getByRole("dialog").count(), 0, "keep closes dialog");
    assert.equal(await page.locator(".pic-card").count(), 2, "nothing deleted when keeping");
    await page.locator(".pic-card").first().click({ force: true });
    await page.getByRole("dialog").locator('[data-action="confirm-trash"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".pic-card").length === 1);
    assert.equal(await page.locator(".pic-card").count(), 1, "confirmed deletion removes one");
    console.log("gallery cards, tilt, throw mode, heart/trash confirm ok");
    await context.close();
  }

  // Gallery columns at the required sizes (2 upright phone, 3 sideways phone, 4 tablets).
  {
    const { context, page } = await newPage();
    await drawAndLeave(page, "green");
    await page.getByRole("button", { name: "My pictures" }).click();
    await page.locator(".pic-card").waitFor({ timeout: 5000 });
    for (const [width, height, cols] of [
      [390, 664, 2],
      [412, 915, 2],
      [844, 340, 3],
      [1180, 746, 4],
      [820, 1106, 4],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(80);
      const count = await page.locator(".gallery-grid").evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      assert.equal(count, cols, `${width}x${height} gallery columns`);
      if ([390, 412, 844, 1180].some((w) => w === width)) {
        await page.screenshot({ path: join(screenshotDir(), `phase7-gallery-${width}x${height}.png`) });
      }
    }
    console.log("gallery column layouts ok");
    await context.close();
  }

  // Full gallery (60): Dotty says galleryFull and throw-away mode opens.
  {
    const { context, page } = await newPage();
    await page.evaluate(async () => {
      const open = () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("dotty-pictures");
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains("pictures")) req.result.createObjectStore("pictures");
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      const db = await open();
      const canvas = document.createElement("canvas");
      canvas.width = 40;
      canvas.height = 50;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FF8A1F";
      ctx.fillRect(0, 0, 40, 50);
      const thumb = await new Promise((r) => canvas.toBlob(r, "image/png"));
      const empty = new Blob([new Uint8Array([0])], { type: "image/png" });
      const tx = db.transaction("pictures", "readwrite");
      const store = tx.objectStore("pictures");
      const ids = [];
      for (let i = 0; i < 60; i++) {
        const id = `seed-${i}`;
        ids.push(id);
        store.put(
          {
            id,
            createdAt: Date.now() - i * 1000,
            updatedAt: Date.now() - i * 1000,
            label: { widthMm: 50, heightMm: 30, round: false },
            page: { widthMm: 30, heightMm: 48 },
            paint: empty,
            lines: empty,
            thumb,
            printed: 0,
          },
          `picture:${id}`,
        );
      }
      store.put(ids, "gallery:index");
      await new Promise((r) => (tx.oncomplete = r));
      db.close();
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: "My pictures" }).click();
    await page.locator(".gallery-grid .pic-card").first().waitFor({ timeout: 5000 });
    await page.locator(".gallery-notice").waitFor();
    assert.equal(await page.locator(".gallery-notice .sr-only").count(), 1, "galleryFull spoken line shown");
    assert.equal(await page.locator(".gallery-grid.throw-mode").count(), 1, "throw-away mode opens automatically");
    assert.equal(await page.locator(".gallery-grid .pic-card").count(), 60, "at most 60 cards");
    console.log("gallery full state ok");
    await context.close();
  }

  // Offline flight mode: service worker precaches app, fonts, sketches and icons.
  {
    const { context, page } = await newPage();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
          setTimeout(resolve, 3000);
        });
      }
    });
    // Reload once online so the page is definitely controlled.
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 8000 });
    await page.waitForTimeout(500);
    await context.setOffline(true);
    await page.reload({ waitUntil: "load" });
    await page.locator(".screen.home").waitFor({ timeout: 8000 });
    await page.getByRole("button", { name: "Colour in" }).click();
    await page.locator(".sketch-grid .sketch-tile").first().waitFor({ timeout: 8000 });
    const loaded = await page.locator(".sketch-grid .sketch-tile img").first().evaluate((img) => img.complete && img.naturalWidth > 0);
    assert.ok(loaded, "sketch image loads offline from cache");
    await page.screenshot({ path: join(screenshotDir(), "phase7-offline-sketches.png") });
    console.log("offline flight mode ok");
    await context.close();
  }

  // Manifest, headers and precache contents.
  {
    const manifest = JSON.parse(await (await fetch(preview.url + "manifest.webmanifest")).text());
    assert.equal(manifest.display, "fullscreen");
    assert.equal(manifest.orientation, "any");
    assert.equal(manifest.background_color, "#4FC3F7");
    assert.ok(manifest.icons.length >= 2);
    const sw = readFileSync("dist/sw.js", "utf8");
    assert.ok(sw.includes("woff2") || sw.includes("nunito"), "fonts precached");
    assert.ok(sw.includes("sketches.json"), "sketches json precached");
    assert.ok(sw.includes("svg"), "svg precached");
    const headers = readFileSync("public/_headers", "utf8");
    assert.ok(headers.includes("Content-Security-Policy: default-src 'self'"), "CSP header");
    assert.ok(headers.includes("worker-src 'self' blob:"), "worker-src blob allowed");
    assert.ok(headers.includes("Permissions-Policy: camera=(self), bluetooth=(self), microphone=(), geolocation=()"));
    console.log("manifest, headers and precache checks ok");
  }
  console.log("phase 7 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
