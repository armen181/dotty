import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { PHRASES } from "../core/phrases.ts";
import { speak } from "../audio/voice.ts";
import { go } from "../app/nav.ts";
import {
  loadSketches,
  orderedCategories,
  CATEGORY_LOOK,
  openSketch,
  sketchUrl,
  type Category,
  type Sketch,
} from "../app/sketches.ts";
import { useApp } from "../app/store.ts";
import { colouredSketches } from "../storage/pictures.ts";
import { Btn } from "../ui/Btn.tsx";
import { BackIcon } from "../ui/BackIcon.tsx";

export function Sketches() {
  const lang = useApp((s) => s.lang);
  const categories = useMemo(() => orderedCategories(), []);
  const [sketches, setSketches] = useState<Sketch[] | null>(null);
  const [category, setCategory] = useState<Category>(categories[0]);
  const [opening, setOpening] = useState(false);

  /** Sketches this child has already coloured, shown in the child's own colours. */
  const [own, setOwn] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let urls: string[] = [];
    let alive = true;
    void colouredSketches().then((blobs) => {
      if (!alive) return;
      const map = new Map([...blobs].map(([id, blob]) => [id, URL.createObjectURL(blob)]));
      urls = [...map.values()];
      setOwn(map);
    });
    return () => {
      alive = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    void loadSketches().then(setSketches);
  }, []);

  const open = async (sketch: Sketch) => {
    if (opening) return;
    setOpening(true);
    try {
      await openSketch(sketch);
    } finally {
      setOpening(false);
    }
  };

  const openRandom = () => {
    const list = (sketches ?? []).filter((s) => s.category === category);
    if (!list.length) return;
    speak("surprise", lang);
    void open(list[Math.floor(Math.random() * list.length)]);
  };

  const list = (sketches ?? []).filter((s) => s.category === category);

  return (
    <main className="screen sketches" data-screen="sketches">
      <div className="sketch-top">
        <Btn label={PHRASES.goBack[lang]} onClick={() => go("home")}>
          <BackIcon />
        </Btn>
        <div className="cat-row" role="tablist" aria-label={PHRASES.colourIn[lang]}>
          {categories.map((c) => {
            const all = sketches?.filter((s) => s.category === c) ?? [];
            const done = all.filter((s) => own.has(s.id)).length;
            return (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={category === c}
                aria-label={PHRASES[c][lang]}
                data-category={c}
                className={`cat${category === c ? " on" : ""}`}
                style={{ "--c": CATEGORY_LOOK[c].colour } as CSSProperties}
                onClick={() => {
                  setCategory(c);
                  speak(c, lang);
                }}
              >
                <img src={`world/${CATEGORY_LOOK[c].icon}.svg`} alt="" draggable={false} />
                {done > 0 && (
                  <span className="cat-done" aria-hidden="true">
                    <i style={{ width: `${(done / all.length) * 100}%` }} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sketch-grid" key={category}>
        <button type="button" className="sketch-tile surprise" aria-label={PHRASES.surprise[lang]} onClick={openRandom}>
          <img src="icons/1F3B2.svg" alt="" draggable={false} />
        </button>
        {list.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={`sketch-tile${own.has(s.id) ? " done" : ""}`}
            style={{ "--i": i } as CSSProperties}
            aria-label={`${PHRASES[category][lang]} ${i + 1}`}
            data-sketch={s.id}
            disabled={opening}
            onClick={() => void open(s)}
          >
            {own.has(s.id) ? (
              <>
                <img className="own" src={own.get(s.id)} alt="" draggable={false} />
                <img className="medal" src="icons/2B50.svg" alt="" draggable={false} />
              </>
            ) : (
              <img src={sketchUrl(s.file)} alt="" draggable={false} />
            )}
          </button>
        ))}
      </div>
    </main>
  );
}
