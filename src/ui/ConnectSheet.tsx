import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { PHRASES } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import { pt } from "../app/parentTexts.ts";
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
import { colourCanvas } from "../app/picture.ts";
import { useApp } from "../app/store.ts";
import { Dotty } from "./Dotty.tsx";

/** A finger presses the round button on top of the printer. */
function PowerPicture() {
  return (
    <svg className="power-picture" viewBox="0 0 240 150" aria-hidden="true">
      <ellipse cx="120" cy="140" rx="92" ry="8" fill="#2B2440" opacity=".14" />
      <rect x="36" y="84" width="168" height="52" rx="20" fill="#fff" />
      <path d="M36 112h168v4a20 20 0 0 1-20 20H56a20 20 0 0 1-20-20z" fill="#4FC3F7" />
      <rect x="36" y="84" width="168" height="52" rx="20" fill="none" stroke="#2B2440" strokeWidth="6" />
      <rect x="80" y="117" width="80" height="8" rx="4" fill="#2B2440" />
      <g className="ripples" fill="none" stroke="#FF6FB5" strokeWidth="5" strokeLinecap="round">
        <path d="M84 66q-8-6-9-16M78 80q-14-4-22-16" />
        <path d="M156 66q8-6 9-16M162 80q14-4 22-16" />
      </g>
      <g className="power-knob">
        <rect x="98" y="70" width="44" height="18" rx="8" fill="#FF6FB5" stroke="#2B2440" strokeWidth="6" />
      </g>
      <g className="finger">
        <rect x="100" y="-34" width="40" height="36" rx="8" fill="#7C5CFF" stroke="#2B2440" strokeWidth="6" />
        <path d="M105 0h30v50a15 15 0 0 1-30 0z" fill="#FFC59E" stroke="#2B2440" strokeWidth="6" strokeLinejoin="round" />
        <path d="M112 44a8 8 0 0 0 16 0v-6h-16z" fill="#FFE3D0" stroke="#2B2440" strokeWidth="3" />
      </g>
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
  const unsupported = state.status === "unsupported";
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
    void (showAll ? printer.connect(true) : printer.wake()).catch(() => {});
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
      if (!picture) return;
      const canvas = colourCanvas(picture);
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
        {unsupported ? (
          <div className="connect-iphone">
            <Dotty mood="needsHelp" />
            {apple ? (
              <>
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
              </>
            ) : (
              <>
                <h2>{pt("printerUnsupported", lang)}</h2>
                <p className="iphone-note">{pt("openInChrome", lang)}</p>
              </>
            )}
            {picture && (
            <button
              type="button"
              className="connect-go save-picture"
              disabled={saving}
              onClick={() => void savePicture()}
            >
              <img src="icons/1F5BC.svg" alt="" />
              <span>{PHRASES.savePicture[lang]}</span>
            </button>
            )}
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
                <img src="icons/1F9FB.svg" alt="" />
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
                      <li>{pt(printer.bySerial ? "helpPair" : "help3", lang)}</li>
                      <li>{pt("help4", lang)}</li>
                    </ul>
                    {!printer.bySerial && (
                      <button type="button" className="link-btn" onClick={() => connect(true)}>
                        {pt("showAll", lang)}
                      </button>
                    )}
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
