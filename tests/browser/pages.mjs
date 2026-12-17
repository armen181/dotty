// The build as GitHub Pages serves it: below /dotty/, 404 for everything else, and without our own headers.
// Nothing may be missing, the security rules must be in the page itself, and it must still open offline.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { boxOf, launchBrowser } from "./helpers.mjs";

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".txt": "text/plain",
};
const missing = [];
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.startsWith("/dotty/") ? normalize(path.slice(7)) || "index.html" : null;
  try {
    const body = await readFile(join("dist", file === "." ? "index.html" : file));
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? (file === "." ? "text/html" : "application/octet-stream") });
    res.end(body);
  } catch {
    missing.push(path);
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/dotty/`;

const browser = await launchBrowser(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, permissions: ["camera"],
  });
  // The roll in the simulated printer is known already, so nothing asks for its size.
  await context.addInitScript(() => {
    const label = { id: "50x30", widthMm: 50, heightMm: 30, round: false };
    localStorage.setItem("dotty.rollLabels", JSON.stringify({ 10262260: label }));
    localStorage.setItem("dotty.label", JSON.stringify(label));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} ${m.location().url}`));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const home = async () => {
    await page.locator(".draw .top .btn").first().click({ force: true });
    await page.locator(".screen.home").waitFor();
    await sleep(900);
  };

  await page.goto(`${url}?sim=1`, { waitUntil: "networkidle" });
  await sleep(600);
  assert.deepEqual(missing, [], "home: files that were not found");

  // Colour a sketch (its picture, and the fill worker), then look at the label and print it.
  await button("Colour in").click({ force: true });
  await page.locator(".sketch-tile").nth(1).click({ force: true });
  await page.locator(".draw .sheet canvas").first().waitFor();
  await sleep(800);
  const sheet = await boxOf(page.locator(".draw .sheet"));
  await page.mouse.click(sheet.x + sheet.width / 2, sheet.y + sheet.height / 2);
  await page.waitForFunction(() => {
    const c = document.querySelector('canvas[data-layer="paint"]');
    return c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
  });
  await button("Print!").click();
  await page.locator(".screen.prev .label").waitFor();
  await sleep(1900);
  await page.locator(".prev .big").click();
  await page.locator('.connect-sheet [data-action="connect"]').click();
  await page.locator('main[data-screen="printing"][data-stage="done"]').waitFor({ timeout: 30000 });
  await sleep(800);
  await page.locator('.print-actions [data-action="home"]').click({ force: true });
  await page.locator(".screen.home").waitFor();
  await sleep(900);

  // The stamps, then the camera with its photo looks.
  await button("Draw").click({ force: true });
  await page.locator(".draw .sheet canvas").first().waitFor();
  await button("Stamps").click();
  await page.locator(".stamp-tray img").first().waitFor();
  await sleep(500);
  await page.locator(".tray-backdrop").first().click({ position: { x: 5, y: 5 } });
  await home();
  await button("Camera").click({ force: true });
  await page.waitForFunction(() => document.querySelector(".camera-frame video")?.videoWidth > 0);
  await page.locator(".shutter").click();
  await page.locator(".looks-screen").waitFor();
  await sleep(1500);

  assert.deepEqual(missing, [], "files that were not found");
  assert.deepEqual(errors, [], "errors, including anything the security rules blocked");

  // The security rules: a request to another site must be stopped by the page itself.
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  assert.match(policy, /default-src 'self'/);
  const blocked = await page.evaluate(
    () =>
      new Promise((resolve) => {
        document.addEventListener("securitypolicyviolation", (e) => resolve(e.effectiveDirective), { once: true });
        fetch("https://example.invalid/").catch(() => setTimeout(() => resolve("not blocked"), 500));
      }),
  );
  assert.equal(blocked, "connect-src");

  // Installable below /dotty/, and opens without internet.
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]').href;
    const m = await (await fetch(link)).json();
    return { start: new URL(m.start_url, link).href, scope: new URL(m.scope, link).href, icon: new URL(m.icons[0].src, link).href };
  });
  assert.deepEqual(manifest, { start: url, scope: url, icon: `${url}icon-192.png` });
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  assert.equal(scope, url);
  await page.goto(url, { waitUntil: "networkidle" });
  await new Promise((r) => (server.close(r), server.closeAllConnections()));
  await page.reload();
  await button("Colour in").click({ force: true });
  await page.waitForFunction(() => document.querySelector(".sketch-tile img")?.naturalWidth > 0);

  console.log("pages: works below /dotty/, nothing missing, security rules active, opens offline");
} finally {
  await browser.close();
  server.close();
}
