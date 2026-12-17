import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { PHRASES } from "../core/phrases.ts";
import { unlockAudio } from "../audio/sounds.ts";
import { sayHello, speak } from "../audio/voice.ts";
import { go } from "../app/nav.ts";
import { createPicture } from "../app/picture.ts";
import { printer, usePrinterState } from "../app/printer.ts";
import { useApp } from "../app/store.ts";
import { Btn } from "../ui/Btn.tsx";
import { ConnectSheet } from "../ui/ConnectSheet.tsx";
import { Dotty } from "../ui/Dotty.tsx";
import { Gate } from "../ui/Gate.tsx";

const CARDS = [
  { key: "draw", icon: "1F58D", face: "#FFB300", edge: "#C98700" },
  { key: "colourIn", icon: "1F981", face: "#22C98B", edge: "#148A5E" },
  { key: "camera", icon: "1F4F7", face: "#FF6B5E", edge: "#C23F34" },
] as const;

/** Asked once per visit to the app, not on every return to this screen. */
let restored = false;

export function Home() {
  const setPicture = useApp((s) => s.setPicture);
  const cameraOn = useApp((s) => s.cameraOn);
  const lang = useApp((s) => s.lang);
  const gateUntil = useApp((s) => s.gateUntil);
  const setGateUntil = useApp((s) => s.setGateUntil);
  const holdTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const [wiggle, setWiggle] = useState(false);
  const wiggleTimer = useRef<number | undefined>(undefined);
  const [connectOpen, setConnectOpen] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [holding, setHolding] = useState(false);
  const [pulse, setPulse] = useState(false);
  const idleTimer = useRef<number | undefined>(undefined);
  const pulseOff = useRef<number | undefined>(undefined);
  const printerState = usePrinterState();
  const awake = printerState.status === "ready" || printerState.status === "printing";

  const startHold = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    held.current = false;
    if (Date.now() < gateUntil) return;
    setHolding(true);
    clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setHolding(false);
      setGateOpen(true);
    }, 2000);
  };

  const endHold = () => {
    const wasHeld = held.current;
    clearTimeout(holdTimer.current);
    setHolding(false);
    if (wasHeld) return;
    if (Date.now() < gateUntil) {
      go("parents");
      return;
    }
    setWiggle(false);
    requestAnimationFrame(() => setWiggle(true));
    clearTimeout(wiggleTimer.current);
    wiggleTimer.current = window.setTimeout(() => setWiggle(false), 320);
  };

  const cancelHold = () => {
    clearTimeout(holdTimer.current);
    setHolding(false);
    held.current = false;
  };

  const resetIdle = () => {
    clearTimeout(idleTimer.current);
    clearTimeout(pulseOff.current);
    setPulse(false);
    idleTimer.current = window.setTimeout(() => {
      setPulse(true);
      pulseOff.current = window.setTimeout(() => setPulse(false), 1800);
    }, 8000);
  };
  useEffect(() => sayHello(lang), [lang]);
  useEffect(() => {
    resetIdle();
    return () => {
      clearTimeout(idleTimer.current);
      clearTimeout(pulseOff.current);
    };
  }, []);

  const startDraw = () => {
    setPicture(createPicture(useApp.getState().label));
    go("draw");
  };

  const cards = CARDS.filter((c) => c.key !== "camera" || cameraOn);

  return (
    <main
      className="screen home"
      data-screen="home"
      onPointerDown={() => {
        unlockAudio();
        resetIdle();
        if (!restored) {
          restored = true;
          void printer.restore();
        }
      }}
      onClick={(e) => {
        // On a card the card's own name is spoken; hello then waits for the next visit to this screen.
        if (!(e.target as Element).closest("button")) sayHello(lang);
      }}
    >
      <div className="top">
        <div className="l">
          <div className={`gear-wrap${holding ? " holding" : ""}`}>
            <Btn
              icon="2699"
              label={PHRASES.grownUps[lang]}
              className={wiggle ? "wiggle" : ""}
              onPointerDown={startHold}
              onPointerUp={endHold}
              onPointerCancel={cancelHold}
              onPointerLeave={cancelHold}
            />
            {holding && (
              <svg className="gear-ring" viewBox="0 0 68 68" aria-hidden="true">
                <circle cx="34" cy="34" r="31" />
              </svg>
            )}
          </div>
        </div>
        <div className="r">
          <Btn
            icon="1F5BC"
            label={PHRASES.gallery[lang]}
            onClick={() => {
              speak("gallery", lang);
              go("gallery");
            }}
          />
          <button
            type="button"
            className="btn dotty-btn"
            aria-label="Dotty"
            title="Dotty"
            onClick={() => setConnectOpen(true)}
          >
            <Dotty mood={awake ? "happy" : "asleep"} showPaper={false} />
          </button>
        </div>
      </div>

      <div className="cards">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            className={`card${pulse && c.key === "draw" ? " pulse" : ""}`}
            style={{ "--c": c.face, "--d": c.edge } as CSSProperties}
            aria-label={PHRASES[c.key][lang]}
            onClick={() => {
              speak(c.key, lang);
              if (c.key === "draw") startDraw();
              else if (c.key === "colourIn") go("sketches");
              else go("camera");
            }}
          >
            <img src={`/icons/${c.icon}.svg`} alt="" draggable={false} />
            <span>{PHRASES[c.key][lang]}</span>
          </button>
        ))}
      </div>
      {connectOpen && <ConnectSheet onClose={() => setConnectOpen(false)} />}
      {gateOpen && (
        <Gate
          onPass={() => {
            setGateUntil(Date.now() + 5 * 60_000);
            setGateOpen(false);
            go("parents");
          }}
          onFail={() => setGateOpen(false)}
        />
      )}
    </main>
  );
}
