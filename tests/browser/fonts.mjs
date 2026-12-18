// The text fonts are inside the app, work offline, and have the letters each language needs.
import assert from "node:assert/strict";
import { launchBrowser, startPreview } from "./helpers.mjs";
import { FONT_STACKS } from "../../src/core/textLayout.ts";
import { ALPHABETS } from "../../src/core/phrases.ts";

const latin = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!?.,");
const german = Array.from("äöüÄÖÜß„“");
const cyrillic = Array.from(ALPHABETS.ru + ALPHABETS.ru.toLowerCase() + "ёЁ«»");
const armenian = Array.from(new Set(ALPHABETS.hy + ALPHABETS.hy.toLowerCase() + "՛՞։«»"));

/** The family that must draw these letters itself, not a fallback. */
const family = (font) => FONT_STACKS[font].split(",")[0].trim();
const checks = [];
for (const font of Object.keys(FONT_STACKS)) {
  checks.push({ font, family: family(font), script: "latin", chars: [...latin, ...german] });
  checks.push({ font, family: family(font), script: "cyrillic", chars: cyrillic });
}
checks.push({ font: "round", family: '"Noto Sans Armenian Variable"', script: "armenian", chars: armenian });
checks.push({ font: "classic", family: '"Noto Serif Armenian Variable"', script: "armenian", chars: armenian });
checks.push({ font: "pixel", family: family("pixel"), script: "armenian", chars: armenian });
// Proves the method can see a missing letter: Pangolin has no Armenian.
const control = { font: "hand", family: family("hand"), script: "armenian", chars: ["Ա", "ա", "Բ"] };

/** Letters the family lacks. Two different bundled fallbacks give the same width only when the family draws the letter itself. */
function missing(page, list) {
  return page.evaluate(async (list) => {
    const pools = {
      latin: ['"Tiny5 Variable"', '"Noto Serif Variable"', '"Nunito Variable"'],
      cyrillic: ['"Tiny5 Variable"', '"Noto Serif Variable"', '"Nunito Variable"'],
      armenian: ['"Noto Sans Armenian Variable"', '"Noto Serif Armenian Variable"', '"Tiny5 Variable"'],
    };
    const ctx = document.createElement("canvas").getContext("2d");
    const out = [];
    for (const { font, family, script, chars } of list) {
      const [a, b] = pools[script].filter((f) => f !== family);
      const text = chars.join("");
      for (const f of [family, a, b]) await document.fonts.load(`500 48px ${f}`, text);
      for (const ch of chars) {
        ctx.font = `500 48px ${family}, ${a}, serif`;
        const wa = ctx.measureText(ch).width;
        ctx.font = `500 48px ${family}, ${b}, monospace`;
        const wb = ctx.measureText(ch).width;
        if (Math.abs(wa - wb) > 0.01) out.push(`${font} (${family}) lacks ${ch}`);
      }
    }
    return out;
  }, list);
}

const preview = await startPreview();
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const page = await context.newPage();
  await page.goto(preview.url, { waitUntil: "networkidle" });

  assert.deepEqual(await missing(page, checks), [], "every font has the letters its languages need");
  assert.equal((await missing(page, [control])).length, 3, "the check notices letters a font does not have");

  // Offline: a new page from the service worker still gets every text font.
  await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state);
  await page.reload({ waitUntil: "networkidle" });
  await context.setOffline(true);
  const offline = await context.newPage();
  const requests = [];
  offline.on("requestfailed", (r) => requests.push(r.url()));
  await offline.goto(preview.url);
  await offline.locator(".screen.home").waitFor();
  const loaded = await offline.evaluate(async (families) => {
    const out = {};
    for (const f of families) out[f] = (await document.fonts.load(`500 48px ${f}`, "Aa")).length;
    return out;
  }, Object.keys(FONT_STACKS).map(family));
  for (const [f, n] of Object.entries(loaded)) assert.ok(n > 0, `${f} loads offline`);
  // Names from neighbouring languages (Łukasz, Şule, Jiří) still get their own font offline.
  const extended = await offline.evaluate(async (families) => {
    const out = {};
    for (const f of families) {
      try {
        out[f] = (await document.fonts.load(`500 48px ${f}`, "ŁłŞşřğ")).length;
      } catch (e) {
        out[f] = String(e);
      }
    }
    return out;
  }, Object.keys(FONT_STACKS).map(family));
  for (const [f, n] of Object.entries(extended)) assert.ok(typeof n === "number", `${f}: extended Latin offline: ${n}`);
  assert.deepEqual(requests, [], "nothing fails to load offline");
  await context.close();
  console.log("fonts: five text fonts, all letters for en, de, ru and hy, offline");
} finally {
  await browser.close();
  await preview.stop();
}
