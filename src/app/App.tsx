import { SCREENS, go, type Screen } from "./nav.ts";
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

  if (screen === "home") return <Home />;
  if (screen === "sketches") return <Sketches />;
  if (screen === "draw") return <Draw />;
  if (screen === "camera") return <Camera />;
  if (screen === "looks") return <Looks />;
  if (screen === "preview") return <Preview />;
  if (screen === "printing") return <Printing />;
  if (screen === "gallery") return <Gallery />;
  if (screen === "parents") return <Parents />;

  return (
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
}
