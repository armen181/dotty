# Photos from the device, and a quieter full screen: design

Date: 19 December 2026. Branch: `playful-world`. The product owner asked for it on 19 December and said to go ahead and build it, without a separate approval round.

## 1. Photos from the device

**Intent.** A child or parent picks an existing picture from the phone, tablet or computer, such as a photo, a colouring page or a drawing. They fit it to the sticker, decorate it with the brush, stamps and words, and print it.

**What exists.** The camera screen can already take a picked file through the same path as a camera photo: crop, then the three looks, then drawing. But the button only appears when the camera fails, and only if a parents switch is on (off by default). The centre crop can also cut off the part of a picture that matters.

**Decisions** (the builder's calls, since the product owner handed over the how):
- **Entry:** a Photos button (🖼) on the camera screen, between back and the shutter, the way phone camera apps put the gallery. It also appears on the no-camera screen. One Photos button replaces the old separate "choose from photos" button there.
- **Parents switch:** "choose from photos" stays, but is **on** by default. Saved settings from before (version 1) switch it on once, because their `false` was only the old default. The settings version goes to 2.
- **Camera switched off by parents, photos on:** the Camera card stays on the home screen and opens a screen with only Photos and back. No camera is asked for, and the "take photo" button is hidden.
- **Fitting** (only for picked files; camera photos are already framed):
  - On the Looks screen, the big preview can be dragged to move the picture.
  - − and + buttons zoom, from "whole picture" (white around it) up to 4 times the filled view.
  - It starts filled and centred, like the camera.
  - The preview shows the real print dots of the chosen look while moving. The three small looks update when the finger lifts.
- **Picture size:** the picked file is scaled down to at most 2048 px on its longest side. The fitted result is made at page dots, exactly like a camera capture, so saving, looks and printing work unchanged.
- **Looks:** the same three looks. A colouring page keeps its outline as one line in "colour in" (checked), so no new look is needed.
- **A file that cannot be read** (for example HEIC on some Android phones): Dotty says `oops`, the app stays on the camera screen, and nothing else happens.

**Non-goals:**
- Drag-and-drop or paste on computers.
- Several pictures on one page, or a picture placed as a movable sticker.
- Turning a picture.
- Pinch to zoom (SPEC 2.4).

## 2. The full-screen notice

**Fact.** When a web page enters full screen, the browser shows how to leave it, for example "Swipe down to exit full screen". This is a browser safety rule, and a page cannot hide it. The app installed on the home screen (manifest `display: fullscreen`) opens in full screen by itself, without that notice, unless the page asks for full screen again. Today the app asks on every tap on the home screen while it is not in full screen. It also asks in the installed app, where it is already full screen. And after the Bluetooth list or the photo picker ends full screen, it asks again, and the notice appears each time.

**Decisions:**
- The app does not ask when it already runs as the installed full-screen app (`(display-mode: fullscreen)`).
- In the browser it asks **once per visit**, on the first tap at home. If the child, a printer list or the photo picker leaves full screen, it stays that way until the app is opened again.
- A new parents switch, **"Full screen"** (on by default, shown on Android only), turns it off completely.
- The recommendation to parents is to install the app (parents area), which gives full screen with no notice.
- *Added after trying it on the product owner's phone:* the installed app opened with the phone's bars still showing, and became full screen only after being in the background. Now the first tap asks for full screen when the window does not fill the screen (`fillsScreen`), even in the installed app; the notice may show that one time. The product owner chose this over never seeing the notice. Then on the phone, the first Back only left the browser's full screen, and the app's own full screen came back a second later. So in the installed app the browser's full screen is now switched off again 300 ms after it went on: the app's own full screen takes over and Back works as Back.

## 3. Checks

- **Unit:** the fitting maths. Filled and centred at the start; "whole picture" leaves white edges; moving stops at the picture's edges; zoom limits.
- **Browser:**
  - Photos button present, on by default.
  - Old settings get migrated.
  - Switch off hides the button.
  - Camera off with photos on.
  - Pick a wide picture; drag changes the dots; zoom out shows white edges.
  - Continue shows the photo on the page; the preview prints it.
  - A broken file says oops and stays.
  - Full screen: asked once per visit; not asked in the installed app; not asked when switched off.
- Then `SPEC.md` (6.4, 6.5, 9, 15, 17) and `PROGRESS.md` get updated.
