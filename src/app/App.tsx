import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { SCREENS, go, type Screen } from "./nav.ts";
import { playWhoosh } from "../audio/sounds.ts";
import { useApp } from "./store.ts";
import { APP_NAME } from "./constants.ts";
import { Btn } from "../ui/Btn.tsx";
import { Draw } from "../screens/Draw.tsx";
import { Home } from "../screens/Home.tsx";
import { Camera } from "../screens/Camera.tsx";
import { Gallery } from "../screens/Gallery.tsx";
import { Looks } from "../screens/Looks.tsx";
import { Preview } from "../screens/Preview.tsx";
import { Parents } from "../screens/Parents.tsx";
import { Printing } from "../screens/Printing.tsx";
import { Sketches } from "../screens/Sketches.tsx";

const LABELS: Record<Screen, string> = {
  home: "Home",
  sketches: "Sketches",
  draw: "Draw",
  camera: "Camera",
  looks: "Looks",
  preview: "Preview",
  printing: "Printing",
  gallery: "Gallery",
  parents: "Parents",
};

const WORLDS: Record<Screen, string> = {
  home: "#4FC3F7",
  sketches: "#22C98B",
  draw: "#FFC93C",
  camera: "#FF8A7A",
  looks: "#FF8A7A",
  preview: "#9C8CFF",
  printing: "#9C8CFF",
  gallery: "#FF9FCB",
  parents: "#FFF6E5",
};

const ICONS: Record<Screen, string> = {
  home: "1F3E0",
  sketches: "1F981",
  draw: "1F58D",
  camera: "1F4F7",
  looks: "1F308",
  preview: "1F5A8",
  printing: "1F389",
  gallery: "1F5BC",
  parents: "2699",
};

export function App() {
  const screen = useApp((s) => s.screen);
  const tap = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      tap.current = { x: e.clientX, y: e.clientY };
    };
    addEventListener("pointerdown", onDown, true);
    return () => removeEventListener("pointerdown", onDown, true);
  }, []);
  const firstScreen = useRef(true);
  const prevScreen = useRef<Screen>(screen);
  const wipeTimer = useRef<number | undefined>(undefined);
  const [wipe, setWipe] = useState<{ from: Screen; x: number; y: number; key: string } | null>(null);
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    playWhoosh();
    const from = prevScreen.current;
    prevScreen.current = screen;
    const x = tap.current.x;
    const y = tap.current.y;
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 20;
    setWipe({ from, x, y, key: `${screen}-${Date.now()}` });
    document.documentElement.style.setProperty("--wipe-r", `${reach}px`);
    clearTimeout(wipeTimer.current);
    wipeTimer.current = window.setTimeout(() => setWipe(null), 440);
  }, [screen]);

  let content;
  if (screen === "home") content = <Home />;
  else if (screen === "sketches") content = <Sketches />;
  else if (screen === "draw") content = <Draw />;
  else if (screen === "camera") content = <Camera />;
  else if (screen === "looks") content = <Looks />;
  else if (screen === "preview") content = <Preview />;
  else if (screen === "printing") content = <Printing />;
  else if (screen === "gallery") content = <Gallery />;
  else if (screen === "parents") content = <Parents />;
  else content = (
    <main
      className="screen"
      data-screen={screen}
      style={{ display: "grid", gridTemplateRows: "1fr auto", gap: 16, placeItems: "center" }}
    >
      <section style={{ display: "grid", placeItems: "center", gap: 8, textAlign: "center" }}>
        <h1 style={{ fontSize: "clamp(32px, 8vmin, 64px)", fontWeight: 900, color: "#fff", textShadow: "0 2px 0 rgba(43,36,64,.35)" }}>
          {APP_NAME}
        </h1>
        <p style={{ fontSize: "var(--size-card-title)", fontWeight: 900, color: "#fff", textShadow: "0 2px 0 rgba(43,36,64,.35)" }}>
          {LABELS[screen]}
        </p>
      </section>
      <nav aria-label="Screens" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, maxWidth: "100%" }}>
        {SCREENS.map((s) => (
          <Btn
            key={s}
            icon={ICONS[s]}
            label={LABELS[s]}
            selected={screen === s}
            onClick={() => go(s)}
          />
        ))}
      </nav>
    </main>
  );
  return (
    <>
      <div
        className="screen-swap"
        key={screen}
        style={{ "--tx": `${tap.current.x}px`, "--ty": `${tap.current.y}px` } as CSSProperties}
      >
        {content}
      </div>
      {wipe && (
        <svg className="screen-wipe" key={wipe.key} aria-hidden="true">
          <defs>
            <mask id="wipe-hole">
              <rect width="100%" height="100%" fill="white" />
              <circle cx={wipe.x} cy={wipe.y} r="0" fill="black" className="wipe-circle" />
            </mask>
          </defs>
          <rect width="100%" height="100%" fill={WORLDS[wipe.from]} mask="url(#wipe-hole)" />
        </svg>
      )}
    </>
  );
}
