import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { boxOf, gotoApp, launchBrowser, paintPixelCount, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();

const androidSpy = () => {
  window.__fs = [];
  window.__wake = { requests: 0, releases: 0 };
  window.__zeroedCanvases = 0;
  Element.prototype.requestFullscreen = function (opts) {
    window.__fs.push(opts);
    return Promise.resolve();
  };
  Object.defineProperty(navigator, "wakeLock", {
    value: {
      request: async () => {
        window.__wake.requests++;
        return {
          type: "screen",
          released: false,
          release: async () => {
            window.__wake.releases++;
          },
          addEventListener() {},
          removeEventListener() {},
        };
      },
    },
    configurable: true,
  });
  const desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
  Object.defineProperty(HTMLCanvasElement.prototype, "width", {
    configurable: true,
    get: desc.get,
    set(value) {
      if (value === 0) window.__zeroedCanvases++;
      desc.set.call(this, value);
    },
  });
};

async function newPage(width = 412, height = 915) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
  });
  await context.addInitScript(androidSpy);
  const page = await context.newPage();
  await gotoApp(page, preview.url);
  return { context, page };
}

async function checkTouchTargets(page, scope, allowWidthUnder56 = false) {
  const bad = await page.locator(`${scope} button`).evaluateAll((els, allow) => {
    const out = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.closest(".stamp-tabs")) continue; // icon-only tabs are 56px now, checked separately below
      const narrowOk = allow && el.classList.contains("crayon");
      if (r.height < 55.5 || (!narrowOk && r.width < 55.5 && !el.classList.contains("big") && !el.classList.contains("card"))) {
        out.push(`${el.className} ${el.getAttribute("aria-label") || el.textContent?.trim()}: ${r.width}x${r.height}`);
      }
    }
    return out;
  }, allowWidthUnder56);
  assert.deepEqual(bad, [], `${scope} touch targets at least 56px`);
}

try {
  // Section 18: first-load JS under 250 kB compressed.
  {
    const dir = "dist/assets";
    let gz = 0;
    for (const name of readdirSync(dir)) {
      if (name.endsWith(".js")) gz += gzipSync(readFileSync(join(dir, name))).length;
    }
    assert.ok(gz < 250 * 1024, `compressed JS under 250 kB (${(gz / 1024).toFixed(1)} kB)`);
    console.log(`bundle budget ok: ${(gz / 1024).toFixed(1)} kB gzipped JS`);
  }

  // Section 17/18: Android fullscreen, wake lock reacquire, canvas memory zeroing, touch targets.
  {
    const { context, page } = await newPage();
    await page.waitForTimeout(550);
    assert.ok((await page.evaluate(() => window.__wake.requests)) >= 1, "the screen is kept awake already on the home screen");
    const card = await boxOf(page.getByRole("button", { name: "Draw", exact: true }));
    await page.mouse.click(card.x + card.width / 2, card.y + card.height / 2);
    await page.locator(".screen.draw .sheet").waitFor();
    await page.waitForTimeout(350);
    const fs = await page.evaluate(() => window.__fs);
    assert.ok(fs.some((o) => o?.navigationUI === "hide"), "Android fullscreen requested with navigationUI hide");
    const wake = await page.evaluate(() => ({ ...window.__wake }));
    assert.ok(wake.requests >= 1, "wake lock requested on Draw");
    // Background then foreground re-asks for the wake lock.
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(80);
    const wake2 = await page.evaluate(() => window.__wake.requests);
    assert.ok(wake2 > wake.requests, "wake lock re-requested after visibilitychange");

    await checkTouchTargets(page, ".screen.home");
    await checkTouchTargets(page, ".screen.draw", true);
    await page.getByRole("button", { name: "Brush", exact: true }).click();
    await page.locator(".tray").waitFor();
    await page.waitForTimeout(350);
    await checkTouchTargets(page, ".tray", true);
    const stampTabs = await page.locator(".stamp-tabs .stamp-tab").evaluateAll((els) => {
      return els.length ? els.map((el) => el.getBoundingClientRect().height) : [];
    });
    void stampTabs;

    // Draw, then leave Draw to Preview: live canvas must be zeroed; returning must restore it and draw.
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    await page.keyboard.press("Escape");
    await page.locator(".tray-backdrop").click({ position: { x: 4, y: 4 } });
    await page.mouse.move(sheet.x + sheet.width * 0.25, sheet.y + sheet.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(sheet.x + sheet.width * 0.55, sheet.y + sheet.height * 0.4, { steps: 6 });
    await page.mouse.up();
    const beforeLeave = await paintPixelCount(page);
    const zeroBefore = await page.evaluate(() => window.__zeroedCanvases);
    await page.locator(".screen.draw .top .btn.go").click();
    await page.locator(".screen.prev .label").waitFor();
    const zeroAfter = await page.evaluate(() => window.__zeroedCanvases);
    assert.ok(zeroAfter > zeroBefore, "live page canvas width set to 0 when leaving Draw");
    assert.equal(await page.evaluate(() => window.__wake.releases), 0, "the screen stays awake while Dotty is open, on every screen");
    await checkTouchTargets(page, ".screen.prev");
    await page.locator(".prev .top .btn").click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.waitForTimeout(150);
    const sheet2 = await boxOf(page.locator(".screen.draw .sheet"));
    await page.mouse.move(sheet2.x + sheet2.width * 0.3, sheet2.y + sheet2.height * 0.65);
    await page.mouse.down();
    await page.mouse.move(sheet2.x + sheet2.width * 0.65, sheet2.y + sheet2.height * 0.75, { steps: 6 });
    await page.mouse.up();
    const afterReturn = await paintPixelCount(page);
    assert.ok(afterReturn > beforeLeave + 500, "drawing works after live canvas is restored");
    console.log("fullscreen, wake lock, canvas cleanup and touch target checks ok");
    await context.close();
  }

  // Connect sheet and stamp tab touch targets.
  {
    const { context, page } = await newPage(390, 664);
    await page.waitForTimeout(550);
    await page.getByRole("button", { name: "Dotty" }).click();
    await page.locator(".connect-sheet").waitFor();
    await page.waitForTimeout(350);
    await checkTouchTargets(page, ".connect-sheet");
    await page.locator(".sheet-close").click();
    await page.getByRole("button", { name: "Colour in" }).click();
    await page.locator(".sketch-grid .sketch-tile").first().waitFor();
    await page.locator(".sketch-grid .sketch-tile").first().click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Stamps", exact: true }).click();
    await page.locator(".stamp-tray").waitFor();
    await page.waitForTimeout(350);
    const tabSizes = await page.locator(".stamp-tab").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return [r.width, r.height];
      }),
    );
    assert.ok(tabSizes.every(([w, h]) => w >= 55.5 && h >= 55.5), `stamp tabs at least 56px (${JSON.stringify(tabSizes[0])})`);
    console.log("sheet and stamp tab touch targets ok");
    await context.close();
  }
  console.log("device pre-checks done");
} finally {
  await browser.close();
  await preview.stop();
}
