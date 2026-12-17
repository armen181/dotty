// The living world: own stickers, the daily present, Dotty's tricks, paint that spreads, the sticker collection.
import assert from "node:assert/strict";
import { boxOf, launchBrowser, paintPixelCount, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv[2];
let failed = 0;

async function check(name, fn, options = {}) {
  if (only && !name.includes(only)) return;
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    await page.goto(preview.url + (options.query ?? ""), { waitUntil: "networkidle" });
    await sleep(900);
    await fn(page, context);
    assert.deepEqual(errors, [], "no errors on the page");
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(e.message ?? e).split("\n").slice(0, 3).join(" | ")}`);
  } finally {
    await context.close();
  }
}
const button = (page, name) => page.getByRole("button", { name, exact: true });

/** Opens a sketch; with `paint`, taps a colour into the middle of it. Then goes home. */
async function sketch(page, tile, paint = true) {
  await button(page, "Colour in").click({ force: true });
  await page.locator(".sketch-tile").nth(tile).click({ force: true });
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(600);
  const id = await page.evaluate(() => document.querySelector(".sheet") && 1);
  assert.ok(id);
  if (paint) {
    const s = await boxOf(page.locator(".draw .sheet"));
    await page.mouse.click(s.x + s.width / 2, s.y + s.height / 2);
    await sleep(900);
  }
  await page.locator(".draw .top .btn").first().click({ force: true });
  await page.locator(".screen.home").waitFor();
  await sleep(900);
}

await check("the child's newest drawings live on the home screen", async (page) => {
  assert.equal(await page.locator(".resident").count(), 5);
  assert.equal(await page.locator(".resident.mine").count(), 0, "friends only at first");
  await sketch(page, 1);
  await page.locator(".resident.mine").waitFor();
  assert.equal(await page.locator(".resident.mine").count(), 1);
  const corner = await page.locator(".resident.mine img").evaluate(async (img) => {
    await img.decode();
    const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
    c.getContext("2d").drawImage(img, 0, 0);
    return { alpha: c.getContext("2d").getImageData(0, 0, 1, 1).data[3], width: img.naturalWidth };
  });
  assert.equal(corner.alpha, 0, "cut out, not a white page");
  assert.ok(corner.width > 40);
});

await check("a tapped resident hops and Dotty does a new trick with every poke", async (page) => {
  await page.locator(".resident.r1").click({ force: true });
  await page.locator(".resident.r1.hop").waitFor();
  const seen = [];
  for (let i = 0; i < 4; i++) {
    await page.locator(".hero").click({ force: true });
    await page.locator('.hero[class*="trick-"]').waitFor();
    seen.push((await page.locator(".hero").getAttribute("class")).match(/trick-(\w+)/)[1]);
    await sleep(250);
  }
  assert.equal(new Set(seen).size, 4, `tricks: ${seen}`);
});

await check("the present opens a surprise sketch once a day", async (page) => {
  await page.locator(".present").click({ force: true });
  await page.locator(".surprise-show img").waitFor();
  await page.locator(".draw .sheet canvas").first().waitFor();
  const lines = await page.evaluate(() => {
    const c = document.querySelector('canvas[data-layer="lines"]');
    return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
  });
  assert.ok(lines, "a sketch is on the page");
  await page.locator(".draw .top .btn").first().click({ force: true });
  await page.locator(".screen.home").waitFor();
  assert.equal(await page.locator(".present").count(), 0, "no second present today");
  await page.evaluate(() => localStorage.setItem("dotty.gift", "2026-01-01"));
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".present").waitFor();
});

await check("a coloured sketch shows the child's own version with a star", async (page) => {
  await sketch(page, 1);
  await button(page, "Colour in").click({ force: true });
  await page.locator(".sketch-tile.done").waitFor();
  assert.equal(await page.locator(".sketch-tile.done").count(), 1);
  assert.equal(await page.locator(".sketch-tile.done .medal").count(), 1);
  assert.equal(await page.locator(".cat-done").count(), 1, "progress on the category");
  const box = await boxOf(page.locator(".sketch-tile.done"));
  assert.ok(Math.abs(box.width - box.height) < 8, `tile stays square: ${box.width} x ${box.height}`);
});

await check("a sketch that was only looked at is not saved", async (page) => {
  await sketch(page, 1, false);
  assert.equal(await page.locator(".resident.mine").count(), 0);
  await button(page, "My pictures").click({ force: true });
  await page.locator(".gallery-draw").waitFor();
});

await check("spreading paint leaves exactly the filled picture behind", async (page) => {
  await button(page, "Colour in").click({ force: true });
  await page.locator(".sketch-tile").nth(1).click({ force: true });
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(700);
  const s = await boxOf(page.locator(".draw .sheet"));
  await page.evaluate(() => {
    window.__veils = 0;
    new MutationObserver((list) => {
      for (const m of list) for (const n of m.addedNodes) if (n.className === "fill-veil") window.__veils++;
    }).observe(document.querySelector(".sheet"), { childList: true });
  });
  await page.mouse.click(s.x + s.width / 2, s.y + s.height * 0.42);
  await sleep(1300);
  const after = await paintPixelCount(page);
  assert.equal(await page.evaluate(() => window.__veils), 1, "effect ran");
  assert.equal(await page.locator(".fill-veil").count(), 0, "effect cleaned up");
  assert.ok(after > 5000, `painted pixels: ${after}`);
  await button(page, "One step back").click({ force: true });
  assert.equal(await paintPixelCount(page), 0, "undo is exact");
});

await check("Dotty watches the drawing and cheers", async (page) => {
  await button(page, "Draw").click({ force: true });
  await page.locator(".companion").waitFor();
  const s = await boxOf(page.locator(".draw .sheet"));
  await page.mouse.move(s.x + 40, s.y + 300);
  await page.mouse.down();
  await page.mouse.move(s.x + 60, s.y + 420, { steps: 8 });
  await sleep(120);
  const gaze = await page.locator(".companion").evaluate((e) => [parseFloat(e.style.getPropertyValue("--gx")), parseFloat(e.style.getPropertyValue("--gy"))]);
  assert.ok(gaze[0] < 0 && gaze[1] > 0, `eyes look at the finger, down left: ${gaze}`);
  await page.mouse.up();
  await page.locator(".companion.is-stroke").waitFor();
});

await check(
  "nothing moves when the device asks for less movement",
  async (page) => {
    const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().duration > 50).map((a) => a.animationName));
    assert.deepEqual(moving, []);
    assert.equal(await page.locator(".window").evaluate((e) => getComputedStyle(e).transform), "none", "card pictures are complete");
  },
  { reducedMotion: "reduce" },
);

for (const [width, height] of [[390, 664], [412, 915], [360, 560], [844, 340], [1180, 746], [820, 1106]]) {
  await check(
    `home fits ${width} x ${height}`,
    async (page) => {
      for (const sel of [".home .card", ".home .top .btn", ".hero", ".present"]) {
        for (const b of await page.locator(sel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
          assert.ok(b.left >= -1 && b.right <= width + 1 && b.top >= -1 && b.bottom <= height + 1, `${sel} inside the screen: ${JSON.stringify(b)}`);
          assert.ok(b.width >= 55 && b.height >= 55, `${sel} big enough: ${b.width} x ${b.height}`);
        }
      }
      const cut = await page.locator(".card .word").evaluateAll((els) =>
        els.filter((e) => { const w = e.getBoundingClientRect(), c = e.closest(".card").getBoundingClientRect(); return w.left < c.left || w.right > c.right || w.top < c.top || w.bottom > c.bottom; }).length,
      );
      assert.equal(cut, 0, "titles inside their cards");
    },
    { viewport: { width, height } },
  );
}
for (const lang of ["hy", "ru", "de"]) {
  await check(
    `titles fit in ${lang} on a 360 px phone`,
    async (page) => {
      const cut = await page.locator(".card .word").evaluateAll((els) =>
        els.filter((e) => [...e.querySelectorAll(".word-part")].some((p) => { const w = p.getBoundingClientRect(), c = e.closest(".card").getBoundingClientRect(), a = e.parentElement.querySelector(".art").getBoundingClientRect(); return w.left < c.left || w.right > c.right || (w.left < a.right - 6 && w.right > a.left + 6); })).map((e) => e.textContent),
      );
      assert.deepEqual(cut, []);
    },
    { viewport: { width: 360, height: 640 }, query: `?lang=${lang}` },
  );
}

await browser.close();
await preview.stop();
console.log(failed ? `${failed} world checks FAILED` : "all world checks passed");
process.exitCode = failed ? 1 : 0;
