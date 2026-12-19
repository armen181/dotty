import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { PhotoLook } from "../core/photoLooks.ts";
import { PHRASES } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import { geometryFor } from "../app/label.ts";
import { go, useScreenBack } from "../app/nav.ts";
import { applyPhotoLook, lookBitsFor } from "../app/photo.ts";
import { drawFramed, MAX_ZOOM, minZoom, moveBy, startFrame, zoomBy, type Frame } from "../app/framing.ts";
import { createPicture } from "../app/picture.ts";
import { usePrinterState } from "../app/printer.ts";
import { useApp } from "../app/store.ts";
import { Btn } from "../ui/Btn.tsx";
import { BackIcon } from "../ui/BackIcon.tsx";

const LOOK_ORDER: PhotoLook[] = ["photo", "comic", "colourIn"];

function LookCanvas({ bits, width, height }: { bits: Uint8Array; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(width, height);
    for (let p = 0; p < bits.length; p++) {
      const i = p * 4;
      const value = bits[p] ? 0 : 255;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }, [bits, width, height]);
  return <canvas ref={ref} aria-hidden="true" />;
}

function SunIcon() {
  return (
    <svg className="sun-icon" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="10" fill="#FFD21F" stroke="#2B2440" strokeWidth="4" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
        const a = (deg * Math.PI) / 180;
        return (
          <line
            key={deg}
            x1={24 + Math.cos(a) * 15}
            y1={24 + Math.sin(a) * 15}
            x2={24 + Math.cos(a) * 21}
            y2={24 + Math.sin(a) * 21}
            stroke="#2B2440"
            strokeWidth="4"
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}

export function Looks() {
  const capture = useApp((s) => s.capture);
  const label = useApp((s) => s.label);
  const lang = useApp((s) => s.lang);
  const setPicture = useApp((s) => s.setPicture);
  const setCapture = useApp((s) => s.setCapture);
  const printerState = usePrinterState();
  const [look, setLook] = useState<PhotoLook>("photo");
  useScreenBack(() => go("camera"));
  /** A picked file is fitted here: `frame` follows the finger, `settled` updates the three small looks. */
  const [frame, setFrame] = useState<Frame | null>(() =>
    capture?.fromFile ? startFrame(capture.source.width, capture.source.height) : null,
  );
  const [settled, setSettled] = useState<Frame | null>(frame);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const drag = useRef<{ id: number; x: number; y: number; dx: number; dy: number } | null>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    if (!capture) go("camera");
  }, [capture]);
  useEffect(() => {
    if (capture?.dark) speak("tooDark", lang);
  }, [capture?.dark, lang]);

  const ready = printerState.status === "ready";
  const dpmm = ready ? printerState.dpmm : capture?.dpmm ?? 8;
  const headDots = ready ? printerState.headDots : 384;

  const geom = useMemo(() => {
    if (!capture) return null;
    return geometryFor(label, capture.orientation, dpmm, headDots);
  }, [capture, label, dpmm, headDots]);

  /** The picture as it will sit on the page, at page dots. */
  const framedBy = (f: Frame | null) =>
    capture && geom ? (capture.fromFile && f ? drawFramed(capture.source, f, geom.dotsW, geom.dotsH) : capture.source) : null;
  const settledSource = useMemo(() => framedBy(settled), [capture, geom, settled]);
  const liveSource = useMemo(() => framedBy(frame), [capture, geom, frame]);

  const bits = useMemo(() => {
    if (!settledSource || !geom) return null;
    const out: Record<PhotoLook, Uint8Array> = {
      photo: lookBitsFor(settledSource, "photo", geom.dotsW, geom.dotsH, dpmm),
      comic: lookBitsFor(settledSource, "comic", geom.dotsW, geom.dotsH, dpmm),
      colourIn: lookBitsFor(settledSource, "colourIn", geom.dotsW, geom.dotsH, dpmm),
    };
    return out;
  }, [settledSource, geom, dpmm]);
  /** The big preview follows the finger: only the chosen look is calculated while moving. */
  const liveBits = useMemo(() => {
    if (!liveSource || !geom || !bits) return null;
    return liveSource === settledSource ? bits[look] : lookBitsFor(liveSource, look, geom.dotsW, geom.dotsH, dpmm);
  }, [liveSource, settledSource, bits, look, geom, dpmm]);

  if (!capture || !geom || !bits || !liveBits) return null;
  const sw = capture.source.width, sh = capture.source.height;
  const adjustable = !!capture.fromFile && !!frame;

  const settle = (f: Frame) => {
    setFrame(f);
    setSettled(f);
  };
  const zoom = (factor: number) => frame && settle(zoomBy(frame, factor, sw, sh, geom.dotsW, geom.dotsH));
  const flush = () => {
    const d = drag.current;
    const f = frameRef.current;
    if (!d || !f || (!d.dx && !d.dy)) return f;
    const next = moveBy(f, d.dx, d.dy, sw, sh, geom.dotsW, geom.dotsH);
    d.dx = d.dy = 0;
    frameRef.current = next;
    setFrame(next);
    return next;
  };
  const dragHandlers = adjustable
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
          if (drag.current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
        },
        onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          // Screen pixels to page dots: the canvas shows the whole page.
          const canvas = e.currentTarget.querySelector("canvas");
          const k = canvas ? geom.dotsW / canvas.getBoundingClientRect().width : 1;
          d.dx += (e.clientX - d.x) * k;
          d.dy += (e.clientY - d.y) * k;
          d.x = e.clientX;
          d.y = e.clientY;
          if (!raf.current) raf.current = requestAnimationFrame(() => ((raf.current = 0), flush()));
        },
        onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
          if (drag.current?.id !== e.pointerId) return;
          cancelAnimationFrame(raf.current);
          raf.current = 0;
          const f = flush();
          drag.current = null;
          if (f) setSettled(f);
        },
      }
    : {};

  const labelStyle = {
    "--ratio": String(geom.displayW / geom.displayH),
    "--pw": `${geom.pw}%`,
    "--ph": `${geom.ph}%`,
  } as CSSProperties;

  const lookName: Record<PhotoLook, string> = {
    photo: PHRASES.lookPhoto[lang],
    comic: PHRASES.lookComic[lang],
    colourIn: PHRASES.lookColourIn[lang],
  };

  const chooseLook = (l: PhotoLook) => {
    setLook(l);
    speak(l === "photo" ? "lookPhoto" : l === "comic" ? "lookComic" : "lookColourIn", lang);
  };

  const onContinue = () => {
    const picture = createPicture(label, capture.orientation);
    applyPhotoLook(picture, framedBy(frameRef.current) ?? capture.source, look);
    setPicture(picture);
    setCapture(null);
    go("draw");
  };

  return (
    <main className={`screen prev looks-screen${adjustable ? " adjust" : ""}`} data-screen="looks">
      <div className="top">
        <div className="l">
          <Btn label={PHRASES.goBack[lang]} onClick={() => go("camera")}>
            <BackIcon />
          </Btn>
        </div>
        {capture.dark && (
          <div className="r dark-warning" role="status" aria-label={PHRASES.tooDark[lang]}>
            <SunIcon />
            <span className="sr-only">{PHRASES.tooDark[lang]}</span>
          </div>
        )}
      </div>

      <div className="roll">
        <div className={`label${label.round ? " round" : ""}`} style={labelStyle} {...dragHandlers} onPointerCancel={dragHandlers.onPointerUp}>
          <LookCanvas key={look} bits={liveBits} width={geom.dotsW} height={geom.dotsH} />
        </div>
        {adjustable && frame && (
          <div className="zoom-btns">
            <button
              type="button"
              className="btn zoom-btn"
              aria-label={PHRASES.zoomOut[lang]}
              title={PHRASES.zoomOut[lang]}
              disabled={frame.zoom <= minZoom(sw, sh, geom.dotsW, geom.dotsH) + 1e-6}
              onClick={() => zoom(0.8)}
            >
              <span className="copy-sign">−</span>
            </button>
            <button
              type="button"
              className="btn zoom-btn"
              aria-label={PHRASES.zoomIn[lang]}
              title={PHRASES.zoomIn[lang]}
              disabled={frame.zoom >= MAX_ZOOM - 1e-6}
              onClick={() => zoom(1.25)}
            >
              <span className="copy-sign">+</span>
            </button>
          </div>
        )}
      </div>

      <div className="looks" role="group" aria-label={PHRASES.lookPhoto[lang]}>
        {LOOK_ORDER.map((l) => (
          <button
            key={l}
            type="button"
            className={`look${look === l ? " on" : ""}`}
            aria-label={lookName[l]}
            aria-pressed={look === l}
            data-look={l}
            onClick={() => chooseLook(l)}
          >
            <LookCanvas bits={bits[l]} width={geom.dotsW} height={geom.dotsH} />
          </button>
        ))}
      </div>

      <button type="button" className="big looks-go" aria-label={PHRASES.yes[lang]} onClick={onContinue}>
        <img src="icons/2705.svg" alt="" draggable={false} />
      </button>
    </main>
  );
}
