import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { INKS } from "../core/inks.ts";
import type { Bitmap1 } from "../core/printPipeline.ts";
import { APP_VERSION } from "../app/constants.ts";
import { isAndroid, isApple } from "../app/device.ts";
import { useInstallAvailable, promptInstall } from "../app/install.ts";
import { geometryFor, LABELS, normaliseLabel, rememberLabelForRoll, type Label } from "../app/label.ts";
import { go, useCloser, useScreenBack } from "../app/nav.ts";
import { pt } from "../app/parentTexts.ts";
import { colourCanvas } from "../app/picture.ts";
import { printer, usePrinterState } from "../app/printer.ts";
import { useApp } from "../app/store.ts";
import { deletePicture, listPictures, loadPicture } from "../storage/pictures.ts";
import {
  LANGUAGE_NAMES,
  LANGS,
  PRINT_METHODS,
  type PrintMethodChoice,
} from "../storage/settings.ts";
import { Btn } from "../ui/Btn.tsx";
import { ConnectSheet } from "../ui/ConnectSheet.tsx";
import { BackIcon } from "../ui/BackIcon.tsx";

function LabelShape({ label, onPick }: { label: Label; onPick: (l: Label) => void }) {
  const max = 52;
  const ratio = label.widthMm / label.heightMm;
  const width = ratio >= 1 ? max : max * ratio;
  const height = ratio >= 1 ? max / ratio : max;
  const text = label.round ? `⌀ ${label.widthMm}` : `${label.widthMm} × ${label.heightMm}`;
  return (
    <button type="button" className="label-choice parent-label-choice" onClick={() => onPick(label)}>
      <span className={`label-shape${label.round ? " round" : ""}`} style={{ width, height } as CSSProperties} />
      <span className="label-size">{text}</span>
    </button>
  );
}

function makeTestBitmap(label: Label, dpmm: number, headDots: number): Bitmap1 {
  const geom = geometryFor(label, "sideways", dpmm, headDots);
  const w = geom.dotsAcross;
  const h = geom.dotsAlong;
  const bits = new Uint8Array(w * h);
  const set = (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < w && y < h) bits[y * w + x] = 1;
  };
  const rect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let x = x0; x <= x1; x++) {
      set(x, y0);
      set(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      set(x0, y);
      set(x1, y);
    }
  };
  const margin = Math.max(4, Math.round(1 * dpmm));
  rect(margin, margin, w - 1 - margin, h - 1 - margin);
  // Ruler in millimetres along the top inside the border.
  const rulerY = margin + Math.round(dpmm * 0.8);
  for (let mm = 1; mm * dpmm < w - 2 * margin; mm++) {
    const x = margin + Math.round(mm * dpmm);
    const len = mm % 5 === 0 ? Math.round(dpmm * 1.4) : Math.round(dpmm * 0.8);
    for (let y = rulerY; y <= rulerY + len; y++) set(x, y);
  }
  // All 12 crayon patterns in a 6 x 2 grid.
  const cols = 6;
  const rows = 2;
  const top = rulerY + Math.round(dpmm * 2.2);
  const areaH = Math.round((h - top - margin) * 0.55);
  const blockW = Math.floor((w - 2 * margin - Math.round(dpmm)) / cols);
  const blockH = Math.floor((areaH - Math.round(dpmm)) / rows);
  const block = Math.min(blockW, blockH);
  const startX = Math.round((w - (cols * block + (cols - 1) * Math.round(dpmm * 0.5))) / 2);
  for (let i = 0; i < INKS.length; i++) {
    const cx = i % cols;
    const cy = Math.floor(i / cols);
    const ox = startX + cx * (block + Math.round(dpmm * 0.5));
    const oy = top + cy * (block + Math.round(dpmm * 0.5));
    const ink = INKS[i];
    for (let y = 0; y < block; y++) {
      const row = ink.tile[y % ink.tile.length];
      for (let x = 0; x < block; x++) {
        if (row[x % row.length] === "#") set(ox + x, oy + y);
      }
    }
  }
  // Smiley in the lower part.
  const cy = top + areaH + Math.round((h - top - areaH - margin) / 2);
  const r = Math.max(8, Math.min(Math.round((h - top - areaH - margin) / 2) - 2, Math.round(w * 0.12)));
  const cx = Math.round(w / 2);
  const thickness = Math.max(2, Math.round(dpmm * 0.35));
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r && d >= r - thickness) set(x, y);
    }
  }
  const eyeR = Math.max(2, Math.round(dpmm * 0.35));
  for (const ex of [cx - Math.round(r * 0.35), cx + Math.round(r * 0.35)]) {
    for (let y = cy - Math.round(r * 0.25) - eyeR; y <= cy - Math.round(r * 0.25) + eyeR; y++) {
      for (let x = ex - eyeR; x <= ex + eyeR; x++) set(x, y);
    }
  }
  for (let a = 20; a <= 160; a += 2) {
    const rad = (a * Math.PI) / 180;
    for (let t = 0; t < thickness; t++) {
      set(
        Math.round(cx + Math.cos(rad) * (r * 0.55 + t)),
        Math.round(cy + Math.sin(rad) * (r * 0.55 + t)),
      );
    }
  }
  return { width: w, height: h, bits };
}

export function Parents() {
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  const label = useApp((s) => s.label);
  const setLabel = useApp((s) => s.setLabel);
  const density = useApp((s) => s.density);
  const setDensity = useApp((s) => s.setDensity);
  const alignmentX = useApp((s) => s.alignmentX);
  const alignmentY = useApp((s) => s.alignmentY);
  const setAlignment = useApp((s) => s.setAlignment);
  const copiesLimit = useApp((s) => s.copiesLimit);
  const setCopiesLimit = useApp((s) => s.setCopiesLimit);
  const dailyLimit = useApp((s) => s.dailyLimit);
  const setDailyLimit = useApp((s) => s.setDailyLimit);
  const cameraOn = useApp((s) => s.cameraOn);
  const setCameraOn = useApp((s) => s.setCameraOn);
  const chooseFromPhotos = useApp((s) => s.chooseFromPhotos);
  const setChooseFromPhotos = useApp((s) => s.setChooseFromPhotos);
  const fullScreen = useApp((s) => s.fullScreen);
  const setFullScreen = useApp((s) => s.setFullScreen);
  const soundEffects = useApp((s) => s.soundEffects);
  const setSoundEffects = useApp((s) => s.setSoundEffects);
  const voice = useApp((s) => s.voice);
  const setVoice = useApp((s) => s.setVoice);
  const printMethod = useApp((s) => s.printMethod);
  const setPrintMethod = useApp((s) => s.setPrintMethod);
  const storageError = useApp((s) => s.storageError);
  const printerState = usePrinterState();

  const [connectOpen, setConnectOpen] = useState(false);
  useScreenBack(() => go("home"));
  useCloser(connectOpen, () => setConnectOpen(false));
  const [customW, setCustomW] = useState(String(label.widthMm));
  const [customH, setCustomH] = useState(String(label.heightMm));
  const [customError, setCustomError] = useState(false);
  const [testStatus, setTestStatus] = useState<"idle" | "printing" | "done" | "failed">("idle");
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyPictures, setBusyPictures] = useState(false);
  const installAvailable = useInstallAvailable();
  const apple = isApple();
  const [iosNotice, setIosNotice] = useState(() => {
    try {
      return isApple() && localStorage.getItem("dotty.iosNoticeSeen") !== "1";
    } catch {
      return false;
    }
  });
  const dismissIosNotice = () => {
    try {
      localStorage.setItem("dotty.iosNoticeSeen", "1");
    } catch {
      // ignore
    }
    setIosNotice(false);
  };

  const refreshCount = useCallback(async () => {
    const list = await listPictures();
    setSavedCount(list.length);
  }, []);

  useEffect(() => {
    void refreshCount();
  }, [refreshCount]);

  const hint = useMemo(
    () => `${pt("customRange", lang)} — ${label.widthMm} × ${label.heightMm}${label.round ? " ⌀" : ""}`,
    [lang, label],
  );

  const pickLabel = (picked: Label) => {
    setLabel(picked);
    rememberLabelForRoll(printerState.rollBarcode, picked);
    setCustomW(String(picked.widthMm));
    setCustomH(String(picked.heightMm));
    setCustomError(false);
  };

  const saveCustom = () => {
    const w = Number(customW);
    const h = Number(customH);
    const next = normaliseLabel({ widthMm: w, heightMm: h, round: false });
    if (!next) {
      setCustomError(true);
      return;
    }
    pickLabel(next);
  };

  const testPrint = async () => {
    if (testStatus === "printing") return;
    setTestStatus("printing");
    try {
      const testBmp = makeTestBitmap(label, printerState.dpmm, printerState.headDots);
      const dx = Math.round(alignmentX * printerState.dpmm);
      const dy = Math.round(alignmentY * printerState.dpmm);
      const bmp =
        dx || dy
          ? { width: testBmp.width, height: testBmp.height, bits: new Uint8Array(testBmp.bits.length) }
          : testBmp;
      if (dx || dy) {
        for (let y = 0; y < testBmp.height; y++) {
          for (let x = 0; x < testBmp.width; x++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < bmp.width && ny < bmp.height) {
              bmp.bits[ny * bmp.width + nx] = testBmp.bits[y * testBmp.width + x];
            }
          }
        }
      }
      await printer.print(bmp, {
        copies: 1,
        density,
        method: printMethod === "auto" ? undefined : (printMethod as "B1" | "B21_V1" | "D110M_V4"),
      });
      setTestStatus("done");
    } catch {
      setTestStatus("failed");
    }
  };

  const saveAll = async () => {
    if (busyPictures) return;
    setBusyPictures(true);
    try {
      const list = await listPictures();
      for (const record of list) {
        const picture = await loadPicture(record);
        const c = colourCanvas(picture);
        const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `dotty-${record.createdAt}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        await new Promise((r) => setTimeout(r, 400));
        URL.revokeObjectURL(url);
      }
    } finally {
      setBusyPictures(false);
    }
  };

  const deleteAll = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusyPictures(true);
    try {
      const list = await listPictures();
      for (const record of list) await deletePicture(record.id);
      setConfirmDelete(false);
      await refreshCount();
    } finally {
      setBusyPictures(false);
    }
  };

  const printerText =
    printerState.status === "unsupported"
      ? pt("printerUnsupported", lang)
      : printerState.status === "ready" || printerState.status === "printing"
        ? pt("printerConnected", lang)
        : pt("printerOff", lang);

  return (
    <main className="screen parents" data-screen="parents">
      <div className="parents-top">
        <Btn label={pt("back", lang)} onClick={() => go("home")}>
          <BackIcon />
        </Btn>
        <h1>{pt("title", lang)}</h1>
      </div>

      <div className="parents-scroll">
        <section className="parent-card">
          <h2>{pt("printer", lang)}</h2>
          <p className="parent-status">{printerText}</p>
          {printerState.name && (
            <p>{pt("printerName", lang)}: {printerState.name}</p>
          )}
          {printerState.batteryPercents !== undefined && (
            <p>{pt("battery", lang)}: {printerState.batteryPercents}%</p>
          )}
          {printerState.labelsLeft !== undefined && (
            <p>{pt("labelsLeft", lang)}: {printerState.labelsLeft}</p>
          )}
          {printerState.rollBarcode && <p>{pt("label", lang)}: {printerState.rollBarcode}</p>}
          <div className="parent-row">
            {printerState.status === "ready" || printerState.status === "printing" ? (
              <button type="button" className="parent-btn" onClick={() => void printer.disconnect()}>
                {pt("disconnect", lang)}
              </button>
            ) : (
              <button
                type="button"
                className="parent-btn"
                disabled={printerState.status === "unsupported"}
                onClick={() => setConnectOpen(true)}
              >
                {pt("connect", lang)}
              </button>
            )}
            <button
              type="button"
              className="parent-btn go"
              disabled={testStatus === "printing" || !(printerState.status === "ready" || printerState.status === "asleep")}
              onClick={() => void testPrint()}
            >
              {pt("testPrint", lang)}
            </button>
          </div>
          {testStatus === "done" && <p className="parent-ok">{pt("testPrintDone", lang)}</p>}
          {testStatus === "failed" && <p className="parent-error">{pt("testPrintFailed", lang)}</p>}
        </section>

        <section className="parent-card">
          <h2>{pt("label", lang)}</h2>
          <p>{pt("labelHint", lang)}</p>
          <div className="parent-label-choices">
            {LABELS.map((l) => (
              <LabelShape key={l.id} label={l} onPick={pickLabel} />
            ))}
          </div>
          <div className="parent-row parent-custom">
            <label>
              <span>{pt("customWidth", lang)}</span>
              <input
                type="number"
                min={20}
                max={50}
                value={customW}
                onChange={(e) => setCustomW(e.target.value)}
              />
            </label>
            <label>
              <span>{pt("customHeight", lang)}</span>
              <input
                type="number"
                min={10}
                max={120}
                value={customH}
                onChange={(e) => setCustomH(e.target.value)}
              />
            </label>
            <button type="button" className="parent-btn" onClick={saveCustom}>
              {pt("save", lang)}
            </button>
          </div>
          {customError && <p className="parent-error">{pt("customRange", lang)}</p>}
          <p className="parent-hint">{hint}</p>
        </section>

        <section className="parent-card">
          <h2>{pt("print", lang)}</h2>
          <label className="parent-range">
            <span>{pt("darkness", lang)}: {density}</span>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={density}
              onChange={(e) => setDensity(Number(e.target.value))}
            />
          </label>
          <label className="parent-range">
            <span>{pt("leftRight", lang)}: {alignmentX > 0 ? "+" : ""}{alignmentX}</span>
            <input
              type="range"
              min={-3}
              max={3}
              step={0.25}
              value={alignmentX}
              onChange={(e) => setAlignment(Number(e.target.value), alignmentY)}
            />
          </label>
          <label className="parent-range">
            <span>{pt("upDown", lang)}: {alignmentY > 0 ? "+" : ""}{alignmentY}</span>
            <input
              type="range"
              min={-3}
              max={3}
              step={0.25}
              value={alignmentY}
              onChange={(e) => setAlignment(alignmentX, Number(e.target.value))}
            />
          </label>
        </section>

        <section className="parent-card">
          <h2>{pt("limits", lang)}</h2>
          <div className="parent-field">
            <span>{pt("copiesPerPicture", lang)}</span>
            <div className="parent-seg">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={copiesLimit === n ? "on" : ""}
                  aria-pressed={copiesLimit === n}
                  onClick={() => setCopiesLimit(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="parent-field">
            <span>{pt("stickersPerDay", lang)}</span>
            <div className="parent-seg">
              {[
                { v: 0, label: pt("off", lang) },
                { v: 5, label: "5" },
                { v: 10, label: "10" },
                { v: 20, label: "20" },
              ].map(({ v, label: text }) => (
                <button
                  key={v}
                  type="button"
                  className={dailyLimit === v ? "on" : ""}
                  aria-pressed={dailyLimit === v}
                  onClick={() => setDailyLimit(v)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="parent-card">
          <h2>{pt("camera", lang)}</h2>
          <label className="parent-check">
            <input type="checkbox" checked={cameraOn} onChange={(e) => setCameraOn(e.target.checked)} />
            <span>{pt("cameraAllowed", lang)}</span>
          </label>
          <label className="parent-check">
            <input
              type="checkbox"
              checked={chooseFromPhotos}
              onChange={(e) => setChooseFromPhotos(e.target.checked)}
            />
            <span>{pt("chooseFromPhotos", lang)}</span>
          </label>
        </section>

        <section className="parent-card">
          <h2>{pt("sound", lang)}</h2>
          <label className="parent-check">
            <input type="checkbox" checked={soundEffects} onChange={(e) => setSoundEffects(e.target.checked)} />
            <span>{pt("effects", lang)}</span>
          </label>
          <label className="parent-check">
            <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} />
            <span>{pt("voice", lang)}</span>
          </label>
          <label className="parent-select">
            <span>{pt("language", lang)}</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_NAMES[l]}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="parent-card">
          <h2>{pt("pictures", lang)}</h2>
          {iosNotice && (
            <div className="parent-notice" role="status">
              <p>{pt("ios7Days", lang)}</p>
              <button type="button" className="parent-btn" onClick={dismissIosNotice}>
                {pt("ok", lang)}
              </button>
            </div>
          )}
          <p>{pt("savedCount", lang)}: {savedCount ?? "…"}</p>
          {storageError && <p className="parent-error">{pt("storageFull", lang)}</p>}
          <div className="parent-row">
            <button
              type="button"
              className="parent-btn"
              disabled={busyPictures || savedCount === 0}
              onClick={() => void saveAll()}
            >
              {pt("saveAll", lang)}
            </button>
            <button
              type="button"
              className={`parent-btn${confirmDelete ? " danger" : ""}`}
              disabled={busyPictures || savedCount === 0}
              onClick={() => void deleteAll()}
            >
              {confirmDelete ? pt("deleteAllSure", lang) : pt("deleteAll", lang)}
            </button>
          </div>
        </section>

        <section className="parent-card">
          <h2>{pt("trouble", lang)}</h2>
          <label className="parent-select">
            <span>{pt("printMethod", lang)}</span>
            <select
              value={printMethod}
              onChange={(e) => setPrintMethod(e.target.value as PrintMethodChoice)}
            >
              {PRINT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m === "auto" ? pt("methodAuto", lang) : m}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="parent-card">
          <h2>{pt("iphone", lang)}</h2>
          <ol className="parent-steps">
            <li>{pt("iphoneStep1", lang)}</li>
            <li>{pt("iphoneStep2", lang)}</li>
            <li>{pt("iphoneStep3", lang)}</li>
          </ol>
          <p>
            {pt("beacioPrivacy", lang)}{" "}
            <a href="https://beacio.com/privacy" target="_blank" rel="noreferrer">
              {pt("printerHelpLink", lang)}
            </a>
          </p>
        </section>

        {isAndroid() && (
          <section className="parent-card">
            <h2>{pt("fullScreen", lang)}</h2>
            <label className="parent-check">
              <input
                type="checkbox"
                checked={fullScreen}
                onChange={(e) => {
                  setFullScreen(e.target.checked);
                  if (!e.target.checked && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                }}
              />
              <span>{pt("fullScreenOn", lang)}</span>
            </label>
            <p className="parent-hint">{pt("fullScreenHint", lang)}</p>
          </section>
        )}

        {!apple && installAvailable && (
          <section className="parent-card">
            <h2>{pt("installApp", lang)}</h2>
            <p>{pt("installHint", lang)}</p>
            <div className="parent-row">
              <button
                type="button"
                className="parent-btn go"
                data-action="install"
                onClick={() => void promptInstall()}
              >
                {pt("installApp", lang)}
              </button>
            </div>
          </section>
        )}

        <section className="parent-card">
          <h2>{pt("about", lang)}</h2>
          <p>{pt("privacy", lang)}</p>
          <p>
            {pt("openMoji", lang)}{" "}
            <a href="https://openmoji.org" target="_blank" rel="noreferrer">OpenMoji</a> ·{" "}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
          </p>
          <p>{pt("notAffiliated", lang)}</p>
          <p>
            <a href="licenses.txt" target="_blank" rel="noreferrer">{pt("licenceFile", lang)}</a>
          </p>
          <p className="parent-hint">{pt("version", lang)} {APP_VERSION}</p>
        </section>
      </div>

      {connectOpen && <ConnectSheet onClose={() => setConnectOpen(false)} />}
    </main>
  );
}
