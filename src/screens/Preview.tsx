import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { PHRASES } from "../core/phrases.ts";
import { playMagic } from "../audio/sounds.ts";
import { speak } from "../audio/voice.ts";
import { bitmapToRgba } from "../core/printPipeline.ts";
import { go, useCloser, useScreenBack } from "../app/nav.ts";
import { canvasHasPixels, type Picture } from "../app/picture.ts";
import { geometryFor, sameLabel, type Label } from "../app/label.ts";
import { composePicturePreview } from "../app/previewDom.ts";
import { usePrinterState } from "../app/printer.ts";
import { useApp } from "../app/store.ts";
import { Btn } from "../ui/Btn.tsx";
import { ConnectSheet } from "../ui/ConnectSheet.tsx";

export function Preview() {
  const picture = useApp((s) => s.picture);
  const label = useApp((s) => s.label);
  const copiesLimit = useApp((s) => s.copiesLimit);
  const dailyLimit = useApp((s) => s.dailyLimit);
  const printedToday = useApp((s) => s.printedToday);
  const printingNow = useApp((s) => s.printingNow);
  const printLockedUntil = useApp((s) => s.printLockedUntil);
  const setPrintRequest = useApp((s) => s.setPrintRequest);
  const beginPrinting = useApp((s) => s.beginPrinting);
  const lang = useApp((s) => s.lang);
  const printerState = usePrinterState();
  const [copies, setCopies] = useState(1);
  const [connectOpen, setConnectOpen] = useState(false);
  useScreenBack(() => go("draw"));
  useCloser(connectOpen, () => setConnectOpen(false));
  const pendingPrint = useRef<string | null>(null);
  const lastPreviewKey = useRef<string | null>(null);
  const [, setClock] = useState(0);

  const ready = printerState.status === "ready";
  const dpmm = ready ? printerState.dpmm : 8;
  const headDots = ready ? printerState.headDots : 384;

  useEffect(() => {
    if (!picture) go("home");
  }, [picture]);

  useEffect(() => {
    playMagic();
    speak("preview", lang);
    let seen = false;
    try {
      seen = localStorage.getItem("dotty.secretSeen") === "1";
      localStorage.setItem("dotty.secretSeen", "1");
    } catch {
      seen = true;
    }
    if (!seen) {
      const timer = window.setTimeout(() => speak("secret", lang), 2200);
      return () => clearTimeout(timer);
    }
  }, [lang]);

  useEffect(() => {
    const ms = printLockedUntil - Date.now();
    if (ms <= 0) return;
    const timer = window.setTimeout(() => setClock((c) => c + 1), ms + 20);
    return () => clearTimeout(timer);
  }, [printLockedUntil]);

  const geom = useMemo(() => {
    if (!picture) return null;
    const same = sameLabel(picture.label, label);
    const orientation = same
      ? picture.orientation
      : picture.height >= picture.width
        ? "upright"
        : "sideways";
    return geometryFor(label, orientation, dpmm, headDots);
  }, [picture, label, dpmm, headDots]);

  const onConnectClose = useCallback(() => {
    setConnectOpen(false);
    if (printerState.status !== "ready") pendingPrint.current = null;
  }, [printerState.status]);

  const maxCopies = Math.max(1, copiesLimit);
  const count = Math.min(copies, maxCopies);
  const locked = printingNow || printLockedUntil > Date.now();
  const paramsKey = `${label.id}:${label.widthMm}:${label.heightMm}:${label.round}:${dpmm}:${headDots}`;
  useEffect(() => {
    if (lastPreviewKey.current !== null && lastPreviewKey.current !== paramsKey) {
      playMagic();
      speak("preview", lang);
    }
    lastPreviewKey.current = paramsKey;
  }, [paramsKey, lang]);

  const startPrint = useCallback(() => {
    if (!picture) return;
    setPrintRequest({
      mode: "print",
      picture,
      label,
      copies: count,
      dpmm,
      headDots,
    });
    beginPrinting();
    go("printing");
  }, [picture, label, count, dpmm, headDots, setPrintRequest, beginPrinting]);

  useEffect(() => {
    if (!pendingPrint.current || connectOpen || printerState.status !== "ready") return;
    const pending = pendingPrint.current;
    pendingPrint.current = null;
    if (paramsKey === pending) startPrint();
  }, [connectOpen, printerState.status, paramsKey, startPrint]);

  if (!picture || !geom) return null;

  const onPrint = () => {
    if (locked) return;
    speak("print", lang);
    if (dailyLimit > 0 && printedToday() + count > dailyLimit) {
      setPrintRequest({ mode: "limit", picture, label, copies: count, dpmm, headDots });
      go("printing");
      return;
    }
    if (!ready) {
      pendingPrint.current = paramsKey;
      setConnectOpen(true);
      return;
    }
    startPrint();
  };

  const labelStyle = {
    "--ratio": String(geom.displayW / geom.displayH),
    "--pw": `${geom.pw}%`,
    "--ph": `${geom.ph}%`,
  } as CSSProperties;

  return (
    <>
      <main className="screen prev" data-screen="preview">
        <div className="top">
          <div className="l">
            <Btn icon="270F" label={PHRASES.goBack[lang]} onClick={() => go("draw")} />
          </div>
        </div>

        <div className="roll">
          <div
            className={`label${label.round ? " round" : ""}`}
            style={labelStyle}
            data-round={label.round ? "1" : "0"}
          >
            <PreviewLabel
              key={`${picture.id}:${label.id}:${label.widthMm}:${label.heightMm}:${label.round}:${dpmm}:${headDots}`}
              picture={picture}
              label={label}
              dpmm={dpmm}
              headDots={headDots}
            />
          </div>
        </div>

        <div className="copies">
          <Btn
            label={PHRASES.fewer[lang]}
            disabled={count <= 1}
            onClick={() => setCopies((n) => Math.max(1, n - 1))}
          >
            <span className="copy-sign" aria-hidden="true">−</span>
          </Btn>
          <div className="copy-count" aria-label={String(count)}>
            <span className="copy-number">{count}</span>
            <span className="copy-stickers" aria-hidden="true">
              {Array.from({ length: count }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          </div>
          <Btn
            label={PHRASES.more[lang]}
            disabled={count >= maxCopies}
            onClick={() => setCopies((n) => Math.min(maxCopies, n + 1))}
          >
            <span className="copy-sign" aria-hidden="true">+</span>
          </Btn>
        </div>

        <button
          type="button"
          className="big"
          aria-label={PHRASES.print[lang]}
          disabled={locked}
          onClick={onPrint}
        >
          <img src="icons/1F5A8.svg" alt="" draggable={false} />
          <span>{PHRASES.print[lang]}</span>
        </button>
      </main>
      {connectOpen && <ConnectSheet onClose={onConnectClose} />}
    </>
  );
}

function PreviewLabel({
  picture,
  label,
  dpmm,
  headDots,
}: {
  picture: Picture;
  label: Label;
  dpmm: number;
  headDots: number;
}) {
  const lang = useApp((s) => s.lang);
  const colorsRef = useRef<HTMLCanvasElement>(null);
  const dotsRef = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const targetRef = useRef(0);
  const rafRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const [animating, setAnimating] = useState(false);

  const animateTo = useCallback((to: number, duration: number) => {
    cancelAnimationFrame(rafRef.current);
    targetRef.current = to;
    const from = progressRef.current;
    if (Math.abs(from - to) < 0.001) {
      progressRef.current = to;
      setProgress(to);
      setAnimating(false);
      return;
    }
    setAnimating(true);
    const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const actualDuration = reduced ? 200 : duration;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / actualDuration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const value = from + (to - from) * eased;
      progressRef.current = value;
      setProgress(value);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
      else setAnimating(false);
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    const colorsCanvas = colorsRef.current;
    const dotsCanvas = dotsRef.current;
    if (!colorsCanvas || !dotsCanvas) return;
    const colorsCtx = colorsCanvas.getContext("2d");
    const dotsCtx = dotsCanvas.getContext("2d");
    if (!colorsCtx || !dotsCtx) return;

    const preview = composePicturePreview(picture, label, dpmm, headDots);
    const { bitmap, geom: planGeom, fit } = preview;

    dotsCanvas.width = bitmap.width;
    dotsCanvas.height = bitmap.height;
    const rgba = bitmapToRgba(bitmap);
    dotsCtx.putImageData(new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height), 0, 0);

    colorsCanvas.width = planGeom.dotsW;
    colorsCanvas.height = planGeom.dotsH;
    colorsCtx.fillStyle = "#fff";
    colorsCtx.fillRect(0, 0, colorsCanvas.width, colorsCanvas.height);
    if (canvasHasPixels(picture.photo)) {
      colorsCtx.drawImage(picture.photo, fit.x, fit.y, fit.width, fit.height);
    }
    colorsCtx.drawImage(picture.paint, fit.x, fit.y, fit.width, fit.height);
    colorsCtx.drawImage(picture.lines, fit.x, fit.y, fit.width, fit.height);
    colorsCtx.drawImage(picture.text, fit.x, fit.y, fit.width, fit.height);

    progressRef.current = 0;
    targetRef.current = 0;
    setProgress(0);
    setAnimating(false);
    const reduceMotion = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    timerRef.current = window.setTimeout(() => animateTo(1, 900), reduceMotion ? 0 : 600);
    return () => {
      clearTimeout(timerRef.current);
      cancelAnimationFrame(rafRef.current);
    };
  }, [picture, label, dpmm, headDots, animateTo]);

  const toggle = () => {
    clearTimeout(timerRef.current);
    const to = targetRef.current >= 0.5 ? 0 : 1;
    animateTo(to, 420);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  };

  return (
    <>
      <canvas ref={colorsRef} className="preview-colors" aria-hidden="true" />
      <canvas
        ref={dotsRef}
        className="preview-dots"
        aria-hidden="true"
        style={{ clipPath: `inset(0 ${(1 - progress) * 100}% 0 0)` }}
      />
      <div
        className="label-hit"
        role="button"
        tabIndex={0}
        aria-label={PHRASES.preview[lang]}
        onClick={toggle}
        onKeyDown={onKeyDown}
      />
      {animating && <div className="sparkle" style={{ left: `${progress * 100}%` }} aria-hidden="true" />}
    </>
  );
}
