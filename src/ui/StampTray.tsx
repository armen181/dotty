import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { PHRASES, type Lang } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import type { Sketch } from "../app/sketches.ts";
import {
  CATEGORY_LOOK,
  letters,
  loadSketchImage,
  loadSketches,
  makeLetterSticker,
  numbers,
  orderedCategories,
  type Category,
} from "../app/sketches.ts";

type Tab = Category | "letters" | "numbers";

type StampTrayProps = {
  lang: Lang;
  size: 0 | 1 | 2;
  onChooseSticker: (sticker: CanvasImageSource, name: string) => void;
  onChooseSize: (size: 0 | 1 | 2) => void;
};



export function StampTray({ lang, size, onChooseSticker, onChooseSize }: StampTrayProps) {
  const categories = useMemo(() => orderedCategories(), []);
  const [tab, setTab] = useState<Tab>(categories[0]);
  const [sketches, setSketches] = useState<Sketch[]>([]);

  useEffect(() => {
    void loadSketches().then(setSketches);
  }, []);

  const inTab = sketches.filter((s) => s.category === tab);
  const chars = tab === "letters" ? letters(lang) : tab === "numbers" ? numbers() : [];

  const chooseSketch = async (sketch: Sketch) => {
    const img = await loadSketchImage(sketch.file);
    onChooseSticker(img, sketch.id);
  };

  const chooseChar = async (char: string) => {
    if (tab === "letters") speak(char, lang, { recordingOnly: true });
    const sticker = await makeLetterSticker(char);
    onChooseSticker(sticker, char);
  };

  const tabLabel = (t: Tab) => {
    if (t === "letters") return PHRASES.letters[lang];
    if (t === "numbers") return PHRASES.numbers[lang];
    return PHRASES[t][lang];
  };

  return (
    <div className="tray stamp-tray" role="dialog" aria-label={PHRASES.stickers[lang]}>
      <div className="stamp-tabs" role="tablist" aria-label={PHRASES.stickers[lang]}>
        {categories.map((c) => {
          return (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={tab === c}
              aria-label={tabLabel(c)}
              title={tabLabel(c)}
              className={`stamp-tab${tab === c ? " on" : ""}`}
              style={{ "--c": CATEGORY_LOOK[c].colour } as CSSProperties}
              onClick={() => {
                setTab(c);
                speak(c, lang);
              }}
            >
              <img src={`/world/${CATEGORY_LOOK[c].icon}.svg`} alt="" draggable={false} />
            </button>
          );
        })}
        {(["letters", "numbers"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-label={tabLabel(t)}
            title={tabLabel(t)}
            className={`stamp-tab${tab === t ? " on" : ""}`}
            onClick={() => {
              setTab(t);
              speak(t, lang);
            }}
          >
            <span aria-hidden="true">{t === "letters" ? "A" : "1"}</span>
          </button>
        ))}
      </div>

      <div className="stamp-grid" key={tab}>
        {tab === "letters" || tab === "numbers"
          ? chars.map((ch) => (
              <button
                key={ch}
                type="button"
                className="stamp-choice letter-choice"
                aria-label={ch}
                onClick={() => void chooseChar(ch)}
              >
                <span>{ch}</span>
              </button>
            ))
          : inTab.map((s, i) => (
              <button
                key={s.id}
                type="button"
                className="stamp-choice"
                aria-label={`${tabLabel(tab)} ${i + 1}`}
                data-sketch={s.id}
                onClick={() => void chooseSketch(s)}
              >
                <img src={`/sketches/${s.file}`} alt="" draggable={false} />
              </button>
            ))}
      </div>

      <div className="tray-row">
        {(["small", "medium", "large"] as const).map((k, i) => (
          <button
            key={k}
            type="button"
            className={`size-choice${size === i ? " on" : ""}`}
            aria-label={`${PHRASES[k][lang]} ${PHRASES.stickers[lang]}`}
            aria-pressed={size === i}
            onClick={() => onChooseSize(i as 0 | 1 | 2)}
          >
            <i style={{ width: [10, 18, 28][i], height: [10, 18, 28][i] } as CSSProperties} />
          </button>
        ))}
      </div>
    </div>
  );
}
