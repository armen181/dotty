import { useRef } from "react";
import type { Picture } from "../app/picture.ts";

/** A move shorter than this (screen px) is a tap. */
const TAP_SLOP = 8;

type Props = {
  picture: Picture;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  /** Page pixels of a tap on empty paper. Runs inside the click, so the keyboard may open. */
  onEmptyTap: (at: { x: number; y: number }) => void;
};

/** Lies exactly over the page while the Words tool is on. Taps here never reach the drawing engine. */
export function TextOverlay({ picture, onEmptyTap }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const toPage = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * picture.width, y: ((clientY - r.top) / r.height) * picture.height };
  };

  return (
    <div
      ref={ref}
      className="text-overlay"
      onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY, moved: false })}
      onPointerMove={(e) => {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > TAP_SLOP) s.moved = true;
      }}
      onClick={(e) => {
        const moved = start.current?.moved;
        start.current = null;
        if (!moved) onEmptyTap(toPage(e.clientX, e.clientY));
      }}
    />
  );
}
