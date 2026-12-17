import { useEffect, useMemo, useState } from "react";
import { INKS } from "../core/inks.ts";
import { PHRASES } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import { go } from "../app/nav.ts";
import { createPicture } from "../app/picture.ts";
import {
  loadSketches,
  orderedCategories,
  placeSketch,
  type Category,
  type Sketch,
} from "../app/sketches.ts";
import { useApp } from "../app/store.ts";
import { Btn } from "../ui/Btn.tsx";

export function Sketches() {
  const setPicture = useApp((s) => s.setPicture);
  const lang = useApp((s) => s.lang);
  const categories = useMemo(() => orderedCategories(), []);
  const [sketches, setSketches] = useState<Sketch[] | null>(null);
  const [category, setCategory] = useState<Category>(categories[0]);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    void loadSketches().then(setSketches);
  }, []);

  const openSketch = async (sketch: Sketch) => {
    if (opening) return;
    setOpening(true);
    try {
      const picture = createPicture(useApp.getState().label);
      await placeSketch(picture.lines, sketch);
      picture.engine.ink = INKS[2];
      picture.engine.tool = "fill";
      setPicture(picture);
      go("draw");
    } finally {
      setOpening(false);
    }
  };

  const openRandom = () => {
    const list = (sketches ?? []).filter((s) => s.category === category);
    if (!list.length) return;
    speak("surprise", lang);
    void openSketch(list[Math.floor(Math.random() * list.length)]);
  };

  const list = (sketches ?? []).filter((s) => s.category === category);

  return (
    <main className="screen sketches" data-screen="sketches">
      <div className="sketch-top">
        <Btn icon="21A9" label={PHRASES.goBack[lang]} onClick={() => go("home")} />
        <div className="cat-row" role="tablist" aria-label={PHRASES.colourIn[lang]}>
          {categories.map((c) => {
            const first = sketches?.find((s) => s.category === c);
            return (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={category === c}
                aria-label={PHRASES[c][lang]}
                data-category={c}
                className={`cat${category === c ? " on" : ""}`}
                onClick={() => {
                  setCategory(c);
                  speak(c, lang);
                }}
              >
                {first ? <img src={`/sketches/${first.file}`} alt="" draggable={false} /> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sketch-grid" key={category}>
        <button type="button" className="sketch-tile surprise" aria-label={PHRASES.surprise[lang]} onClick={openRandom}>
          <img src="/icons/1F3B2.svg" alt="" draggable={false} />
        </button>
        {list.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className="sketch-tile"
            aria-label={`${PHRASES[category][lang]} ${i + 1}`}
            data-sketch={s.id}
            disabled={opening}
            onClick={() => void openSketch(s)}
          >
            <img src={`/sketches/${s.file}`} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </main>
  );
}
