import { useEffect, useRef } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from "react";
import { INKS, INK_BY_ID } from "../core/inks.ts";
import { PHRASES, type Lang, type PhraseKey } from "../core/phrases.ts";
import { FONT_STACKS, TEXT_FONTS, TEXT_MAX, textWeight, type TextBox, type TextFont } from "../core/textLayout.ts";

type Props = {
  /** Stays mounted while the Words tool is on, so the textarea can take focus inside the tap (iPhone keyboards need that). */
  open: boolean;
  box: TextBox | null;
  lang: Lang;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (box: TextBox) => void;
  onDone: () => void;
};

const FONT_NAMES: Record<TextFont, PhraseKey> = {
  round: "fontRound",
  classic: "fontClassic",
  pixel: "fontPixel",
  hand: "fontHand",
  bubbles: "fontBubbles",
};
const SIZE_NAMES: PhraseKey[] = ["tiny", "small", "medium", "large", "huge"];
const SAMPLE: Record<Lang, string> = { en: "Aa", de: "Aa", ru: "Аа", hy: "Աա" };
/** These have no Armenian letters: their sample stays Latin, a hint that they are for English or Russian words. */
const LATIN_ONLY: readonly TextFont[] = ["hand", "bubbles"];

export function TextEditor({ open, box, lang, textareaRef, onChange, onDone }: Props) {
  const layerRef = useRef<HTMLDivElement>(null);
  const t = (key: PhraseKey) => PHRASES[key][lang];
  const tab = open ? 0 : -1;

  // The panel lives in the part of the screen the keyboard leaves free.
  useEffect(() => {
    const vv = window.visualViewport;
    const layer = layerRef.current;
    if (!open || !vv || !layer) return;
    const fit = () => {
      layer.style.top = `${vv.offsetTop}px`;
      layer.style.height = `${vv.height}px`;
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
      layer.style.top = "";
      layer.style.height = "";
    };
  }, [open]);

  const change = (patch: Partial<TextBox>) => {
    if (box) onChange({ ...box, ...patch });
    // Keep the keyboard up while choosing a style.
    textareaRef.current?.focus({ preventScroll: true });
  };
  const look = box
    ? ({
        fontFamily: FONT_STACKS[box.font],
        fontWeight: textWeight(box),
        fontStyle: box.italic ? "italic" : "normal",
        color: INK_BY_ID.get(box.ink)?.hex,
      } as CSSProperties)
    : undefined;
  const choice = (on: boolean, label: string) => ({
    type: "button" as const,
    "aria-label": label,
    title: label,
    "aria-pressed": on,
    tabIndex: tab,
    // A tap on a choice must not take the focus away from the typing field (the keyboard would drop).
    onPointerDown: (e: ReactPointerEvent) => e.preventDefault(),
  });

  return (
    <div ref={layerRef} className={`text-editor-layer${open ? " open" : ""}`} aria-hidden={!open}>
      <div className="text-backdrop" onClick={onDone} />
      <div className="text-editor" role="dialog" aria-label={t("text")}>
        <div className="text-top">
          <textarea
            ref={textareaRef}
            className="text-input"
            aria-label={t("typeHere")}
            placeholder={t("typeHere")}
            maxLength={TEXT_MAX}
            rows={2}
            tabIndex={tab}
            value={box?.text ?? ""}
            style={look}
            onChange={(e) => box && onChange({ ...box, text: e.target.value.slice(0, TEXT_MAX) })}
          />
          <button type="button" className="btn go text-done" aria-label={t("textDone")} title={t("textDone")} tabIndex={tab} onClick={onDone}>
            <img src="icons/2705.svg" alt="" draggable={false} />
          </button>
        </div>
        <div className="text-row">
          {TEXT_FONTS.map((font) => (
            <button
              key={font}
              className={`text-choice text-font${box?.font === font ? " on" : ""}`}
              style={{ fontFamily: FONT_STACKS[font], fontWeight: textWeight({ font, bold: false }) }}
              {...choice(box?.font === font, t(FONT_NAMES[font]))}
              onClick={() => change({ font })}
            >
              {lang === "hy" && LATIN_ONLY.includes(font) ? "Aa" : SAMPLE[lang]}
            </button>
          ))}
        </div>
        <div className="text-row">
          {SIZE_NAMES.map((key, i) => (
            <button
              key={key}
              className={`text-choice text-size${box?.size === i ? " on" : ""}`}
              {...choice(box?.size === i, t(key))}
              onClick={() => change({ size: i as TextBox["size"] })}
            >
              <span style={{ fontSize: 13 + i * 5 }}>A</span>
            </button>
          ))}
          <button className={`text-choice text-bold${box?.bold ? " on" : ""}`} {...choice(!!box?.bold, t("bold"))} onClick={() => change({ bold: !box?.bold })}>
            B
          </button>
          <button className={`text-choice text-italic${box?.italic ? " on" : ""}`} {...choice(!!box?.italic, t("italic"))} onClick={() => change({ italic: !box?.italic })}>
            I
          </button>
        </div>
        <div className="text-row text-inks">
          {INKS.map((k) => (
            <button
              key={k.id}
              className={`text-ink${box?.ink === k.id ? " on" : ""}`}
              style={{ "--c": k.hex } as CSSProperties}
              {...choice(box?.ink === k.id, t(k.key as PhraseKey))}
              onClick={() => change({ ink: k.id })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
