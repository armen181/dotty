import type { CSSProperties } from "react";
import type { Ink } from "../core/inks.ts";

type CrayonProps = {
  ink: Ink;
  label: string;
  selected?: boolean;
  onSelect: (ink: Ink) => void;
};

/** A wax crayon with a face. The chosen one is awake and stands up, the others doze in the box. */
export function Crayon({ ink, label, selected = false, onSelect }: CrayonProps) {
  return (
    <button
      type="button"
      className={`crayon${selected ? " on" : ""}`}
      style={{ "--c": ink.hex, "--i": ink.id } as CSSProperties}
      aria-label={label}
      title={label}
      aria-pressed={selected}
      onClick={() => onSelect(ink)}
    >
      <i>
        <svg viewBox="0 0 48 96" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
          <path className="wax" d="M17 13q0-6 4-10 3-3 6 0 4 4 4 10l4 7H13z" />
          <path className="wax" d="M8 19h32q4 0 4 4v80H4V23q0-4 4-4z" />
          <path className="band" d="M4 53h40" />
          {ink.id === 1 && <path d="M6 26h36v24H6z" fill="#5B5177" />}
          <path className="shine" d="M11 27v22" />
          <g className="face">
            {selected ? (
              <>
                <circle cx="17" cy="33" r="3.800" />
                <circle cx="32" cy="33" r="3.800" />
                <path d="M18 41q6.500 7 13 0" />
              </>
            ) : (
              <path d="M13 34q4 4 8 0M28 34q4 4 8 0M21 41q3.500 3 7 0" />
            )}
          </g>
        </svg>
      </i>
    </button>
  );
}
