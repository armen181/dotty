import { useRef } from "react";

export type DottyMood = "happy" | "asleep" | "working" | "proud" | "needsHelp";

type DottyProps = {
  mood?: DottyMood;
  className?: string;
  showPaper?: boolean;
  bulbColor?: string;
};

/** Mascot inlined so its parts can move; element ids match assets/dotty.svg. */
export function Dotty({ mood = "happy", className = "", showPaper = true, bulbColor }: DottyProps) {
  const asleep = mood === "asleep";
  const blinkDelay = useRef(`-${(Math.random() * 5).toFixed(2)}s`).current;
  const blinkDuration = useRef(`${(3 + Math.random() * 3).toFixed(2)}s`).current;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 200 220"
      role="img"
      aria-label="Dotty the printer"
      className={`dotty dotty-${mood} ${className}`.trim()}
    >
      {showPaper && (
        <g id="shadow">
          <ellipse cx="100" cy="208" rx="66" ry="9" fill="#2B2440" opacity=".16" />
        </g>
      )}
      <g id="body">
        <path id="antenna" d="M100 34V18" stroke="#2B2440" strokeWidth="6" strokeLinecap="round" />
        <circle id="bulb" cx="100" cy="13" r="9" fill={asleep ? "#B9B4C7" : bulbColor ?? "#FF6FB5"} stroke="#2B2440" strokeWidth="5" />
        <rect x="24" y="34" width="152" height="138" rx="44" fill="#fff" stroke="#2B2440" strokeWidth="7" />
        <path d="M27 112h146v16a44 44 0 0 1-44 44H71a44 44 0 0 1-44-44z" fill="#4FC3F7" />
        <rect x="24" y="34" width="152" height="138" rx="44" fill="none" stroke="#2B2440" strokeWidth="7" />
        <g id="cheeks" fill="#FFB0C8">
          <circle cx="50" cy="97" r="9" />
          <circle cx="150" cy="97" r="9" />
        </g>
        <g id="eyes" fill="#2B2440" style={{ display: asleep ? "none" : undefined, animationDelay: blinkDelay, animationDuration: blinkDuration }}>
          <ellipse cx="72" cy="80" rx="10" ry="13" />
          <ellipse cx="128" cy="80" rx="10" ry="13" />
          <g fill="#fff">
            <circle cx="76" cy="75" r="4" />
            <circle cx="132" cy="75" r="4" />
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
        <path id="smile" d="M88 96q12 10 24 0" fill="none" stroke="#2B2440" strokeWidth="6" strokeLinecap="round" />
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
    </svg>
  );
}
