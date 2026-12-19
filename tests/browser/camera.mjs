import assert from "node:assert/strict";
import { join } from "node:path";
import {
  boxOf,
  gotoApp,
  launchBrowser,
  near,
  paintPixelCount,
  screenshotDir,
  startPreview,
} from "./helpers.mjs";

const preview = await startPreview();
const browser = await launchBrowser([
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
]);

async function openCamera(width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    permissions: ["camera"],
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await gotoApp(page, preview.url);
  await page.getByRole("button", { name: "Camera" }).click();
  await page.locator(".camera-frame video").waitFor();
  await page.waitForFunction(() => {
    const v = document.querySelector(".camera-frame video");
    return v && v.videoWidth > 0 && v.readyState >= 2;
  }, undefined, { timeout: 8000 });
  return { context, page };
}

async function takePhoto(page) {
  await page.locator(".shutter").click();
  await page.locator(".looks-screen").waitFor({ timeout: 8000 });
  await page.waitForTimeout(200);
}

try {
  // Fake camera + looks layout + photo look into Draw.
  {
    const { context, page } = await openCamera(412, 915);
    const frame = await boxOf(page.locator(".camera-frame"));
    assert.ok(Math.abs(frame.width / frame.height - 720 / 1152) < 0.02, "camera frame page ratio");
    const shutter = await boxOf(page.locator(".shutter"));
    assert.ok(Math.abs(shutter.width - 96) <= 2 && Math.abs(shutter.height - 96) <= 2, "96px shutter");
    assert.ok(Math.abs(shutter.x + shutter.width / 2 - 206) <= 3, "shutter bottom centre");
    const back = await boxOf(page.locator(".cam-back"));
    const flip = await boxOf(page.locator(".cam-flip"));
    assert.ok(back.x < 40, "back bottom left");
    assert.ok(flip.x + flip.width > 372, "flip bottom right");
    assert.ok(shutter.y + shutter.height > back.y + back.height, "shutter sits in bottom row");
    assert.ok((await page.locator(".camera-frame video").getAttribute("class")).includes("mirror"), "front camera mirrored");
    await page.screenshot({ path: join(screenshotDir(), "phase6-camera-412x915.png") });

    await page.locator(".shutter").click();
    await page.locator(".countdown").waitFor({ timeout: 2000 });
    const first = await page.locator(".countdown").textContent();
    assert.equal(first, "3", "countdown starts at 3");
    await page.waitForTimeout(900);
    const second = await page.locator(".countdown").textContent();
    assert.equal(second, "2", "countdown shows 2");
    await page.locator(".looks-screen").waitFor({ timeout: 8000 });
    await page.waitForTimeout(200);

    near(await boxOf(page.locator(".looks-screen .label")), { x: 69, y: 109, width: 275, height: 458 }, 5, "looks preview label");
    const looks = page.locator(".look");
    assert.equal(await looks.count(), 3, "three looks");
    assert.ok((await looks.nth(0).getAttribute("class")).includes("on"), "photo selected by default");
    const lookBoxes = await Promise.all([0, 1, 2].map((i) => boxOf(looks.nth(i))));
    assert.ok(lookBoxes[1].x > lookBoxes[0].x + 100, "three looks in a row");
    for (const i of [0, 1, 2]) {
      assert.equal(await looks.nth(i).locator("canvas").count(), 1, `look ${i} has picture`);
    }
    assert.equal((await looks.nth(0).textContent()).trim(), "", "no words on look tiles");
    await page.screenshot({ path: join(screenshotDir(), "phase6-looks-412x915.png") });

    // Choose comic, verify border moves, then continue to Draw with photo look.
    await page.getByRole("button", { name: "Comic" }).click();
    assert.ok((await page.getByRole("button", { name: "Comic" }).getAttribute("class")).includes("on"));
    await page.getByRole("button", { name: "Photo", exact: true }).click();
    await page.locator(".looks-go").click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.waitForTimeout(150);
    assert.ok((await page.getByRole("button", { name: "Brush", exact: true }).getAttribute("class")).includes("on"), "brush active after photo");
    const photoPixels = await page.evaluate(() => {
      const c = document.querySelector('canvas[data-layer="photo"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let black = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 128) black++;
      return black;
    });
    assert.ok(photoPixels > 1000, "photo dots on photo layer");
    // Photo pages limit fill to half the page: filling the whole blank background is blocked.
    await page.getByRole("button", { name: "Paint bucket", exact: true }).click();
    const sheet = await boxOf(page.locator(".screen.draw .sheet"));
    await page.mouse.click(sheet.x + sheet.width * 0.5, sheet.y + sheet.height * 0.5);
    await page.waitForTimeout(500);
    assert.equal(await paintPixelCount(page), 0, "whole-page fill blocked on photo page");
    console.log("fake camera, countdown, looks layout and photo look ok");
    await context.close();
  }

  // Colour-in look goes to lines layer and opens Draw with brush active.
  {
    const { context, page } = await openCamera(390, 664);
    await takePhoto(page);
    await page.getByRole("button", { name: "Colour me in" }).click();
    await page.locator(".looks-go").click();
    await page.locator(".screen.draw .sheet canvas").first().waitFor();
    await page.waitForTimeout(150);
    assert.ok((await page.getByRole("button", { name: "Brush", exact: true }).getAttribute("class")).includes("on"), "brush active");
    const linePixels = await page.evaluate(() => {
      const c = document.querySelector('canvas[data-layer="lines"]');
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    assert.ok(linePixels > 200, "colouring outlines on lines layer");
    console.log("colour-in look onto lines layer ok");
    await context.close();
  }

  // Refused camera fallback: file input capture + dark photo warning.
  {
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        value: { getUserMedia: () => Promise.reject(new DOMException("denied", "NotAllowedError")) },
        configurable: true,
      });
    });
    const page = await context.newPage();
    await gotoApp(page, preview.url);
    await page.getByRole("button", { name: "Camera" }).click();
    await page.locator(".camera-error").waitFor();
    assert.equal(await page.locator(".camera-error .dotty-asleep").count(), 1, "Dotty closes eyes");
    assert.ok((await page.locator(".camera-error .sr-only").textContent()).length > 0, "cameraClosed phrase");
    // The device's own camera, and Photos (on by default since 19 December 2026).
    assert.equal(await page.locator('input[type="file"]').count(), 2);
    const input = page.locator('input[type="file"][capture]');
    assert.equal(await input.count(), 1);
    assert.equal(await input.getAttribute("accept"), "image/*");
    assert.equal(await input.getAttribute("capture"), "user");
    // A bright test image opens Looks without the dark warning.
    const brightSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#e8e8e8"/><circle cx="200" cy="220" r="110" fill="#555"/></svg>`;
    await input.setInputFiles({ name: "photo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(brightSvg) });
    await page.locator(".looks-screen").waitFor({ timeout: 8000 });
    assert.equal(await page.locator(".dark-warning").count(), 0, "no dark warning for bright photo");
    // Back takes another photo.
    await page.locator(".looks-screen .top .btn").click();
    await page.locator(".camera-error").waitFor();
    // Dark image shows sun icon and tooDark phrase, not blocking.
    const darkSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#0a0a0a"/></svg>`;
    await page.locator('input[type="file"][capture]').setInputFiles({ name: "dark.svg", mimeType: "image/svg+xml", buffer: Buffer.from(darkSvg) });
    await page.locator(".looks-screen").waitFor({ timeout: 8000 });
    await page.locator(".dark-warning").waitFor();
    assert.equal(await page.locator(".dark-warning .sun-icon").count(), 1, "sun icon shown");
    assert.ok((await page.locator(".dark-warning").textContent()).length > 0, "tooDark phrase shown");
    assert.equal(await page.locator(".looks-go").isDisabled(), false, "dark photo does not block");
    console.log("refused camera fallback, file capture and dark warning ok");
    await context.close();
  }

  // Sideways camera controls column on the right.
  {
    const { context, page } = await openCamera(844, 340);
    const shutter = await boxOf(page.locator(".shutter"));
    const back = await boxOf(page.locator(".cam-back"));
    const flip = await boxOf(page.locator(".cam-flip"));
    assert.ok(shutter.x > 700, "controls right column");
    const center = shutter.x + shutter.width / 2;
    assert.ok(Math.abs(back.x + back.width / 2 - center) < 2 && Math.abs(flip.x + flip.width / 2 - center) < 2, "controls column centred");
    assert.ok(back.y < shutter.y && shutter.y < flip.y, "column order back, shutter, flip");
    await page.screenshot({ path: join(screenshotDir(), "phase6-camera-844x340.png") });
    await takePhoto(page);
    await page.screenshot({ path: join(screenshotDir(), "phase6-looks-844x340.png") });
    await context.close();
  }

  // Looks screenshots at all required sizes + remaining camera sizes.
  for (const [width, height] of [
    [390, 664],
    [412, 915],
    [844, 340],
    [1180, 746],
  ]) {
    const { context, page } = await openCamera(width, height);
    if (width === 390) await page.screenshot({ path: join(screenshotDir(), "phase6-camera-390x664.png") });
    if (width === 1180) await page.screenshot({ path: join(screenshotDir(), "phase6-camera-1180x746.png") });
    await takePhoto(page);
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(screenshotDir(), `phase6-looks-${width}x${height}.png`) });
    await context.close();
  }
  console.log("phase 6 screenshots saved to", screenshotDir());
} finally {
  await browser.close();
  await preview.stop();
}
