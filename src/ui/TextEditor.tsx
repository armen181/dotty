import type { CSSProperties, RefObject } from "react";
import { INK_BY_ID } from "../core/inks.ts";
import { PHRASES, type Lang } from "../core/phrases.ts";
import { FONT_STACKS, TEXT_MAX, type TextBox } from "../core/textLayout.ts";

type Props = {
  /** Stays mounted while the Words tool is on, so the textarea can take focus inside the tap (iPhone keyboards need that). */
  open: boolean;
  box: TextBox | null;
  lang: Lang;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (box: TextBox) => void;
  onDone: () => void;
};

export function TextEditor({ open, box, lang, textareaRef, onChange, onDone }: Props) {
  const t = (key: keyof typeof PHRASES) => PHRASES[key][lang];
  const look = box
    ? ({
        fontFamily: FONT_STACKS[box.font],
        fontWeight: box.bold ? 800 : 500,
        fontStyle: box.italic ? "italic" : "normal",
        color: INK_BY_ID.get(box.ink)?.hex,
      } as CSSProperties)
    : undefined;
  return (
    <div className={`text-editor-layer${open ? " open" : ""}`} aria-hidden={!open}>
      <div className="text-backdrop" onClick={onDone} />
      <div className="text-editor" role="dialog" aria-label={t("text")}>
        <textarea
          ref={textareaRef}
          className="text-input"
          aria-label={t("typeHere")}
          placeholder={t("typeHere")}
          maxLength={TEXT_MAX}
          rows={2}
          tabIndex={open ? 0 : -1}
          value={box?.text ?? ""}
          style={look}
          onChange={(e) => box && onChange({ ...box, text: e.target.value.slice(0, TEXT_MAX) })}
        />
        <div className="text-row end">
          <button type="button" className="btn go text-done" aria-label={t("textDone")} title={t("textDone")} tabIndex={open ? 0 : -1} onClick={onDone}>
            <img src="icons/2705.svg" alt="" draggable={false} />
          </button>
        </div>
      </div>
    </div>
  );
}
