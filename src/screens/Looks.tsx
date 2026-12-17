import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { PhotoLook } from "../core/photoLooks.ts";
import { PHRASES } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import { geometryFor } from "../app/label.ts";
import { go } from "../app/nav.ts";
import { applyPhotoLook, lookBitsFor } from "../app/photo.ts";
import { createPicture } from "../app/picture.ts";
import { usePrinterState } from "../app/printer.ts";
import { useApp } from "../app/store.ts";
import { Btn } from "../ui/Btn.tsx";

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

  const bits = useMemo(() => {
    if (!capture || !geom) return null;
    const out: Record<PhotoLook, Uint8Array> = {
      photo: lookBitsFor(capture.source, "photo", geom.dotsW, geom.dotsH, dpmm),
      comic: lookBitsFor(capture.source, "comic", geom.dotsW, geom.dotsH, dpmm),
      colourIn: lookBitsFor(capture.source, "colourIn", geom.dotsW, geom.dotsH, dpmm),
    };
    return out;
  }, [capture, geom, dpmm]);

  if (!capture || !geom || !bits) return null;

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
    applyPhotoLook(picture, capture.source, look);
    setPicture(picture);
    setCapture(null);
    go("draw");
  };

  return (
    <main className="screen prev looks-screen" data-screen="looks">
      <div className="top">
        <div className="l">
          <Btn icon="21A9" label={PHRASES.goBack[lang]} onClick={() => go("camera")} />
        </div>
        {capture.dark && (
          <div className="r dark-warning" role="status" aria-label={PHRASES.tooDark[lang]}>
            <SunIcon />
            <span className="sr-only">{PHRASES.tooDark[lang]}</span>
          </div>
        )}
      </div>

      <div className="roll">
        <div className={`label${label.round ? " round" : ""}`} style={labelStyle}>
          <LookCanvas key={look} bits={bits[look]} width={geom.dotsW} height={geom.dotsH} />
        </div>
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
        <img src="/icons/2705.svg" alt="" draggable={false} />
      </button>
    </main>
  );
}
