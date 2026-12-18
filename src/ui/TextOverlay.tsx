import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { playBack } from "../audio/sounds.ts";
import { INK_BY_ID } from "../core/inks.ts";
import type { Picture } from "../app/picture.ts";
import { commitText, keepOnPage, measureBox, setTextLive } from "../app/texts.ts";
import type { TextBox } from "../core/textLayout.ts";
import { PHRASES, type Lang } from "../core/phrases.ts";
import { spawnStampRing } from "./particles.ts";

/** A move shorter than this (screen px) is a tap. */
const TAP_SLOP = 8;
/** Delete button and resize handle, screen px. */
const HANDLE = 48;
/** Room around a frame that still grabs it, screen px; more for small frames, so every box is at least 48 px to grab. */
const GRAB = 12;
const MIN_GRAB_SIZE = 48;
/** The grab area starts inside the frame's border (3 px at most), hence the extra 3. */
const grabFor = (size: number) => `${Math.max(GRAB, (MIN_GRAB_SIZE - size) / 2 + 3)}px`;

type Props = {
  picture: Picture;
  lang: Lang;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Runs inside the click, so the keyboard may open. */
  onOpen: (id: string) => void;
  /** Page pixels of a tap on empty paper. Runs inside the click, so the keyboard may open. */
  onEmptyTap: (at: { x: number; y: number }) => void;
  /** True while a finger moves or resizes a box: undo waits until it is let go. */
  onGesture: (active: boolean) => void;
};

type Gesture = { id: number; kind: "move" | "resize"; box: TextBox; x: number; y: number; moved: boolean; now: TextBox };

const heightOf = (box: TextBox) => Math.max(measureBox(box).height, measureBox({ ...box, text: "A" }).height);

/** Lies exactly over the page while the Words tool is on. Taps here never reach the drawing engine. */
export function TextOverlay({ picture, lang, selected, onSelect, onOpen, onEmptyTap, onGesture }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const gesture = useRef<Gesture | null>(null);
  /** The last pointer-down hit a box or a handle; the click after it is not a tap on empty paper. */
  const tapStart = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const t = (key: keyof typeof PHRASES) => PHRASES[key][lang];

  useLayoutEffect(() => {
    const el = ref.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => () => onGesture(false), [onGesture]);

  const scale = size.w / picture.width;
  const toPage = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * picture.width, y: ((clientY - r.top) / r.height) * picture.height };
  };

  const begin = (e: ReactPointerEvent, box: TextBox, kind: Gesture["kind"]) => {
    e.stopPropagation();
    if (gesture.current) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    gesture.current = { id: e.pointerId, kind, box, x: e.clientX, y: e.clientY, moved: false, now: box };
    onGesture(true);
  };
  const follow = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) <= TAP_SLOP) return;
    if (!g.moved) {
      g.moved = true;
      if (selected !== g.box.id) onSelect(g.box.id);
    }
    const moved: TextBox =
      g.kind === "move"
        ? { ...g.box, x: g.box.x + dx / scale, y: g.box.y + dy / scale }
        : { ...g.box, width: g.box.width + dx / scale };
    g.now = keepOnPage(picture, moved, heightOf(moved));
    setTextLive(picture, g.now);
    redraw();
  };
  const end = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    gesture.current = null;
    onGesture(false);
    tapStart.current = { x: e.clientX, y: e.clientY, moved: g.moved };
    if (g.moved) commitText(picture, g.box, g.now);
  };

  const remove = (box: TextBox, x: number, y: number) => {
    commitText(picture, box, null);
    spawnStampRing(x, y, INK_BY_ID.get(box.ink)?.hex ?? "#2B2440");
    playBack();
    onSelect(null);
  };

  const chosen = picture.texts.find((b) => b.id === selected);
  const frames = picture.texts.map((box) => {
    const h = heightOf(box);
    return { box, x: box.x * scale, y: box.y * scale, w: box.width * scale, h: h * scale };
  });
  /** Handles sit on the right corners of the frame, pulled inside the page so they are always whole and on screen. */
  const handles = (() => {
    const f = frames.find((fr) => fr.box.id === chosen?.id);
    if (!f) return null;
    const clamp = (v: number, max: number) => Math.min(max - HANDLE / 2, Math.max(HANDLE / 2, v));
    const x = clamp(f.x + f.w, size.w);
    let del = clamp(f.y, size.h), res = clamp(f.y + f.h, size.h);
    if (res - del < HANDLE + 4) {
      del = clamp(res - HANDLE - 4, size.h);
      res = clamp(del + HANDLE + 4, size.h);
    }
    return { box: f.box, x, del, res };
  })();
  const at = (x: number, y: number) => ({ left: x - HANDLE / 2, top: y - HANDLE / 2, width: HANDLE, height: HANDLE }) as CSSProperties;

  return (
    <div
      ref={ref}
      className="text-overlay"
      onPointerDown={(e) => (tapStart.current = { x: e.clientX, y: e.clientY, moved: false })}
      onPointerMove={(e) => {
        follow(e);
        const s = tapStart.current;
        if (s && !gesture.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) > TAP_SLOP) s.moved = true;
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={(e) => {
        const s = tapStart.current;
        tapStart.current = null;
        if (!s?.moved) onEmptyTap(toPage(e.clientX, e.clientY));
      }}
    >
      {frames.map((f) => (
        <div
          key={f.box.id}
          className={`text-box${f.box.id === selected ? " on" : ""}`}
          style={{ left: f.x, top: f.y, width: f.w, height: f.h, "--gx": grabFor(f.w), "--gy": grabFor(f.h) } as CSSProperties}
          onPointerDown={(e) => begin(e, f.box, "move")}
          onClick={(e) => {
            e.stopPropagation();
            const s = tapStart.current;
            tapStart.current = null;
            if (s?.moved) return;
            if (f.box.id === selected) onOpen(f.box.id);
            else onSelect(f.box.id);
          }}
        />
      ))}
      {handles && (
        <>
          <button
            type="button"
            className="text-handle text-del"
            aria-label={t("deleteText")}
            title={t("deleteText")}
            style={at(handles.x, handles.del)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              tapStart.current = null;
              remove(handles.box, e.clientX, e.clientY);
            }}
          >
            <img src="icons/1F5D1.svg" alt="" draggable={false} />
          </button>
          <button
            type="button"
            className="text-handle text-resize"
            aria-label={t("resizeText")}
            title={t("resizeText")}
            style={at(handles.x, handles.res)}
            onPointerDown={(e) => begin(e, handles.box, "resize")}
            onClick={(e) => {
              e.stopPropagation();
              tapStart.current = null;
            }}
          >
            <img src="icons/2194.svg" alt="" draggable={false} />
          </button>
        </>
      )}
    </div>
  );
}
