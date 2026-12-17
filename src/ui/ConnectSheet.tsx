import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { PHRASES } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import { pt } from "../app/parentTexts.ts";
import { bitmapToRgba, type Bitmap1 } from "../core/printPipeline.ts";
import { isApple, isIOSNonSafari } from "../app/device.ts";
import {
  LABELS,
  printerNeedsLabelQuestion,
  rememberLabelForRoll,
  resolveLabelForPrinter,
  sameLabel,
  type Label,
} from "../app/label.ts";
import { printer, usePrinterState } from "../app/printer.ts";
import { composePicturePreview } from "../app/previewDom.ts";
import { useApp } from "../app/store.ts";
import { Dotty } from "./Dotty.tsx";

function PowerPicture() {
  return (
    <svg className="power-picture" viewBox="0 0 240 130" aria-hidden="true">
      <ellipse cx="112" cy="116" rx="78" ry="9" fill="#2B2440" opacity=".14" />
      <rect x="44" y="68" width="132" height="42" rx="18" fill="#fff" stroke="#2B2440" strokeWidth="5" />
      <path d="M49 92h122v8a14 14 0 0 1-14 10H63a14 14 0 0 1-14-14z" fill="#4FC3F7" />
      <rect x="44" y="68" width="132" height="42" rx="18" fill="none" stroke="#2B2440" strokeWidth="5" />
      <circle cx="86" cy="56" r="13" fill="#FF6FB5" stroke="#2B2440" strokeWidth="4" />
      <path d="M86 49v7" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path
        d="M186 8c14 10 16 26 10 44-4 12-12 17-21 15-8-2-10-11-7-20 2-7 1-12-4-18-4-6 2-12 9-11 5 1 9-2 13-10z"
        fill="#FFC59E"
        stroke="#2B2440"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M196 14c7 8 9 18 6 28" fill="none" stroke="#2B2440" strokeWidth="4" strokeLinecap="round" />
      <path d="M66 40q9-10 18-8M60 36q4-5 9-6" fill="none" stroke="#FF8A7A" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

const LABEL_CHOICES = LABELS;

function LabelShape({ label, onClick }: { label: Label; onClick: (l: Label) => void }) {
  const max = 56;
  const ratio = label.widthMm / label.heightMm;
  const width = ratio >= 1 ? max : max * ratio;
  const height = ratio >= 1 ? max / ratio : max;
  const text = label.round ? `⌀ ${label.widthMm}` : `${label.widthMm} × ${label.heightMm}`;
  return (
    <button
      type="button"
      className="label-choice"
      aria-label={`${text} mm`}
      onClick={() => onClick(label)}
    >
      <span
        className={`label-shape${label.round ? " round" : ""}`}
        style={{ width, height } as CSSProperties}
      />
      <span className="label-size">{text}</span>
    </button>
  );
}

export function ConnectSheet({ onClose }: { onClose: () => void }) {
  const state = usePrinterState();
  const lang = useApp((s) => s.lang);
  const generalLabel = useApp((s) => s.label);
  const setLabel = useApp((s) => s.setLabel);
  const picture = useApp((s) => s.picture);
  const [help, setHelp] = useState(false);
  const [chosenHere, setChosenHere] = useState(false);
  const [saving, setSaving] = useState(false);
  const resolvedRef = useRef(false);

  const apple = isApple();
  const unsupportedApple = state.status === "unsupported" && apple;
  const asking =
    state.status === "ready" &&
    !chosenHere &&
    printerNeedsLabelQuestion(state.paperMm, state.rollBarcode);

  useEffect(() => {
    speak("connect", lang);
  }, [lang]);
  useEffect(() => {
    if (asking) speak("whichSticker", lang);
  }, [asking, lang]);
  useEffect(() => {
    if (state.status === "asleep") speak("asleep", lang);
  }, [state.status, lang]);

  const connect = (showAll = false) => {
    if (state.status === "connecting" || state.status === "printing") return;
    if (!showAll && (state.status === "asleep" || printer.hasDevice())) {
      void printer.reopen();
      return;
    }
    void printer.connect(showAll).catch(() => {});
  };

  useEffect(() => {
    if (state.status !== "ready" || asking) return;
    if (!resolvedRef.current) {
      resolvedRef.current = true;
      const resolved = resolveLabelForPrinter(state.paperMm, state.rollBarcode, generalLabel);
      if (!sameLabel(resolved, generalLabel)) setLabel(resolved);
    }
    const timer = window.setTimeout(onClose, 1000);
    return () => clearTimeout(timer);
  }, [state.status, asking, state.paperMm, state.rollBarcode, generalLabel, setLabel, onClose]);

  const chooseLabel = (label: Label) => {
    rememberLabelForRoll(state.rollBarcode, label);
    setLabel(label);
    setChosenHere(true);
  };

  const savePicture = async () => {
    if (saving) return;
    setSaving(true);
    try {
      let bitmap: Bitmap1;
      if (picture) {
        bitmap = composePicturePreview(picture, generalLabel, 8, 384).bitmap;
      } else {
        const bits = new Uint8Array(384 * 240);
        bitmap = { width: 384, height: 240, bits };
      }
      const rgba = bitmapToRgba(bitmap);
      const canvas = document.createElement("canvas");
      canvas.width = rgba.width;
      canvas.height = rgba.height;
      canvas.getContext("2d")!.putImageData(
        new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height),
        0,
        0,
      );
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) return;
      const file = new File([blob], "dotty-sticker.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Dotty sticker" });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "dotty-sticker.png";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // Share cancelled; nothing to do.
    } finally {
      setSaving(false);
    }
  };

  const mood =
    state.status === "ready" ? "proud" : state.status === "connecting" ? "working" : "asleep";

  return (
    <div className="sheet-backdrop" onPointerDown={onClose}>
      <section
        className="sheet-panel connect-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={PHRASES.connect[lang]}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {unsupportedApple ? (
          <div className="connect-iphone">
            <Dotty mood="needsHelp" />
            <h2>{PHRASES.connect[lang]}</h2>
            <ol>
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
            {isIOSNonSafari() && <p className="iphone-note">{pt("openInSafari", lang)}</p>}
            <button
              type="button"
              className="connect-go save-picture"
              disabled={saving}
              onClick={() => void savePicture()}
            >
              <img src="/icons/1F5BC.svg" alt="" />
              <span>{PHRASES.savePicture[lang]}</span>
            </button>
          </div>
        ) : (
          <>
            <div className="connect-dotty">
              <Dotty
                mood={mood}
                bulbColor={state.status === "ready" ? "#2FD07A" : undefined}
                className={state.status === "connecting" ? "dotty-rub" : state.status === "ready" ? "dotty-jump" : ""}
              />
            </div>
            {state.labelsLeft !== undefined && state.labelsLeft <= 5 && (
              <div className="roll-left" aria-label={`${pt("labelsLeft", lang)}: ${state.labelsLeft}`}>
                <img src="/icons/1F9FB.svg" alt="" />
                <span>{state.labelsLeft}</span>
              </div>
            )}

            {asking ? (
              <div className="label-question" aria-label={PHRASES.whichSticker[lang]}>
                <p className="sr-only">{PHRASES.whichSticker[lang]}</p>
                <div className="label-choices">
                  {LABEL_CHOICES.map((l) => (
                    <LabelShape key={l.id} label={l} onClick={chooseLabel} />
                  ))}
                </div>
              </div>
            ) : state.status === "ready" || state.status === "connecting" ? (
              <p className="sr-only">{PHRASES.connect[lang]}</p>
            ) : (
              <>
                <PowerPicture />
                <p className="sr-only">{PHRASES.connect[lang]}</p>
                <button
                  type="button"
                  className="connect-go"
                  data-action="connect"
                  aria-label={PHRASES.connect[lang]}
                  disabled={state.status === "unsupported" && !apple}
                  onClick={() => connect(false)}
                >
                  <Dotty mood="happy" showPaper={false} />
                </button>
                <button type="button" className="link-btn" onClick={() => setHelp((v) => !v)}>
                  {pt("helpLink", lang)}
                </button>
                {help && (
                  <div className="connect-help">
                    <ul>
                      <li>{pt("help1", lang)}</li>
                      <li>{pt("help2", lang)}</li>
                      <li>{pt("help3", lang)}</li>
                      <li>{pt("help4", lang)}</li>
                    </ul>
                    <button type="button" className="link-btn" onClick={() => connect(true)}>
                      {pt("showAll", lang)}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
        <button type="button" className="sheet-close" aria-label={pt("close", lang)} onClick={onClose}>
          ×
        </button>
      </section>
    </div>
  );
}
