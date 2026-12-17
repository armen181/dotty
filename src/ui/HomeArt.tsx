import type { CSSProperties } from "react";

/*
 * Each card shows what happens behind it, so children who cannot read can choose. Motion is in world.css.
 * Every moving part is its own element and only moves by transform or opacity. Moving parts inside one SVG, or drawing a
 * line with stroke-dashoffset, kept a slow phone 80 % busy. This way it is the graphics chip's work.
 */

export function DrawArt() {
  return (
    <span className="art art-draw" aria-hidden="true">
      <span className="tilt">
        <svg className="layer" viewBox="0 0 160 120">
          <rect x="25" y="23" width="120" height="90" rx="12" fill="#2B2440" opacity=".2" />
          <rect x="20" y="16" width="120" height="90" rx="12" fill="#fff" stroke="#2B2440" strokeWidth="5" />
          <path d="M20 34V28a12 12 0 0 1 12-12h96a12 12 0 0 1 12 12v6z" fill="#FF6FB5" stroke="#2B2440" strokeWidth="5" />
          <g strokeWidth="11" strokeLinecap="round">
            <path d="M36 82L53 42" stroke="#FF3B4E" />
            <path d="M53 42L70 82" stroke="#FF8A1F" />
            <path d="M70 82L87 42" stroke="#FFD21F" />
            <path d="M87 42L104 82" stroke="#2FBF4A" />
            <path d="M104 82L121 46" stroke="#2E7BFF" />
          </g>
        </svg>
        <span className="uncover">
          <i />
        </span>
        <svg className="scribbler" viewBox="-30 -74 60 80">
          <g transform="rotate(38)">
            <path d="M-11-20 0 0l11-20z" fill="#FFD9A8" stroke="#2B2440" strokeWidth="4" strokeLinejoin="round" />
            <path d="M-5-10 0 0l5-10z" fill="#2B2440" />
            <rect x="-11" y="-66" width="22" height="46" rx="3" fill="#FF3B4E" stroke="#2B2440" strokeWidth="4" />
            <path d="M-9-34H9M-9-54H9" stroke="#FFB3BA" strokeWidth="4" />
          </g>
        </svg>
      </span>
    </span>
  );
}

export function ColourArt() {
  return (
    <span className="art art-colour" aria-hidden="true">
      <i className="disc" />
      <img className="plain" src="/sketches/1F981.svg" alt="" draggable={false} />
      {/* The window slides down while the picture in it slides up: colour runs over the lion from the top. */}
      <span className="window">
        <img src="/icons/1F981.svg" alt="" draggable={false} />
      </span>
      <img className="bucket" src="/icons/1FAA3.svg" alt="" draggable={false} />
      {["#FF8A1F", "#FFD21F", "#FF3B4E", "#2E7BFF"].map((c, i) => (
        <i key={c} className="drop" style={{ "--c": c, "--i": i } as CSSProperties} />
      ))}
    </span>
  );
}

export function CameraArt() {
  return (
    <span className="art art-camera" aria-hidden="true">
      <svg className="layer snapshot" viewBox="0 0 160 120">
        <rect x="52" y="50" width="56" height="62" rx="6" fill="#fff" stroke="#2B2440" strokeWidth="5" />
        <rect x="60" y="58" width="40" height="36" fill="#8ADBFF" />
        <circle cx="80" cy="76" r="13" fill="#FFD21F" stroke="#2B2440" strokeWidth="4" />
        <path d="M74 79q6 6 12 0M75 73v1M85 73v1" fill="none" stroke="#2B2440" strokeWidth="3.500" strokeLinecap="round" />
      </svg>
      <svg className="layer camera-body" viewBox="0 0 160 120">
        <rect x="58" y="12" width="30" height="16" rx="5" fill="#FFD21F" stroke="#2B2440" strokeWidth="5" />
        <rect x="22" y="22" width="116" height="66" rx="16" fill="#fff" />
        <path d="M22 54h116v18a16 16 0 0 1-16 16H38a16 16 0 0 1-16-16z" fill="#7C5CFF" />
        <rect x="22" y="22" width="116" height="66" rx="16" fill="none" stroke="#2B2440" strokeWidth="5" />
        <circle cx="80" cy="56" r="25" fill="#fff" stroke="#2B2440" strokeWidth="5" />
        <circle cx="80" cy="56" r="15" fill="#2B2440" />
        <circle cx="86" cy="50" r="5" fill="#fff" />
        <circle cx="124" cy="37" r="5" fill="#FF3B4E" />
      </svg>
      <svg className="flash" viewBox="-8 -6 92 78">
        <path d="M34 2l5 15 15-5-9 13 13 9-16 1 1 16-11-12-11 12 1-16-16-1 13-9-9-13 15 5z" fill="#FFF3B0" stroke="#2B2440" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
