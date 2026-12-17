import { useRef } from "react";

export type DottyMood = "happy" | "asleep" | "working" | "proud" | "needsHelp";
/** What the arms do. Without this, Dotty has no arms (small heads in buttons). */
export type DottyArms = "down" | "wave" | "up" | "hold";
export type DottyMouth = "smile" | "open" | "oh";

type DottyProps = {
  mood?: DottyMood;
  className?: string;
  showPaper?: boolean;
  bulbColor?: string;
  arms?: DottyArms;
  mouth?: DottyMouth;
};

function Arm({ side }: { side: "l" | "r" }) {
  const d = side === "l" ? "M27 118Q6 124 -4 144" : "M173 118Q194 124 204 144";
  const hand = side === "l" ? -6 : 206;
  return (
    <g className={`arm arm-${side}`} fill="none" strokeLinecap="round">
      <path d={d} stroke="#2B2440" strokeWidth="20" />
      <path d={d} stroke="#4FC3F7" strokeWidth="9" />
      <circle cx={hand} cy="148" r="13" fill="#fff" stroke="#2B2440" strokeWidth="6" />
    </g>
  );
}

/** Mascot inlined so its parts can move; element ids match assets/dotty.svg. The eyes follow --gx / --gy (see gaze.ts). */
export function Dotty({ mood = "happy", className = "", showPaper = true, bulbColor, arms, mouth = "smile" }: DottyProps) {
  const asleep = mood === "asleep";
  const blinkDelay = useRef(`-${(Math.random() * 5).toFixed(2)}s`).current;
  const blinkDuration = useRef(`${(3 + Math.random() * 3).toFixed(2)}s`).current;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 220"
      role="img"
      aria-label="Dotty"
      className={`dotty dotty-${mood}${arms ? ` arms-${arms}` : ""} ${className}`.trim()}
    >
      {showPaper && (
        <g id="shadow">
          <ellipse cx="100" cy="208" rx="66" ry="9" fill="#2B2440" opacity=".16" />
        </g>
      )}
      <g id="body">
        {arms && arms !== "hold" && <Arm side="l" />}
        {arms && arms !== "hold" && <Arm side="r" />}
        <g className="antenna">
          <path id="antenna" d="M100 34V18" stroke="#2B2440" strokeWidth="6" strokeLinecap="round" />
          <circle id="bulb" cx="100" cy="13" r="9" fill={asleep ? "#B9B4C7" : bulbColor ?? "#FF6FB5"} stroke="#2B2440" strokeWidth="5" />
        </g>
        <rect x="24" y="34" width="152" height="138" rx="44" fill="#fff" />
        <path d="M27 112h146v16a44 44 0 0 1-44 44H71a44 44 0 0 1-44-44z" fill="#4FC3F7" />
        <path d="M27 112h146v10H27z" fill="#8ADBFF" />
        <path d="M46 62q6-14 22-17" fill="none" stroke="#DCEFFC" strokeWidth="7" strokeLinecap="round" />
        <rect x="24" y="34" width="152" height="138" rx="44" fill="none" stroke="#2B2440" strokeWidth="7" />
        <g id="cheeks" fill="#FFB0C8">
          <circle cx="48" cy="98" r="10" />
          <circle cx="152" cy="98" r="10" />
        </g>
        <g className="gaze">
          <g id="eyes" fill="#2B2440" style={{ display: asleep ? "none" : undefined, animationDelay: blinkDelay, animationDuration: blinkDuration }}>
            <ellipse cx="72" cy="80" rx="11" ry="14" />
            <ellipse cx="128" cy="80" rx="11" ry="14" />
            <g fill="#fff">
              <circle cx="76" cy="75" r="4.5" />
              <circle cx="132" cy="75" r="4.5" />
              <circle cx="69" cy="86" r="2" />
              <circle cx="125" cy="86" r="2" />
            </g>
          </g>
          <g
            id="eyes-asleep"
            fill="none"
            stroke="#2B2440"
            strokeWidth="6"
            strokeLinecap="round"
            style={{ display: asleep ? undefined : "none" }}
          >
            <path d="M61 82q11 9 22 0M117 82q11 9 22 0" />
          </g>
        </g>
        {mouth === "smile" && <path id="smile" d="M88 96q12 10 24 0" fill="none" stroke="#2B2440" strokeWidth="6" strokeLinecap="round" />}
        {mouth === "open" && (
          <g id="smile">
            <path d="M82 93h36q-2 20-18 20T82 93z" fill="#2B2440" stroke="#2B2440" strokeWidth="5" strokeLinejoin="round" />
            <path d="M91 107q9-7 18 0-4 5-9 5t-9-5z" fill="#FF6FB5" />
          </g>
        )}
        {mouth === "oh" && <ellipse id="smile" cx="100" cy="102" rx="7" ry="8" fill="#2B2440" />}
        <rect id="slot" x="58" y="130" width="84" height="12" rx="6" fill="#2B2440" />
        <g id="feet" fill="#2B2440">
          <rect x="54" y="172" width="26" height="20" rx="10" />
          <rect x="120" y="172" width="26" height="20" rx="10" />
        </g>
      </g>
      {asleep && (
        <g className="dotty-zzz" fill="none" stroke="#2B2440" strokeWidth="4" strokeLinecap="round">
          <path d="M160 22h12l-12 14h12" />
          <path d="M176 4h8l-8 9h8" />
        </g>
      )}
      {showPaper && (
        <g id="paper">
          <path d="M66 136h68v46a8 8 0 0 1-8 8H74a8 8 0 0 1-8-8z" fill="#fff" stroke="#2B2440" strokeWidth="5" />
          <path d="M100 176l-12-12a7 7 0 0 1 12-8 7 7 0 0 1 12 8z" fill="#FF3B4E" />
        </g>
      )}
      {arms === "hold" && (
        <g className="holding">
          <Arm side="l" />
          <Arm side="r" />
        </g>
      )}
    </svg>
  );
}
