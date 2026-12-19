import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { PHRASES } from "../core/phrases.ts";
import { playCrumple } from "../audio/sounds.ts";
import { speak } from "../audio/voice.ts";
import { go, useCloser, useScreenBack } from "../app/nav.ts";
import { createPicture } from "../app/picture.ts";
import { useApp } from "../app/store.ts";
import {
  MAX_PICTURES,
  deletePicture,
  listPictures,
  loadPicture,
  type SavedPicture,
} from "../storage/pictures.ts";
import { Btn } from "../ui/Btn.tsx";
import { Dotty } from "../ui/Dotty.tsx";

function tiltFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 401) - 200) / 100;
}

function HeartIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M24 41S7 30 7 17.5C7 11.7 11.5 8 16.5 8c3.2 0 6 1.6 7.5 4 1.5-2.4 4.3-4 7.5-4C36.5 8 41 11.7 41 17.5 41 30 24 41 24 41z"
        fill="#FF3B4E"
        stroke="#2B2440"
        strokeWidth="4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EmptyPicture() {
  return (
    <svg className="empty-frame" viewBox="0 0 220 150" aria-hidden="true">
      <rect x="20" y="20" width="180" height="110" rx="18" fill="#fff" stroke="#2B2440" strokeWidth="8" />
      <path d="M52 96l30-28 24 22 22-18 38 34" fill="none" stroke="#C9C2DD" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="82" cy="58" r="10" fill="#FFD21F" stroke="#2B2440" strokeWidth="4" />
    </svg>
  );
}

function ThumbCard({
  record,
  index,
  throwMode,
  opening,
  throwingId,
  label,
  onOpen,
  onAskThrow,
}: {
  record: SavedPicture;
  index: number;
  throwMode: boolean;
  opening: boolean;
  throwingId: string | null;
  label: string;
  onOpen: (record: SavedPicture) => void;
  onAskThrow: (record: SavedPicture) => void;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(record.thumb);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [record.thumb]);
  const tilt = tiltFor(record.id);
  return (
    <div className="hang" style={{ "--i": index } as CSSProperties}>
      <svg className="rope" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 2Q50 26 100 2" />
      </svg>
    <button
      type="button"
      className={`pic-card${opening ? " growing" : ""}${throwingId === record.id ? " thrown" : ""}`}
      style={{ "--tilt": `${tilt}deg` } as CSSProperties}
      data-id={record.id}
      aria-label={label}
      onClick={() => (throwMode ? onAskThrow(record) : onOpen(record))}
    >
      {url ? <img className="pic-thumb" src={url} alt="" draggable={false} /> : <span className="pic-placeholder" />}
      {throwMode && <img className="pic-cross" src="icons/274C.svg" alt="" draggable={false} />}
      <i className="peg" />
    </button>
    </div>
  );
}

export function Gallery() {
  const lang = useApp((s) => s.lang);
  const setPicture = useApp((s) => s.setPicture);
  const galleryFullNotice = useApp((s) => s.galleryFullNotice);
  const setGalleryFullNotice = useApp((s) => s.setGalleryFullNotice);
  const [records, setRecords] = useState<SavedPicture[] | null>(null);
  const [throwMode, setThrowMode] = useState(false);
  const [askDelete, setAskDelete] = useState<SavedPicture | null>(null);
  useScreenBack(() => go("home"));
  useCloser(throwMode, () => setThrowMode(false));
  useCloser(!!askDelete, () => setAskDelete(null));
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [showFull, setShowFull] = useState(false);
  const [throwingId, setThrowingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const list = await listPictures();
    setRecords(list);
    if (list.length >= MAX_PICTURES || galleryFullNotice) {
      setShowFull(true);
      setThrowMode(true);
      setGalleryFullNotice(false);
      speak("galleryFull", lang);
    }
  }, [galleryFullNotice, setGalleryFullNotice, lang]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openSaved = async (record: SavedPicture) => {
    if (openingId) return;
    setOpeningId(record.id);
    await new Promise((r) => setTimeout(r, 150));
    try {
      const picture = await loadPicture(record);
      setPicture(picture);
      go("draw");
    } finally {
      setOpeningId(null);
    }
  };

  const startDraw = () => {
    setPicture(createPicture(useApp.getState().label));
    go("draw");
  };

  const confirmDelete = async () => {
    if (!askDelete) return;
    const id = askDelete.id;
    speak("yes", lang);
    playCrumple();
    setThrowingId(id);
    await new Promise((r) => setTimeout(r, 450));
    await deletePicture(id);
    setThrowingId(null);
    setAskDelete(null);
    await refresh();
  };

  const keepDelete = () => {
    speak("keep", lang);
    setAskDelete(null);
  };

  if (records === null) return <main className="screen gallery" data-screen="gallery" />;

  const full = records.length >= MAX_PICTURES || showFull;

  return (
    <main className="screen gallery" data-screen="gallery">
      <div className="gallery-top">
        <div className="l">
          <Btn icon="1F3E0" label={PHRASES.goHome[lang]} onClick={() => go("home")} />
        </div>
        <div className="r">
          {records.length > 0 && (
            <Btn
              icon="1F5D1"
              label={throwMode ? PHRASES.keep[lang] : PHRASES.throwAway[lang]}
              selected={throwMode}
              data-action="trash-mode"
              onClick={() => {
                const next = !throwMode;
                setThrowMode(next);
                if (next) speak("throwAway", lang);
              }}
            />
          )}
        </div>
      </div>

      {full && (
        <div className="gallery-notice" role="status" aria-label={PHRASES.galleryFull[lang]}>
          <Dotty mood="needsHelp" showPaper={false} />
          <p className="sr-only">{PHRASES.galleryFull[lang]}</p>
        </div>
      )}

      {records.length === 0 ? (
        <div className="gallery-empty">
          <div className="empty-art">
            <EmptyPicture />
            <Dotty mood="happy" />
          </div>
          <button
            type="button"
            className="card gallery-draw"
            style={{ "--c": "#FFB300", "--d": "#C98700" } as CSSProperties}
            aria-label={PHRASES.draw[lang]}
            onClick={() => {
              speak("draw", lang);
              startDraw();
            }}
          >
            <img src="icons/1F58D.svg" alt="" draggable={false} />
            <span>{PHRASES.draw[lang]}</span>
          </button>
        </div>
      ) : (
        <div className={`gallery-grid${throwMode ? " throw-mode" : ""}`}>
          {records.map((r, i) => (
            <ThumbCard
              key={r.id}
              index={i}
              record={r}
              throwMode={throwMode}
              opening={openingId === r.id}
              throwingId={throwingId}
              label={`${PHRASES.gallery[lang]} ${i + 1}`}
              onOpen={(rec) => void openSaved(rec)}
              onAskThrow={(rec) => {
                setAskDelete(rec);
                speak("throwAway", lang);
              }}
            />
          ))}
        </div>
      )}

      {askDelete && (
        <div className="confirm-backdrop" onPointerDown={() => setAskDelete(null)}>
          <div
            className="confirm-card"
            role="dialog"
            aria-modal="true"
            aria-label={PHRASES.throwAway[lang]}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <p className="sr-only">{PHRASES.throwAway[lang]}</p>
            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-btn trash"
                aria-label={PHRASES.throwAway[lang]}
                data-action="confirm-trash"
                onClick={() => void confirmDelete()}
              >
                <img src="icons/1F5D1.svg" alt="" />
              </button>
              <button
                type="button"
                className="confirm-btn heart"
                aria-label={PHRASES.keep[lang]}
                data-action="keep"
                onClick={keepDelete}
              >
                <HeartIcon />
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
