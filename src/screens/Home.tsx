import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { PHRASES, type PhraseKey } from "../core/phrases.ts";
import { playGiggle, playHop, playMagic, unlockAudio } from "../audio/sounds.ts";
import { sayHello, speak } from "../audio/voice.ts";
import { go, useCloser } from "../app/nav.ts";
import { createPicture } from "../app/picture.ts";
import { printer, usePrinterState } from "../app/printer.ts";
import { loadSketches, openSketch, sketchUrl, type Sketch } from "../app/sketches.ts";
import { ownStickers, type OwnSticker } from "../app/stickers.ts";
import { useApp } from "../app/store.ts";
import { dayPart, giftOfTheDay, giftOpenedOn, giftWaiting, rememberGift, season } from "../app/world.ts";
import { Btn } from "../ui/Btn.tsx";
import { ConnectSheet } from "../ui/ConnectSheet.tsx";
import { Dotty, type DottyArms, type DottyMouth } from "../ui/Dotty.tsx";
import { Gate } from "../ui/Gate.tsx";
import { useGaze } from "../ui/gaze.ts";
import { CameraArt, ColourArt, DrawArt } from "../ui/HomeArt.tsx";
import { HomeHills, HomeSky } from "../ui/HomeWorld.tsx";
import { spawnHearts, spawnStars } from "../ui/particles.ts";
import { Word } from "../ui/Word.tsx";

const CARDS = [
  { key: "draw", face: "#FFB300", edge: "#C97800", Art: DrawArt },
  { key: "colourIn", face: "#22C98B", edge: "#0F8A5B", Art: ColourArt },
  { key: "camera", face: "#FF6B5E", edge: "#BE3A30", Art: CameraArt },
] as const;

/** Places for stickers on the hills. The child's newest drawings move in first, friends fill the rest. */
const PLACES = 5;
const FRIENDS = { day: ["1F430", "1F43B", "1F438", "1F422", "1F9F8"], night: ["1F989", "1F43B", "1F430", "1F40C", "1F9F8"] };

/** What Dotty does when a child pokes it. Goes round, so the next poke is always something new. */
const TRICKS: { name: string; arms: DottyArms; mouth: DottyMouth; ms: number }[] = [
  { name: "jump", arms: "up", mouth: "open", ms: 900 },
  { name: "giggle", arms: "up", mouth: "open", ms: 1000 },
  { name: "spin", arms: "up", mouth: "oh", ms: 900 },
  { name: "gift", arms: "down", mouth: "open", ms: 1600 },
];

/** Asked once per visit to the app, not on every return to this screen. */
let restored = false;

export function Home() {
  const setPicture = useApp((s) => s.setPicture);
  const cameraOn = useApp((s) => s.cameraOn);
  const chooseFromPhotos = useApp((s) => s.chooseFromPhotos);
  const lang = useApp((s) => s.lang);
  const gateUntil = useApp((s) => s.gateUntil);
  const setGateUntil = useApp((s) => s.setGateUntil);
  const galleryWantsRoom = useApp((s) => s.galleryFullNotice);
  const holdTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const [wiggle, setWiggle] = useState(false);
  const wiggleTimer = useRef<number | undefined>(undefined);
  const [connectOpen, setConnectOpen] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  useCloser(connectOpen, () => setConnectOpen(false));
  useCloser(gateOpen, () => setGateOpen(false));
  const [holding, setHolding] = useState(false);
  const [pulse, setPulse] = useState(false);
  const idleTimer = useRef<number | undefined>(undefined);
  const pulseOff = useRef<number | undefined>(undefined);
  const printerState = usePrinterState();
  const awake = printerState.status === "ready" || printerState.status === "printing";

  const part = dayPart();
  const now = season();
  const hero = useRef<HTMLButtonElement>(null);
  useGaze(hero);
  const [trick, setTrick] = useState<(typeof TRICKS)[number] | null>(null);
  const nextTrick = useRef(0);
  const trickTimer = useRef<number | undefined>(undefined);
  const [own, setOwn] = useState<OwnSticker[]>([]);
  const [hopping, setHopping] = useState(-1);
  const [present, setPresent] = useState<"none" | "waiting" | "opening">(() => (giftWaiting(giftOpenedOn()) ? "waiting" : "none"));
  const [surprise, setSurprise] = useState<Sketch | null>(null);

  useEffect(() => {
    let alive = true;
    void ownStickers(PLACES).then((list) => alive && setOwn(list));
    return () => {
      alive = false;
    };
  }, []);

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
      clearTimeout(trickTimer.current);
    };
  }, []);

  const startDraw = () => {
    setPicture(createPicture(useApp.getState().label));
    go("draw");
  };

  const poke = () => {
    const next = TRICKS[nextTrick.current++ % TRICKS.length];
    const box = hero.current!.getBoundingClientRect();
    sayHello(lang);
    playGiggle();
    spawnHearts(box.left + box.width / 2, box.top + box.height * 0.3);
    setTrick(null);
    requestAnimationFrame(() => setTrick(next));
    clearTimeout(trickTimer.current);
    trickTimer.current = window.setTimeout(() => setTrick(null), next.ms);
  };

  const hop = (index: number, target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    playHop(index);
    spawnStars(box.left + box.width / 2, box.top + box.height / 2, 8);
    setHopping(-1);
    requestAnimationFrame(() => setHopping(index));
  };

  const openPresent = async () => {
    if (present !== "waiting") return;
    setPresent("opening");
    speak("surprise", lang);
    const sketch = giftOfTheDay(await loadSketches());
    await new Promise((r) => setTimeout(r, 650));
    playMagic();
    setSurprise(sketch);
    spawnStars(window.innerWidth / 2, window.innerHeight * 0.4, 40);
    await new Promise((r) => setTimeout(r, 1700));
    rememberGift();
    await openSketch(sketch);
  };

  // With the camera off, the Camera card still opens the photos when parents allow them.
  const cards = CARDS.filter((c) => c.key !== "camera" || cameraOn || chooseFromPhotos);
  const friends = FRIENDS[part === "night" ? "night" : "day"];

  return (
    <main
      className={`screen home part-${part} season-${now}`}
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
      <HomeSky part={part} season={now} />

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
            className={galleryWantsRoom ? "calls" : ""}
            onClick={() => {
              speak("gallery", lang);
              go("gallery");
            }}
          />
          <button
            type="button"
            className="btn printer-btn"
            aria-label="Dotty"
            title="Dotty"
            data-awake={awake}
            onClick={() => setConnectOpen(true)}
          >
            <img src="icons/1F5A8.svg" alt="" draggable={false} />
            <i className="lamp" />
            {!awake && <img className="snore" src="icons/1F4A4.svg" alt="" draggable={false} />}
          </button>
        </div>
      </div>

      <div className="meadow">
        <HomeHills season={now} />
        {Array.from({ length: PLACES }, (_, i) => {
          const mine = own[i];
          return (
            <button
              key={i}
              type="button"
              className={`resident r${i + 1}${mine ? " mine" : ""}${hopping === i ? " hop" : ""}`}
              data-own={mine?.id}
              tabIndex={-1}
              aria-hidden="true"
              onClick={(e) => hop(i, e.currentTarget)}
              onAnimationEnd={(e) => e.animationName === "resident-hop" && setHopping(-1)}
            >
              <span>
                <img src={mine?.url ?? `world/${friends[i]}.svg`} alt="" draggable={false} />
              </span>
            </button>
          );
        })}
        <button
          ref={hero}
          type="button"
          className={`hero${trick ? ` trick-${trick.name}` : ""}`}
          aria-label={PHRASES.hello[lang]}
          onClick={poke}
        >
          <Dotty mood="happy" arms={trick?.arms ?? "wave"} mouth={trick?.mouth ?? "smile"} showPaper={trick?.name === "gift"} />
        </button>
        {present !== "none" && (
          <button
            type="button"
            className={`present ${present}`}
            aria-label={PHRASES.surprise[lang]}
            onClick={() => void openPresent()}
          >
            <img src="world/1F381.svg" alt="" draggable={false} />
          </button>
        )}
      </div>

      <div className="cards">
        {cards.map(({ key, face, edge, Art }) => (
          <button
            key={key}
            type="button"
            className={`card card-${key}${pulse && key === "draw" ? " pulse" : ""}`}
            style={{ "--c": face, "--d": edge } as CSSProperties}
            aria-label={PHRASES[key][lang]}
            onClick={() => {
              speak(key as PhraseKey, lang);
              if (key === "draw") startDraw();
              else if (key === "colourIn") go("sketches");
              else go("camera");
            }}
          >
            <span className="card-in">
              <Art />
              <Word text={PHRASES[key][lang]} />
            </span>
          </button>
        ))}
      </div>

      {surprise && (
        <div className="surprise-show" aria-hidden="true">
          <i className="burst" />
          <img src={sketchUrl(surprise.file)} alt="" />
        </div>
      )}
      {connectOpen && <ConnectSheet onClose={() => setConnectOpen(false)} />}
      {gateOpen && (
        <Gate
          onPass={() => {
            setGateUntil(Date.now() + 5 * 60_000);
            setGateOpen(false);
            go("parents");
          }}
          onFail={() => setGateOpen(false)}
          onClose={() => setGateOpen(false)}
        />
      )}
    </main>
  );
}
