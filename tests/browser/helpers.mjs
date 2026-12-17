import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

export const screenshotDir = () => {
  const dir = process.env.OPENCODE_SCREENSHOT_DIR || "/tmp/opencode/phase-screenshots";
  mkdirSync(dir, { recursive: true });
  return dir;
};

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

export async function startPreview() {
  const port = await freePort();
  const bin = "./node_modules/.bin/vite";
  const proc = spawn(bin, ["preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    stdio: "ignore",
  });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    url,
    stop: () =>
      new Promise((resolve) => {
        proc.once("exit", resolve);
        proc.kill();
        setTimeout(resolve, 500);
      }),
  };
}

export async function launchBrowser(extraArgs = []) {
  const executablePath = ["/usr/bin/chromium", "/usr/bin/google-chrome-stable"].find((p) => existsSync(p));
  return chromium.launch({
    executablePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage", ...extraArgs],
  });
}

export async function openDraw(browser, width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto((await previewUrl) || "about:blank");
  return { context, page };
}

export let previewUrl = "";

export async function gotoApp(page, url) {
  previewUrl = url;
  await page.goto(url, { waitUntil: "networkidle" });
}

export async function enterDraw(page) {
  await page.getByRole("button", { name: "Draw" }).click();
  await page.locator(".screen.draw .sheet canvas").first().waitFor();
  await page.waitForTimeout(80);
}

export async function touchStroke(cdp, points, id = 1) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: points[0][0], y: points[0][1], id }],
  });
  for (const [x, y] of points.slice(1)) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y, id }],
    });
    await new Promise((r) => setTimeout(r, 12));
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

export async function paintPixelCount(page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas[data-layer="paint"]');
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });
}

/**
 * Where an element rests, whatever its animation is doing at this moment. Takes the effects off for one measurement and
 * puts every animation back to the same moment, so nothing restarts.
 */
export async function boxOf(locator) {
  return locator.evaluate((el) => {
    const running = document.getAnimations().map((a) => ({ a, effect: a.effect, time: a.currentTime, paused: a.playState === "paused" }));
    for (const r of running) r.a.effect = null;
    const { x, y, width, height } = el.getBoundingClientRect();
    for (const r of running) {
      r.a.effect = r.effect;
      r.a.currentTime = r.time;
      if (!r.paused && r.a.playState === "paused") r.a.play();
    }
    return { x, y, width, height };
  });
}

export function near(actual, expected, tol, label) {
  for (const k of ["x", "y", "width", "height"]) {
    if (expected[k] === undefined) continue;
    if (Math.abs(actual[k] - expected[k]) > tol) {
      throw new Error(`${label}.${k}: expected ${expected[k]} ±${tol}, got ${actual[k]}`);
    }
  }
}
