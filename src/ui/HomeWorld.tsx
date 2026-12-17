import type { CSSProperties, ReactNode } from "react";
import type { DayPart, Season } from "../app/world.ts";

const at = (style: Record<string, string | number>) => style as CSSProperties;

function Cloud({ className, face = false }: { className: string; face?: boolean }) {
  return (
    <svg className={`cloud ${className}`} viewBox="0 0 150 80" aria-hidden="true">
      <path d="M30 74a24 24 0 0 1-3-47 34 34 0 0 1 62-11 26 26 0 0 1 37 19 20 20 0 0 1-4 39z" fill="#fff" />
      <path d="M30 74a24 24 0 0 1-22-16 24 24 0 0 0 22 8h92a20 20 0 0 0 18-12 20 20 0 0 1-18 20z" fill="var(--cloud-shade)" />
      {face && (
        <g className="cloud-face" fill="none" stroke="#2B2440" strokeWidth="4" strokeLinecap="round">
          <path d="M58 44v4M86 44v4M66 54q6 6 12 0" />
          <path d="M48 55h5M91 55h5" stroke="#FF9FCB" strokeWidth="6" />
        </g>
      )}
    </svg>
  );
}

const FALLING: Record<Season, ReactNode> = {
  winter: <circle cx="10" cy="10" r="7" fill="#fff" />,
  spring: <path d="M10 2c7 4 7 12 0 16-7-4-7-12 0-16z" fill="#FF9FCB" />,
  summer: null,
  autumn: <path d="M10 1c8 5 8 12 0 18C2 13 2 6 10 1z" fill="#FF8A1F" />,
};

const TREES: Record<Season, string[]> = {
  winter: ["1F384", "1F332", "26C4"],
  spring: ["1F333", "1F338", "1F337"],
  summer: ["1F333", "1F33B", "1F33B"],
  autumn: ["1F333", "1F344", "1F344"],
};

/** Sky, weather and hills behind the home screen. Changes with the hour and the season. */
export function HomeSky({ part, season }: { part: DayPart; season: Season }) {
  return (
    <div className="sky" aria-hidden="true">
      <i className="halo" />
      <i className="halo h2" />
      {part === "night" ? (
        <>
          {Array.from({ length: 16 }, (_, i) => (
            <i
              key={i}
              className="twinkle"
              style={at({ left: `${(i * 37 + 7) % 97}%`, top: `${(i * 23 + 4) % 46}%`, "--i": i, "--s": `${8 + ((i * 5) % 9)}px` })}
            />
          ))}
          <i className="shooting" />
          <img className="sun moon" src="/world/1F31D.svg" alt="" />
        </>
      ) : (
        <>
          <svg className="rainbow" viewBox="0 0 400 210">
            {["#FF6B5E", "#FFA63D", "#FFE14A", "#5FD97A", "#5AA9FF", "#B07CFF"].map((c, i) => (
              <circle key={c} cx="200" cy="210" r={190 - i * 13} fill="none" stroke={c} strokeWidth="13.500" pathLength="1" style={at({ "--i": i })} />
            ))}
          </svg>
          <svg className="rays" viewBox="-100 -100 200 200">
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d="M-9-52 0-96 9-52z" fill="#FFE98A" transform={`rotate(${i * 30})`} />
            ))}
          </svg>
          <img className="sun" src="/world/1F31E.svg" alt="" />
        </>
      )}
      <Cloud className="c1" face />
      <Cloud className="c2" />
      <Cloud className="c3" />
      {FALLING[season] &&
        Array.from({ length: 14 }, (_, i) => (
          <svg
            key={i}
            className="falling"
            viewBox="0 0 20 20"
            style={at({ left: `${(i * 29 + 3) % 100}%`, "--i": i, "--s": `${9 + ((i * 7) % 11)}px`, "--t": `${7 + ((i * 3) % 6)}s` })}
          >
            {FALLING[season]}
          </svg>
        ))}
    </div>
  );
}

export function HomeHills({ season }: { season: Season }) {
  const [a, b, c] = TREES[season];
  return (
    <div className="ground" aria-hidden="true">
      <svg className="hills back" viewBox="0 0 400 100" preserveAspectRatio="none">
        <path d="M0 60Q70-10 160 46T330 22q44 0 70 30v60H0z" fill="var(--hill-1)" />
      </svg>
      <img className="plant p1" src={`/world/${a}.svg`} alt="" />
      <img className="plant p2" src={`/world/${a}.svg`} alt="" />
      <svg className="hills mid" viewBox="0 0 400 100" preserveAspectRatio="none">
        <path d="M0 24Q90 4 190 46T400 14v100H0z" fill="var(--hill-2)" />
      </svg>
      <img className="plant p3" src={`/world/${b}.svg`} alt="" />
      <img className="plant p4" src={`/world/${c}.svg`} alt="" />
      <i className="grass" />
    </div>
  );
}
