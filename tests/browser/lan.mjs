// The Wi-Fi server (npm run lan): a phone opens the network address, accepts the certificate warning once,
// and then the camera and Bluetooth must be allowed. Both need a secure address.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { launchBrowser } from "./helpers.mjs";

const server = spawn(process.execPath, ["scripts/lan.mjs"], {
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, PORT: "5444" }, // so the check also works while "npm run lan" is running
});
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    let text = "";
    server.stdout.on("data", (d) => {
      text += d;
      const found = text.match(/https:\/\/[\d.]+:\d+\//);
      if (found) resolve(found[0]);
    });
    server.once("exit", (code) => reject(new Error(`the Wi-Fi server stopped with code ${code}`)));
    setTimeout(() => reject(new Error("the Wi-Fi server printed no address")), 15000).unref();
  });
  assert.ok(!/127\.0\.0\.1|localhost/.test(url), `phones cannot reach ${url}`);

  browser = await launchBrowser([
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--enable-features=WebBluetooth",
  ]);
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  // The warning page: "Advanced", then "Proceed", as a parent does it.
  await page.goto(url).catch((e) => assert.match(String(e), /ERR_CERT_AUTHORITY_INVALID/));
  await page.locator("#details-button").click();
  await page.locator("#proceed-link").click();
  await page.getByRole("button", { name: "Draw" }).waitFor({ timeout: 10000 });

  const allowed = await page.evaluate(() => ({ secure: isSecureContext, bluetooth: "bluetooth" in navigator }));
  assert.deepEqual(allowed, { secure: true, bluetooth: true });

  await page.getByRole("button", { name: "Camera" }).click();
  await page.waitForFunction(() => document.querySelector(".camera-frame video")?.videoWidth > 0, undefined, {
    timeout: 8000,
  });
  assert.deepEqual(errors, []);
  console.log("lan: app, camera and Bluetooth allowed at", url);
} finally {
  await browser?.close();
  server.kill();
}
