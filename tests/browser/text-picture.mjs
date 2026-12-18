// Text boxes are part of a saved picture: they come back, show on the page, count as content and print.
import assert from "node:assert/strict";
import { boxOf, gotoApp, launchBrowser, startPreview, touchStroke } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();

/** 412 x 915 upright: the default 50 x 30 label gives a 720 x 1152 page. */
const BOX = { id: "t1", text: "Hallo Oma", font: "hand", size: 2, bold: true, italic: false, ink: 1, x: 40, y: 400, width: 640 };

async function newPage({ slowHand = false } = {}) {
  // Service workers off, so the test can hold back the Pangolin file and see the text redrawn once it arrives.
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    serviceWorkers: "block",
  });
  if (slowHand) {
    await context.route(/pangolin-.*\.woff2$/, async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
  }
  const page = await context.newPage();
  await gotoApp(page, preview.url);
  return { context, page };
}

/** Writes saved pictures straight into the app's storage, as if they had been drawn before. */
async function seed(page, records) {
  await page.evaluate(async (records) => {
    const blank = (w, h) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return new Promise((r) => c.toBlob(r, "image/png"));
    };
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("dotty-pictures");
      req.onupgradeneeded = () => req.result.createObjectStore("pictures");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Blobs first: a storage transaction closes as soon as the code waits for anything else.
    const page = await blank(720, 1152), thumb = await blank(200, 320);
    const tx = db.transaction("pictures", "readwrite");
    const store = tx.objectStore("pictures");
    const now = Date.now();
    for (const [i, r] of records.entries()) {
      store.put(
        {
          id: r.id,
          createdAt: now - i * 1000,
          updatedAt: now - i * 1000,
          label: { widthMm: 50, heightMm: 30, round: false },
          page: { widthMm: 30, heightMm: 48 },
          paint: page,
          lines: page,
          thumb,
          printed: 0,
          ...(r.texts ? { texts: r.texts } : {}),
        },
        `picture:${r.id}`,
      );
    }
    store.put(records.map((r) => r.id), "gallery:index");
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  }, records);
  await page.reload({ waitUntil: "networkidle" });
}

async function openSaved(page, id) {
  await page.getByRole("button", { name: "My pictures" }).click();
  // The cards swing on their ropes, so they never hold still for a normal click.
  await page.locator(`.pic-card[data-id="${id}"]`).click({ force: true });
  await page.locator('.screen.draw canvas[data-layer="text"]').waitFor({ state: "attached" });
}

/** Dark pixels of the text layer inside a page rectangle, and a fingerprint of the whole layer. */
function textLayer(page, [x0, y0, x1, y1] = [0, 0, 720, 1152]) {
  return page.evaluate(([x0, y0, x1, y1]) => {
    const c = document.querySelector('canvas[data-layer="text"]');
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let dark = 0, hash = 0;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        hash = (hash * 31 + d[i] + d[i + 3]) | 0;
        if (x >= x0 && x < x1 && y >= y0 && y < y1 && d[i + 3] > 200 && d[i] < 100) dark++;
      }
    }
    return { dark, hash, width: c.width, height: c.height };
  }, [x0, y0, x1, y1]);
}

let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name}\n${e.stack}`);
  }
}

try {
  let reference;
  await check("saved text comes back on the page, in its own font", async () => {
    const { context, page } = await newPage();
    await seed(page, [{ id: "pic-text", texts: [BOX] }]);
    // The font is ready before the picture opens, so this is the right drawing whatever the app does about late fonts.
    await page.evaluate(() => document.fonts.load('800 168px "Pangolin"', "Hallo Oma"));
    await openSaved(page, "pic-text");
    await page.waitForTimeout(800);
    reference = await textLayer(page, [40, 400, 680, 804]);
    await context.close();
    assert.equal(reference.width, 720);
    assert.equal(reference.height, 1152);
    assert.ok(reference.dark > 2000, `letters on the page: ${reference.dark} dark pixels`);
  });

  await check("text is redrawn once a late font arrives", async () => {
    const { context, page } = await newPage({ slowHand: true });
    await seed(page, [{ id: "pic-text", texts: [BOX] }]);
    await openSaved(page, "pic-text");
    await page.waitForTimeout(2600);
    const late = await textLayer(page, [40, 400, 680, 804]);
    await context.close();
    assert.equal(late.hash, reference.hash, "same pixels as when the font was ready at once");
  });

  await check("a page with only text prints, and the dots show the words", async () => {
    const { context, page } = await newPage();
    await seed(page, [{ id: "pic-text", texts: [BOX] }]);
    await openSaved(page, "pic-text");
    await page.getByRole("button", { name: "Print!" }).click();
    await page.locator('[data-screen="preview"]').waitFor();
    await page.waitForTimeout(600);
    const dots = await page.evaluate(() => {
      const c = document.querySelector(".preview-dots, canvas.dots, [data-screen=preview] canvas:not(.preview-colors)");
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      // The box is page x 40..680, y 400..804 of 720 x 1152, so dots x 13..226, y 133..268 of 240 x 384.
      let inside = 0;
      for (let y = 133; y < 268; y++) for (let x = 13; x < 226; x++) if (d[(y * c.width + x) * 4] === 0) inside++;
      return { inside, width: c.width, height: c.height };
    });
    await context.close();
    assert.deepEqual([dots.width, dots.height], [240, 384]);
    assert.ok(dots.inside > 200, `black dots where the words are: ${dots.inside}`);
  });

  await check("the gallery picture shows the words after the next save", async () => {
    const { context, page } = await newPage();
    const cdp = await context.newCDPSession(page);
    await seed(page, [{ id: "pic-text", texts: [BOX] }]);
    await openSaved(page, "pic-text");
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    // A small stroke low on the page, away from the words, so the picture is saved again.
    await touchStroke(cdp, [[sheet.x + sheet.width * 0.3, sheet.y + sheet.height * 0.92], [sheet.x + sheet.width * 0.6, sheet.y + sheet.height * 0.92]]);
    await page.getByRole("button", { name: "Start page", exact: true }).click();
    await page.locator(".screen.home").waitFor();
    await page.getByRole("button", { name: "My pictures" }).click();
    const img = page.locator('.pic-card[data-id="pic-text"] img.pic-thumb');
    await img.waitFor();
    await page.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle());
    const dark = await img.evaluate((el) => {
      const c = document.createElement("canvas");
      c.width = el.naturalWidth;
      c.height = el.naturalHeight;
      const ctx = c.getContext("2d");
      ctx.drawImage(el, 0, 0);
      // Words: page y 400..804 of 1152, the upper middle of the thumbnail.
      const d = ctx.getImageData(0, Math.round(c.height * 0.35), c.width, Math.round(c.height * 0.35)).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 100) n++;
      return n;
    });
    await context.close();
    assert.ok(dark > 100, `words in the thumbnail: ${dark} dark pixels`);
  });

  await check("overlapping boxes print like the screen: letters hidden under a white edge stay hidden", async () => {
    const { context, page } = await newPage();
    const over = { id: "t2", text: "HHHH", font: "round", size: 3, bold: true, italic: false, ink: 1, x: 110, y: 420, width: 640 };
    await seed(page, [{ id: "pic-text", texts: [{ ...BOX, id: "t1", text: "HHHH", font: "round", size: 3, y: 300 }, over] }]);
    await openSaved(page, "pic-text");
    await page.waitForTimeout(800);
    // Print dots (240 x 384) whose 3 x 3 page pixels are all white edge on the screen.
    const white = await page.evaluate(() => {
      const c = document.querySelector('canvas[data-layer="text"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      const out = [];
      for (let y = 0; y < 384; y++) {
        for (let x = 0; x < 240; x++) {
          let all = true;
          for (let yy = 0; yy < 3 && all; yy++) for (let xx = 0; xx < 3 && all; xx++) {
            const i = ((y * 3 + yy) * c.width + x * 3 + xx) * 4;
            all = d[i + 3] > 200 && d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240;
          }
          if (all) out.push(y * 240 + x);
        }
      }
      return out;
    });
    await page.getByRole("button", { name: "Print!" }).click();
    await page.locator('[data-screen="preview"]').waitFor();
    await page.waitForTimeout(600);
    const inked = await page.evaluate((white) => {
      const c = document.querySelector(".preview-dots");
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      return white.filter((p) => d[p * 4] === 0).length;
    }, white);
    await context.close();
    assert.ok(white.length > 200, `there is white edge to look at: ${white.length}`);
    assert.equal(inked, 0, "no dots where the screen shows white edge");
  });

  await check("an older picture without text still opens, with an empty text layer", async () => {
    const { context, page } = await newPage();
    await seed(page, [{ id: "pic-old" }]);
    await openSaved(page, "pic-old");
    await page.waitForTimeout(300);
    const layer = await textLayer(page);
    await context.close();
    assert.equal(layer.dark, 0);
  });
} finally {
  await browser.close();
  await preview.stop();
}
console.log(failed ? `${failed} text picture checks FAILED` : "all text picture checks passed");
process.exitCode = failed ? 1 : 0;
