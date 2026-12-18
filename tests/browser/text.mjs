// The Words tool: typing text onto the page, then moving, resizing, restyling and deleting it. Real touch events.
import assert from "node:assert/strict";
import { boxOf, launchBrowser, screenshotDir, startPreview } from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = process.argv[2];
let failed = 0;

async function check(name, fn) {
  if (only && !name.includes(only)) return;
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(e.message ?? e).split("\n").slice(0, 3).join("\n      ")}`);
  }
}

async function open({ width = 412, height = 915, lang, label } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  if (lang) await context.addInitScript((lang) => localStorage.setItem("dotty.settings", JSON.stringify({ lang })), lang);
  if (label) await context.addInitScript((label) => localStorage.setItem("dotty.label", JSON.stringify(label)), label);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(preview.url, { waitUntil: "networkidle" });
  await sleep(700);
  const cdp = await context.newCDPSession(page);
  await tap(cdp, page.locator(".screen.home .card").first());
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(700);
  return { context, page, cdp };
}

const touch = (cdp, type, points) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })) });
async function tapAt(cdp, x, y) {
  await touch(cdp, "touchStart", [[x, y]]);
  await sleep(60);
  await touch(cdp, "touchEnd", []);
  await sleep(120);
}
async function tap(cdp, locator) {
  await locator.waitFor();
  const b = await boxOf(locator);
  await tapAt(cdp, b.x + b.width / 2, b.y + b.height / 2);
}
async function drag(cdp, [x0, y0], [x1, y1]) {
  await touch(cdp, "touchStart", [[x0, y0]]);
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, "touchMove", [[x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10]]);
    await sleep(16);
  }
  await touch(cdp, "touchEnd", []);
  await sleep(300);
}
/** A point on the page, as shares of its width and height. */
async function onPage(page, fx, fy) {
  const b = await boxOf(page.locator(".draw .sheet"));
  return [b.x + b.width * fx, b.y + b.height * fy];
}
const button = (page, name) => page.getByRole("button", { name, exact: true });

/** Pixels of one layer: how many are drawn, how many are dark, how many are red, and which rows have any. */
const layer = (page, name) =>
  page.evaluate((name) => {
    const c = document.querySelector(`canvas[data-layer="${name}"]`);
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let drawn = 0, dark = 0, red = 0, top = c.height, bottom = -1, left = c.width;
    for (let p = 0; p < d.length / 4; p++) {
      if (d[p * 4 + 3] < 200) continue;
      const [r, g, b] = [d[p * 4], d[p * 4 + 1], d[p * 4 + 2]];
      if (r > 240 && g > 240 && b > 240) continue; // the white edge
      drawn++;
      if (r < 90 && g < 90) dark++;
      if (r > 220 && g < 110 && b < 120) red++;
      const y = Math.floor(p / c.width), x = p % c.width;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
    }
    return { drawn, dark, red, top, bottom, left, width: c.width, height: c.height };
  }, name);

/** Words tool, tap the page, type, Done. */
async function write(page, cdp, text, at = [0.5, 0.4]) {
  if (!(await page.locator(".tools .t-text.on").count())) await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, ...at)));
  await page.locator(".text-editor-layer.open").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "TEXTAREA", "the keyboard is up at once");
  if (text) await page.keyboard.type(text);
  await tap(cdp, button(page, "Done"));
  await sleep(300);
}

await check("the Words button takes the place of the thickness button", async () => {
  const { context, page } = await open();
  const labels = await page.locator(".tools .btn").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const sizes = await page.locator(".tools .t-size").count();
  await context.close();
  assert.deepEqual(labels, ["Brush", "Paint bucket", "Stamps", "Eraser", "Words", "Big paper"]);
  assert.equal(sizes, 0);
});

await check("type words onto the page; undo takes them away", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  const open_ = await page.locator(".text-editor-layer.open").count();
  const written = await layer(page, "text");
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const undone = await layer(page, "text");
  await context.close();
  assert.equal(open_, 0, "the editor closes");
  assert.ok(written.drawn > 1500, `words on the page: ${written.drawn}`);
  assert.equal(undone.drawn, 0, "undo removes the words");
});

await check("Done with nothing typed leaves no box and goes back to the brush", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "");
  const text = await layer(page, "text");
  const brush = await page.locator(".tools .t-brush.on").count();
  const boxes = await page.locator(".text-box").count();
  await context.close();
  assert.equal(text.drawn, 0);
  assert.equal(boxes, 0);
  assert.equal(brush, 1, "brush selected again");
});

await check("with Words chosen, a finger on the page does not draw", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await drag(cdp, await onPage(page, 0.2, 0.7), await onPage(page, 0.8, 0.75));
  const paint = await layer(page, "paint");
  const editor = await page.locator(".text-editor-layer.open").count();
  await context.close();
  assert.equal(paint.drawn, 0);
  assert.equal(editor, 0, "a drag is not a tap");
});

await check("thickness is still in the brush tray and in big paper", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Brush"));
  await tap(cdp, button(page, "Brush"));
  const sizes = await page.locator(".brush-tray .size-choice").count();
  await tapAt(cdp, 5, 5);
  await tap(cdp, button(page, "Big paper"));
  await sleep(400);
  const floats = await page.locator(".big-controls .float").count();
  const thickness = await page.locator(".big-controls .float.size").count();
  await context.close();
  assert.equal(sizes, 3);
  assert.equal(floats, 4);
  assert.equal(thickness, 1);
});

const frame = (page) => boxOf(page.locator(".text-box.on"));

await check("drag a box to move it; one undo puts it back", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  const before = await frame(page);
  const start = [before.x + before.width / 2, before.y + before.height / 2];
  await drag(cdp, start, [start[0] + 60, start[1] + 100]);
  const moved = await frame(page);
  const textMoved = await layer(page, "text");
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const back = await frame(page);
  await context.close();
  assert.ok(Math.abs(moved.x - before.x - 60) < 3 && Math.abs(moved.y - before.y - 100) < 3, `moved by ${moved.x - before.x}, ${moved.y - before.y}`);
  assert.ok(textMoved.drawn > 1000, "the words moved with the frame");
  assert.ok(Math.abs(back.x - before.x) < 3 && Math.abs(back.y - before.y) < 3, "undo puts it back");
});

await check("the resize handle makes the box narrower, the words wrap, undo restores", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo Oma und Opa");
  const before = await frame(page);
  const rowsBefore = await layer(page, "text");
  const handle = await boxOf(button(page, "Wider or narrower"));
  await drag(cdp, [handle.x + handle.width / 2, handle.y + handle.height / 2], [handle.x + handle.width / 2 - 160, handle.y + handle.height / 2]);
  const after = await frame(page);
  const rowsAfter = await layer(page, "text");
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const back = await frame(page);
  await context.close();
  assert.ok(after.width < before.width - 100, `narrower: ${before.width} -> ${after.width}`);
  assert.ok(rowsAfter.bottom - rowsAfter.top > (rowsBefore.bottom - rowsBefore.top) * 1.5, "more lines");
  assert.ok(after.height > before.height * 1.5, "the frame grows with the words");
  assert.ok(Math.abs(back.width - before.width) < 3, "undo restores the width");
});

await check("delete removes the box; undo brings it back", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  await tap(cdp, button(page, "Delete words"));
  await sleep(300);
  const gone = await layer(page, "text");
  const frames = await page.locator(".text-box").count();
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const back = await layer(page, "text");
  await context.close();
  assert.equal(gone.drawn, 0);
  assert.equal(frames, 0);
  assert.ok(back.drawn > 1000);
});

await check("a crayon recolours the chosen box and stays on Words; undo turns it back", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Black"));
  await write(page, cdp, "Hallo");
  const black = await layer(page, "text");
  await tap(cdp, button(page, "Red"));
  await sleep(300);
  const red = await layer(page, "text");
  const words = await page.locator(".tools .t-text.on").count();
  const lit = await page.locator(".crayons .crayon.on").getAttribute("aria-label");
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const again = await layer(page, "text");
  await context.close();
  assert.ok(black.dark > 1000 && black.red === 0, "black first");
  assert.ok(red.red > 1000 && red.dark < 50, "red after the crayon");
  assert.equal(words, 1, "still on Words");
  assert.equal(lit, "Red", "the crayon row shows the box colour");
  assert.ok(again.dark > 1000 && again.red === 0, "undo: black again");
});

await check("a tap beside the chosen box puts the frame away and goes back to the brush", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo", [0.5, 0.2]);
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.85)));
  const frames = await page.locator(".text-box.on").count();
  const brush = await page.locator(".tools .t-brush.on").count();
  const editor = await page.locator(".text-editor-layer.open").count();
  await context.close();
  assert.equal(frames, 0);
  assert.equal(brush, 1);
  assert.equal(editor, 0, "no new box");
});

await check("tap the chosen box to change its words", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  await tap(cdp, page.locator(".text-box.on"));
  await page.locator(".text-editor-layer.open").waitFor();
  const value = await page.locator(".text-input").inputValue();
  const focused = await page.evaluate(() => document.activeElement?.className);
  await page.keyboard.type(" Oma");
  await tap(cdp, button(page, "Done"));
  await sleep(300);
  await tap(cdp, page.locator(".text-box.on"));
  const changed = await page.locator(".text-input").inputValue();
  await context.close();
  assert.equal(value, "Hallo");
  assert.equal(focused, "text-input", "keyboard up at once");
  assert.equal(changed, "Hallo Oma");
});

await check("handles stay whole and on screen at the corner of a round label", async () => {
  const { context, page, cdp } = await open({ label: { id: "50round", widthMm: 50, heightMm: 50, round: true } });
  await write(page, cdp, "Hi", [0.5, 0.5]);
  const f = await frame(page);
  const sheet = await boxOf(page.locator(".draw .sheet"));
  // Drag far past the top-right corner of the page.
  await drag(cdp, [f.x + f.width / 2, f.y + f.height / 2], [sheet.x + sheet.width + 200, sheet.y - 200]);
  const del = await boxOf(button(page, "Delete words"));
  const res = await boxOf(button(page, "Wider or narrower"));
  const vw = page.viewportSize();
  const topAt = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute("aria-label"), [del.x + del.width / 2, del.y + del.height / 2]);
  await context.close();
  for (const [name, b] of [["delete", del], ["resize", res]]) {
    assert.ok(b.width >= 47.5 && b.height >= 47.5, `${name} is ${b.width} x ${b.height}`);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= vw.width && b.y + b.height <= vw.height, `${name} on screen`);
  }
  assert.equal(topAt, "Delete words", "nothing covers the delete button");
});

await check("Review Focus 2: 130 characters, huge, narrowest box: still 120 characters and grabbable", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.3)));
  await page.locator(".text-editor-layer.open").waitFor();
  await tap(cdp, button(page, "Huge"));
  await page.locator(".text-input").focus();
  await page.keyboard.type("x".repeat(130));
  const length = (await page.locator(".text-input").inputValue()).length;
  await tap(cdp, button(page, "Done"));
  await sleep(300);
  const handle = await boxOf(button(page, "Wider or narrower"));
  await drag(cdp, [handle.x + handle.width / 2, handle.y + handle.height / 2], [0, handle.y + handle.height / 2]);
  const f = await frame(page);
  const sheet = await boxOf(page.locator(".draw .sheet"));
  const del = await boxOf(button(page, "Delete words"));
  await context.close();
  assert.equal(length, 120);
  const onPageX = Math.min(f.x + f.width, sheet.x + sheet.width) - Math.max(f.x, sheet.x);
  const onPageY = Math.min(f.y + f.height, sheet.y + sheet.height) - Math.max(f.y, sheet.y);
  const mm = sheet.width / 30;
  assert.ok(onPageX >= 8 * mm - 2 && onPageY >= 8 * mm - 2, `8 mm stays on the page: ${onPageX}, ${onPageY}`);
  assert.ok(f.width >= 10 * mm - 2, `at least 10 mm wide: ${f.width / mm} mm`);
  assert.ok(del.x >= 0 && del.y >= 0 && del.x + del.width <= 412 && del.y + del.height <= 915, "delete button reachable");
});

await check("Review Focus 4: the editor covers undo, and undo during a drag does nothing", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.3)));
  await page.locator(".text-editor-layer.open").waitFor();
  const undo = await boxOf(button(page, "One step back"));
  const covered = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".text-editor-layer"), [undo.x + undo.width / 2, undo.y + undo.height / 2]);
  await page.keyboard.type("Hallo");
  await tap(cdp, button(page, "Done"));
  await sleep(300);
  // One finger drags the box; meanwhile undo is clicked (a mouse: Chrome makes no click from a second finger).
  const f = await frame(page);
  const a = [f.x + f.width / 2, f.y + f.height / 2];
  const u = [undo.x + undo.width / 2, undo.y + undo.height / 2];
  await touch(cdp, "touchStart", [a]);
  for (let i = 1; i <= 5; i++) {
    await touch(cdp, "touchMove", [[a[0], a[1] + i * 12]]);
    await sleep(16);
  }
  await page.evaluate(() => {
    window.undoClicks = 0;
    document.querySelector('[aria-label="One step back"]').addEventListener("click", () => window.undoClicks++);
  });
  await page.mouse.click(u[0], u[1]);
  await sleep(60);
  await touch(cdp, "touchMove", [[a[0], a[1] + 70]]);
  await touch(cdp, "touchEnd", []);
  await sleep(300);
  assert.equal(await page.evaluate(() => window.undoClicks), 1, "undo really was clicked during the drag");
  // Two steps: the move, then the new box.
  await tap(cdp, button(page, "One step back"));
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  const left = await layer(page, "text");
  await context.close();
  assert.ok(covered, "the editor lies over the undo button");
  assert.equal(left.drawn, 0, "the box can still be undone completely");
});

await check("Review Focus 5: the frame follows the box when the screen turns", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo", [0.4, 0.3]);
  const share = async () => {
    const f = await frame(page);
    const s = await boxOf(page.locator(".draw .sheet"));
    return [(f.x - s.x) / s.width, (f.y - s.y) / s.height, f.width / s.width];
  };
  const upright = await share();
  await page.setViewportSize({ width: 915, height: 412 });
  await sleep(600);
  const sideways = await share();
  await context.close();
  upright.forEach((v, i) => assert.ok(Math.abs(v - sideways[i]) < 0.01, `same place on the page: ${upright} vs ${sideways}`));
});

const hashOf = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('canvas[data-layer="text"]');
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + 7 * d[i + 1] + 13 * d[i + 3]) | 0;
    return h;
  });
const pressed = (page, name) => page.locator(".text-editor").getByRole("button", { name, exact: true }).getAttribute("aria-pressed");

await check("font, size, bold, italic and colour change the words on the page; the next box starts alike", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.12)));
  await page.locator(".text-editor-layer.open").waitFor();
  await page.keyboard.type("Hallo");
  await sleep(200);
  const hashes = [await hashOf(page)];
  for (const name of ["Classic", "Huge", "Bold", "Italic", "Blue"]) {
    await tap(cdp, page.locator(".text-editor").getByRole("button", { name, exact: true }));
    await sleep(250);
    hashes.push(await hashOf(page));
  }
  const look = await page.locator(".text-input").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { family: cs.fontFamily, style: cs.fontStyle, weight: cs.fontWeight, color: cs.color };
  });
  await tap(cdp, button(page, "Done"));
  // The huge words now reach down to about 0.8 of the page: tap below them.
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.93)));
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.97)));
  await page.locator(".text-editor-layer.open").waitFor();
  const fresh = await page.locator(".text-input").inputValue();
  const next = {};
  for (const name of ["Classic", "Huge", "Bold", "Italic", "Blue"]) next[name] = await pressed(page, name);
  await context.close();
  assert.equal(fresh, "", "a new, empty box");
  assert.equal(new Set(hashes).size, hashes.length, "every choice changes the words on the page");
  assert.ok(look.family.startsWith('"Noto Serif Variable"'), look.family);
  assert.equal(look.style, "italic");
  assert.equal(look.weight, "800");
  assert.equal(look.color, "rgb(46, 123, 255)");
  assert.deepEqual(next, { Classic: "true", Huge: "true", Bold: "true", Italic: "true", Blue: "true" });
});

await check("the editor speaks every language and fits 360 px", async () => {
  const want = {
    en: { samples: ["Aa", "Aa", "Aa", "Aa", "Aa"], fonts: ["Round", "Classic", "Pixel", "Handwriting", "Bubbles"], done: "Done" },
    de: { samples: ["Aa", "Aa", "Aa", "Aa", "Aa"], fonts: ["Rund", "Klassisch", "Pixel", "Handschrift", "Blasen"], done: "Fertig" },
    ru: { samples: ["Аа", "Аа", "Аа", "Аа", "Аа"], fonts: ["Круглый", "Классический", "Пиксели", "Рукописный", "Пузыри"], done: "Готово" },
    hy: { samples: ["Աա", "Աա", "Աա", "Aa", "Aa"], fonts: ["Կլոր", "Դասական", "Պիքսել", "Ձեռագիր", "Պղպջակներ"], done: "Պատրաստ է" },
  };
  for (const [lang, w] of Object.entries(want)) {
    const { context, page, cdp } = await open({ width: 360, height: 600, lang });
    await tap(cdp, page.locator(".tools .t-text"));
    await tapAt(cdp, ...(await onPage(page, 0.5, 0.3)));
    await page.locator(".text-editor-layer.open").waitFor();
    await sleep(350);
    const fonts = page.locator(".text-editor .text-font");
    const samples = await fonts.evaluateAll((els) => els.map((e) => e.textContent));
    const labels = await fonts.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    const done = await page.locator(".text-done").getAttribute("aria-label");
    const panel = await boxOf(page.locator(".text-editor"));
    const sizes = await page.locator(".text-editor .text-size").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    await page.screenshot({ path: `${screenshotDir()}/text-editor-${lang}-360.png` });
    await context.close();
    assert.deepEqual(samples, w.samples, `${lang} samples`);
    assert.deepEqual(labels, w.fonts, `${lang} font names`);
    assert.equal(done, w.done, `${lang} done`);
    assert.equal(sizes.length, 5, `${lang} five sizes`);
    assert.ok(panel.x >= 0 && panel.x + panel.width <= 360, `${lang} editor fits: ${panel.x} + ${panel.width}`);
  }
});

await check("with the keyboard up, the typing field and Done stay visible", async () => {
  for (const [width, height] of [[844, 200], [390, 330]]) {
    const { context, page, cdp } = await open({ width, height: height < 300 ? 340 : 664 });
    await tap(cdp, button(page, "Words"));
    await tapAt(cdp, ...(await onPage(page, 0.5, 0.4)));
    await page.locator(".text-editor-layer.open").waitFor();
    // The keyboard takes the bottom of the screen: the page itself gets shorter.
    await page.setViewportSize({ width, height });
    await sleep(400);
    const input = await boxOf(page.locator(".text-input"));
    const done = await boxOf(page.locator(".text-done"));
    await context.close();
    for (const [name, b] of [["typing field", input], ["Done", done]]) {
      assert.ok(b.y >= 0 && b.y + b.height <= height + 0.5 && b.x >= 0 && b.x + b.width <= width + 0.5, `${width}x${height}: ${name} at ${JSON.stringify(b)}`);
    }
  }
});

// Fixes from the review of the whole branch.

await check("Big paper while Words is on: the child can draw", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  await tap(cdp, button(page, "Big paper"));
  await sleep(500);
  await drag(cdp, await onPage(page, 0.2, 0.8), await onPage(page, 0.8, 0.85));
  const paint = await layer(page, "paint");
  await context.close();
  assert.ok(paint.drawn > 500, `a line on the big paper: ${paint.drawn}`);
});

await check("words typed in an open editor are saved without pressing Done", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.3)));
  await page.locator(".text-editor-layer.open").waitFor();
  await page.keyboard.type("Hallo Oma");
  await sleep(2200);
  const saved = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("dotty-pictures");
      req.onsuccess = () => resolve(req.result);
    });
    if (!db.objectStoreNames.contains("pictures")) return null;
    const get = (key) =>
      new Promise((resolve) => {
        const req = db.transaction("pictures").objectStore("pictures").get(key);
        req.onsuccess = () => resolve(req.result);
      });
    const index = (await get("gallery:index")) ?? [];
    const record = index.length ? await get(`picture:${index[0]}`) : null;
    return record?.texts?.map((b) => b.text) ?? null;
  });
  await context.close();
  assert.deepEqual(saved, ["Hallo Oma"]);
});

await check("a tall box pushed off the top never covers Home, Undo or Print, and stays grabbable", async () => {
  const { context, page, cdp } = await open();
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.4)));
  await page.locator(".text-editor-layer.open").waitFor();
  await page.keyboard.type("A");
  for (const line of ["B", "C", "D", "E"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(line);
  }
  await tap(cdp, button(page, "Done"));
  await sleep(300);
  const f = await frame(page);
  await drag(cdp, [f.x + f.width / 2, f.y + f.height / 2], [f.x + f.width / 2, -400]);
  const hits = {};
  for (const name of ["Start page", "One step back", "Print!"]) {
    const b = await boxOf(button(page, name));
    hits[name] = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("button")?.getAttribute("aria-label") ?? null, [b.x + b.width / 2, b.y + b.height / 2]);
  }
  const sheet = await boxOf(page.locator(".draw .sheet"));
  const grab = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".text-box"), [sheet.x + sheet.width / 2, sheet.y + 20]);
  await context.close();
  assert.deepEqual(hits, { "Start page": "Start page", "One step back": "One step back", "Print!": "Print!" });
  assert.ok(grab, "the part on the page can still be grabbed");
});

await check("after undoing the chosen box, a tap on the page starts a new one", async () => {
  const { context, page, cdp } = await open();
  await write(page, cdp, "Hallo");
  await tap(cdp, button(page, "One step back"));
  await sleep(300);
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.6)));
  await sleep(300);
  const editor = await page.locator(".text-editor-layer.open").count();
  await context.close();
  assert.equal(editor, 1);
});

await check("small words on a big label are still at least 48 px to grab", async () => {
  const { context, page, cdp } = await open({ width: 360, height: 600, label: { id: "50x80", widthMm: 50, heightMm: 80, round: false } });
  await tap(cdp, button(page, "Words"));
  await tapAt(cdp, ...(await onPage(page, 0.5, 0.4)));
  await page.locator(".text-editor-layer.open").waitFor();
  await tap(cdp, button(page, "Tiny"));
  await page.locator(".text-input").focus();
  await page.keyboard.type("hi");
  await tap(cdp, button(page, "Done"));
  await sleep(300);
  const f = await frame(page);
  const cx = f.x + f.width / 2, cy = f.y + f.height / 2;
  const reach = await page.evaluate(([cx, cy]) => [-23, 23].map((d) => !!document.elementFromPoint(cx, cy + d)?.closest(".text-box")), [cx, cy]);
  await context.close();
  assert.ok(f.height < 30, `the frame itself is small: ${f.height}`);
  assert.deepEqual(reach, [true, true], "grabbable 23 px above and below the middle");
});

await browser.close();
await preview.stop();
console.log(failed ? `${failed} text checks FAILED` : "all text checks passed");
process.exitCode = failed ? 1 : 0;
