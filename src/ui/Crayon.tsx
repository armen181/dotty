import type { CSSProperties } from "react";
import type { Ink } from "../core/inks.ts";

type CrayonProps = {
  ink: Ink;
  label: string;
  selected?: boolean;
  onSelect: (ink: Ink) => void;
};

export function Crayon({ ink, label, selected = false, onSelect }: CrayonProps) {
  return (
    <button
      type="button"
      className={`crayon${selected ? " on" : ""}`}
      style={{ "--c": ink.hex } as CSSProperties}
      aria-label={label}
      title={label}
      aria-pressed={selected}
      onClick={() => onSelect(ink)}
    >
      <i />
    </button>
  );
}
