import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { PrintTaskName } from "@mmote/niimbluelib";
import { INKS } from "../core/inks.ts";
import { isAndroid } from "../app/device.ts";
import { playHooray, startWorking, stopWorking } from "../audio/sounds.ts";
import { speak } from "../audio/voice.ts";
import { spawnConfetti } from "../ui/particles.ts";
import { PHRASES, type PhraseKey } from "../core/phrases.ts";
import { bitmapToRgba, coverage } from "../core/printPipeline.ts";
import { PrintFailure, type PrintProblem } from "../core/printerService.ts";
import { go, useScreenBack } from "../app/nav.ts";
import { canvasHasPixels } from "../app/picture.ts";
import { composePicturePreview, printBitmap } from "../app/previewDom.ts";
import { printer, usePrinterState } from "../app/printer.ts";
import { pt } from "../app/parentTexts.ts";
import { useApp, type PrintRequest } from "../app/store.ts";
import { markPicturePrinted } from "../storage/pictures.ts";
import { PRINT_METHODS } from "../storage/settings.ts";
import { Btn } from "../ui/Btn.tsx";
import { Dotty } from "../ui/Dotty.tsx";

const PROBLEM_INFO: Record<PrintProblem, { icon: string; voice: PhraseKey; wait?: number; autoClose?: boolean }> = {
  coverOpen: { icon: "1F6AA", voice: "coverOpen", autoClose: true },
  noPaper: { icon: "1F9FB", voice: "noPaper" },
  lowBattery: { icon: "1F50B", voice: "lowBattery" },
  tooHot: { icon: "1F321", voice: "tooHot", wait: 20 },
  disconnected: { icon: "1F4A4", voice: "asleep" },
  busy: { icon: "1F504", voice: "oops" },
  unknown: { icon: "1F504", voice: "oops" },
};

/** Two paper cannons from the lower corners. */
function celebrate() {
  spawnConfetti(0, window.innerHeight * 0.8, 1);
  spawnConfetti(window.innerWidth, window.innerHeight * 0.8, -1);
}

const CROWD = ["1F430", "1F438", "1F981", "1F43B", "1F984"];

export function Printing() {
  const request = useApp((s) => s.printRequest);
  useEffect(() => {
    if (!request) go("home");
  }, [request]);
  if (!request) return null;
  return <PrintingJob key={`${request.picture.id}:${request.mode}:${request.copies}`} request={request} />;
}

function PrintingJob({ request }: { request: PrintRequest }) {
  const lang = useApp((s) => s.lang);
  const alignmentX = useApp((s) => s.alignmentX);
  const alignmentY = useApp((s) => s.alignmentY);
  const densitySetting = useApp((s) => s.density);
  const printMethod = useApp((s) => s.printMethod);
  const setPrintMethod = useApp((s) => s.setPrintMethod);
  const addPrinted = useApp((s) => s.addPrinted);
  const beginPrinting = useApp((s) => s.beginPrinting);
  const endPrinting = useApp((s) => s.endPrinting);
  const printerState = usePrinterState();

  const job = useMemo(() => {
    const preview = composePicturePreview(request.picture, request.label, request.dpmm, request.headDots);
    const dx = Math.round(alignmentX * request.dpmm);
    const dy = Math.round(alignmentY * request.dpmm);
    const printBmp = printBitmap(preview.bitmap, preview.geom.dotsAcross, dx, dy);
    return { preview, printBmp };
  }, [request, alignmentX, alignmentY]);

  const [stage, setStage] = useState<"working" | "done" | "problem" | "limit">(
    request.mode === "limit" ? "limit" : "working",
  );
  const [progress, setProgress] = useState(0);
  const [problem, setProblem] = useState<PrintProblem | null>(null);
  const [failureCount, setFailureCount] = useState(0);
  const [lastError, setLastError] = useState("");
  const [showTech, setShowTech] = useState(false);
  const [tooHotLeft, setTooHotLeft] = useState(0);
  const [showButtons, setShowButtons] = useState(false);
  // Back waits while the printer works; once the buttons show, it goes home like the home button.
  useScreenBack(() => {
    if (showButtons) go("home");
  });
  const [miniUrl, setMiniUrl] = useState("");
  const [stripUrl, setStripUrl] = useState("");
  const [readyUrl, setReadyUrl] = useState("");
  const started = useRef(false);
  const saidPrinting = useRef(false);
  /** Automatic retries after "lid open". Limited, in case a printer reports the lid wrongly. */
  const lidRetries = useRef(0);
  const mounted = useRef(true);
  const timers = useRef<number[]>([]);
  const intervals = useRef<number[]>([]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopWorking();
      timers.current.forEach((t) => clearTimeout(t));
      intervals.current.forEach((t) => clearInterval(t));
    };
  }, []);

  useEffect(() => {
    // Miniature of the colourful drawing for the sending phase.
    const { geom, fit } = job.preview;
    const colors = document.createElement("canvas");
    colors.width = geom.dotsW;
    colors.height = geom.dotsH;
    const ctx = colors.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, colors.width, colors.height);
    if (canvasHasPixels(request.picture.photo)) {
      ctx.drawImage(request.picture.photo, fit.x, fit.y, fit.width, fit.height);
    }
    ctx.drawImage(request.picture.paint, fit.x, fit.y, fit.width, fit.height);
    ctx.drawImage(request.picture.lines, fit.x, fit.y, fit.width, fit.height);
    ctx.drawImage(request.picture.text, fit.x, fit.y, fit.width, fit.height);
    setMiniUrl(colors.toDataURL());

    const asUrl = (bitmap: typeof job.printBmp) => {
      const c = document.createElement("canvas");
      c.width = bitmap.width;
      c.height = bitmap.height;
      const rgba = bitmapToRgba(bitmap);
      c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height), 0, 0);
      return c.toDataURL();
    };
    // Coming out of the slot: exactly the bitmap sent to the printer. In Dotty's hands: the way the child drew it.
    setStripUrl(asUrl(job.printBmp));
    setReadyUrl(asUrl(job.preview.bitmap));
  }, [job, request.picture]);

  const langRef = useRef(lang);
  langRef.current = lang;
  const runPrint = useCallback(async () => {
    if (!mounted.current) return;
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
    intervals.current.forEach((t) => clearInterval(t));
    intervals.current = [];
    setTooHotLeft(0);
    setShowButtons(false);
    setProblem(null);
    setProgress(0);
    setStage("working");
    saidPrinting.current = false;
    beginPrinting();
    speak("sending", langRef.current);
    startWorking();
    try {
      const dark = coverage(job.preview.bitmap) > 0.55;
      const density = Math.max(1, densitySetting - (dark ? 1 : 0));
      await printer.print(job.printBmp, {
        copies: request.copies,
        density,
        method: printMethod === "auto" ? undefined : (printMethod as PrintTaskName),
        onProgress: (p) => {
          if (mounted.current) setProgress(p);
        },
      });
      // Count and unlock first: the child may have left with the back button while the sticker came out.
      addPrinted(request.copies);
      endPrinting();
      request.picture.printed = (request.picture.printed ?? 0) + request.copies;
      void markPicturePrinted(request.picture.id, request.copies);
      if (!mounted.current) return;
      lidRetries.current = 0;
      stopWorking();
      setStage("done");
      speak("done", langRef.current);
      playHooray();
      celebrate();
      timers.current.push(window.setTimeout(celebrate, 900));
      if (isAndroid()) navigator.vibrate?.([20, 40, 20]);
      const t = window.setTimeout(() => {
        if (mounted.current) setShowButtons(true);
      }, 1200);
      timers.current.push(t);
    } catch (e) {
      endPrinting();
      if (!mounted.current) return;
      const prob: PrintProblem = e instanceof PrintFailure ? e.problem : "unknown";
      setProblem(prob);
      setLastError(e instanceof Error ? `${e.message}${e.cause ? `: ${String(e.cause)}` : ""}` : String(e));
      setFailureCount((c) => c + 1);
      stopWorking();
      setStage("problem");
      speak(PROBLEM_INFO[prob].voice, langRef.current);
      const wait = PROBLEM_INFO[prob].wait;
      if (wait) {
        setTooHotLeft(wait);
        const iv = window.setInterval(() => {
          setTooHotLeft((n) => {
            if (n <= 1) {
              clearInterval(iv);
              return 0;
            }
            return n - 1;
          });
        }, 1000);
        intervals.current.push(iv);
      }
    }
  }, [job, request.copies, printMethod, densitySetting, beginPrinting, endPrinting, addPrinted]);

  useEffect(() => {
    if (request.mode === "limit") {
      const t = window.setTimeout(() => setShowButtons(true), 1200);
      timers.current.push(t);
      return;
    }
    if (started.current) return;
    started.current = true;
    void runPrint();
  }, [request.mode, runPrint]);

  useEffect(() => {
    if (stage === "working" && progress >= 0.6 && !saidPrinting.current) {
      saidPrinting.current = true;
      speak("printing", lang);
    }
  }, [stage, progress, lang]);

  useEffect(() => {
    if (request.mode === "limit") speak("dailyLimit", lang);
  }, [request.mode, lang]);

  // coverOpen: continue on its own once the lid closes (heartbeat clears the problem).
  useEffect(() => {
    if (
      stage === "problem" &&
      problem === "coverOpen" &&
      printerState.status === "ready" &&
      printerState.problem !== "coverOpen" &&
      lidRetries.current < 3
    ) {
      lidRetries.current++;
      void runPrint();
    }
  }, [stage, problem, printerState.status, printerState.problem, runPrint]);

  const retry = () => {
    if (tooHotLeft > 0) return;
    lidRetries.current = 0;
    void runPrint();
  };

  const rollBadge =
    printerState.labelsLeft !== undefined && printerState.labelsLeft <= 5 ? (
      <div className="roll-left printing-roll" aria-label={`${pt("labelsLeft", lang)}: ${printerState.labelsLeft}`}>
        <img src="icons/1F9FB.svg" alt="" />
        <span>{printerState.labelsLeft}</span>
      </div>
    ) : null;

  if (stage === "limit") {
    return (
      <main className="screen printing" data-screen="printing">
        <div className="printing-center">
          <Dotty mood="asleep" className="printing-dotty" />
          <p className="sr-only">
            <img src="icons/1F4A4.svg" alt="" className="speech-icon" />
            {PHRASES.dailyLimit[lang]}
          </p>
        </div>
        {showButtons && (
          <div className="print-actions">
            <Btn
              icon="1F3E0"
              label={PHRASES.goHome[lang]}
              data-action="home"
              onClick={() => go("home")}
            />
          </div>
        )}
        {rollBadge}
      </main>
    );
  }

  if (stage === "problem" && problem) {
    const info = PROBLEM_INFO[problem];
    return (
      <main className="screen printing" data-screen="printing" data-stage="problem" data-problem={problem}>
        <div className="printing-problem">
          <div className="problem-bubble">
            <img src={`icons/${info.icon}.svg`} alt="" draggable={false} />
          </div>
          <Dotty mood="needsHelp" mouth="oh" arms="down" className="printing-dotty needs-help" />
          <p className="sr-only">{PHRASES[info.voice][lang]}</p>
          {tooHotLeft > 0 && (
            <div className="too-hot-wait" aria-label={`${PHRASES.tooHot[lang]} ${tooHotLeft}`}>
              <div className="wait-bar">
                <i style={{ width: `${(tooHotLeft / (info.wait ?? 20)) * 100}%` }} />
              </div>
              <span>{tooHotLeft}</span>
            </div>
          )}
          <div className="print-actions">
            <Btn
              icon="1F504"
              label={PHRASES.again[lang]}
              data-action="retry"
              disabled={tooHotLeft > 0}
              onClick={retry}
            />
            <Btn
              icon="1F3E0"
              label={PHRASES.goHome[lang]}
              data-action="home"
              onClick={() => go("home")}
            />
          </div>
          {failureCount >= 2 && (
            <button type="button" className="link-btn" onClick={() => setShowTech((v) => !v)}>
              {pt("forGrownUps", lang)}
            </button>
          )}
          {failureCount >= 2 && showTech && (
            <div className="tech-panel">
              <p className="tech-text">{lastError || problem}</p>
              <label className="tech-method">
                <span>{pt("printMethod", lang)}</span>
                <select
                  value={printMethod}
                  onChange={(e) => setPrintMethod(e.target.value as (typeof PRINT_METHODS)[number])}
                >
                  {PRINT_METHODS.map((name) => (
                    <option key={name} value={name}>
                      {name === "auto" ? pt("methodAuto", lang) : name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
        {rollBadge}
      </main>
    );
  }

  const sliding = Math.max(0, Math.min(1, (progress - 0.6) / 0.4));
  const showStrip = stage === "done" || progress >= 0.6;
  const { geom } = job.preview;
  const labelAspect = `${request.label.widthMm} / ${request.label.heightMm}`;

  return (
    <main
      className="screen printing"
      data-screen="printing"
      data-stage={stage}
      data-progress={progress.toFixed(3)}
    >
      <div className="printing-center">
        <div className={`printing-stage${geom.displayH > geom.displayW ? " tall" : ""}`}>
          <Dotty
            mood={stage === "done" ? "proud" : "working"}
            mouth={stage === "done" || !showStrip ? "open" : "smile"}
            className={`printing-dotty ${stage === "done" ? "dotty-proud" : "dotty-work"}`}
          />
          {showStrip && stage !== "done" && (
            <div
              className="print-strip"
              style={{
                aspectRatio: labelAspect,
                clipPath: `inset(0 0 ${(1 - sliding) * 100}% 0)`,
                transform: `translateX(calc(-50% + ${Math.sin(sliding * Math.PI * 25) * 2}px))`,
              }}
            >
              {stripUrl && <img src={stripUrl} alt="" draggable={false} />}
            </div>
          )}
          {stage === "done" && (
            <div
              className={`print-strip ready${request.label.round ? " round" : ""}`}
              style={{ aspectRatio: `${geom.displayW} / ${geom.displayH}`, "--pw": `${geom.pw}%`, "--ph": `${geom.ph}%` } as CSSProperties}
            >
              {readyUrl && <img src={readyUrl} alt="" draggable={false} />}
              <i className="hand left" />
              <i className="hand right" />
            </div>
          )}
        </div>
        {!showStrip && (
          <>
            <div className="mini-drawing">
              {miniUrl && <img src={miniUrl} alt="" draggable={false} />}
            </div>
            <div className="flying-dots" aria-hidden="true">
              {Array.from({ length: 14 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    background: INKS[i % INKS.length].hex,
                    animationDelay: `${i / 14}s`,
                    animationDuration: "1s",
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
      {stage === "done" && (
        <div className="crowd" aria-hidden="true">
          {CROWD.map((f, i) => (
            <img key={f} src={`world/${f}.svg`} alt="" style={{ "--i": i } as CSSProperties} />
          ))}
        </div>
      )}
      {stage === "done" && showButtons && (
        <div className="print-actions" data-visible="1">
          <Btn
            icon="1F504"
            label={PHRASES.again[lang]}
            data-action="again"
            onClick={() => go("preview")}
          />
          <Btn
            icon="1F3E0"
            label={PHRASES.goHome[lang]}
            data-action="home"
            onClick={() => go("home")}
          />
        </div>
      )}
      {rollBadge}
    </main>
  );
}
