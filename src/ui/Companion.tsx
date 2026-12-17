import { useEffect, useRef, useState } from "react";
import { playGiggle } from "../audio/sounds.ts";
import { Dotty, type DottyArms, type DottyMouth } from "./Dotty.tsx";
import { useGaze } from "./gaze.ts";
import { spawnHearts } from "./particles.ts";

export type Cheer = { kind: "stroke" | "fill" | "stamp" | "blocked"; n: number } | null;

const FACE: Record<"stroke" | "fill" | "stamp" | "blocked" | "poke", { arms: DottyArms; mouth: DottyMouth }> = {
  stroke: { arms: "down", mouth: "open" },
  fill: { arms: "up", mouth: "open" },
  stamp: { arms: "up", mouth: "oh" },
  blocked: { arms: "down", mouth: "oh" },
  poke: { arms: "up", mouth: "open" },
};

/** Dotty looks over the edge of the paper, follows the finger with the eyes and is happy about every step. */
export function Companion({ cheer }: { cheer: Cheer }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [now, setNow] = useState<keyof typeof FACE | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useGaze(ref, 140);

  const react = (kind: keyof typeof FACE) => {
    setNow(null);
    requestAnimationFrame(() => setNow(kind));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNow(null), 900);
  };
  useEffect(() => {
    if (!cheer) return;
    react(cheer.kind);
    // Every sixth step gets hearts: often enough to feel seen, rare enough to stay special.
    if (cheer.kind !== "blocked" && cheer.n % 6 === 0 && ref.current) {
      const box = ref.current.getBoundingClientRect();
      spawnHearts(box.left + box.width / 2, box.top + box.height / 2);
    }
  }, [cheer]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const face = now ? FACE[now] : { arms: "down" as const, mouth: "smile" as const };
  return (
    <button
      ref={ref}
      type="button"
      className={`companion${now ? ` is-${now}` : ""}`}
      tabIndex={-1}
      aria-hidden="true"
      onClick={() => {
        playGiggle();
        react("poke");
      }}
    >
      <Dotty showPaper={false} arms={face.arms} mouth={face.mouth} />
    </button>
  );
}
