import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { INKS, type Ink } from "../core/inks.ts";
import { PHRASES, type PhraseKey } from "../core/phrases.ts";
import type { BrushKind, Tool } from "../core/paintEngine.ts";
import { createPicture, isPictureEmpty, layerCanvases, type Picture } from "../app/picture.ts";
import { go } from "../app/nav.ts";
import { useApp } from "../app/store.ts";
import { useWakeLock } from "../app/device.ts";
import { savePicture } from "../storage/pictures.ts";
import { Btn } from "../ui/Btn.tsx";
import { BigPaperIcon } from "../ui/BigPaperIcon.tsx";
import { Crayon } from "../ui/Crayon.tsx";
import { StampTray } from "../ui/StampTray.tsx";

const BRUSHES: { kind: BrushKind; icon: string; phrase: PhraseKey }[] = [
  { kind: "crayon", icon: "1F58D", phrase: "crayon" },
  { kind: "marker", icon: "1F58A", phrase: "marker" },
  { kind: "rainbow", icon: "1F308", phrase: "rainbow" },
  { kind: "stars", icon: "1FA84", phrase: "stars" },
];

const SIZE_KEYS: PhraseKey[] = ["small", "medium", "large"];

type Tray = "brush" | "eraser" | "crayons" | "stamps" | null;

export function Draw() {
  const picture = useApp((s) => s.picture);
  const setPicture = useApp((s) => s.setPicture);

  useEffect(() => {
    if (!picture) setPicture(createPicture(useApp.getState().label));
  }, [picture, setPicture]);

  if (!picture) return null;
  return <DrawScreen key={picture.id} picture={picture} />;
}

function DrawScreen({ picture }: { picture: Picture }) {
  const engine = picture.engine;
  const sheetRef = useRef<HTMLDivElement>(null);
  const shakeTimer = useRef<number | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const skipCleanupSave = useRef(false);
  const hadContent = useRef(!isPictureEmpty(picture));
  const lastBrush = useRef<BrushKind>(engine.brush === "crayon" && engine.tool !== "brush" ? "crayon" : engine.brush);

  const [tool, setTool] = useState<Tool>(engine.tool);
  const [brush, setBrush] = useState<BrushKind>(engine.brush);
  const [inkId, setInkId] = useState(engine.ink.id);
  const [size, setSize] = useState<0 | 1 | 2>(engine.size);
  const [canUndo, setCanUndo] = useState(engine.canUndo);
  const [tray, setTray] = useState<Tray>(null);
  const [big, setBig] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [shaking, setShaking] = useState(false);
  const lang = useApp((s) => s.lang);

  useWakeLock(true);

  const t = (key: PhraseKey) => PHRASES[key][lang];
  const ink = INKS.find((k) => k.id === inkId) ?? INKS[0];
  const inkLabel = (k: Ink) => t(k.key as PhraseKey);

  const syncEngine = useCallback(() => {
    setTool(engine.tool);
    setBrush(engine.brush);
    setInkId(engine.ink.id);
    setSize(engine.size);
  }, [engine]);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    for (const [name, canvas] of layerCanvases(picture)) {
      canvas.dataset.layer = name;
      sheet.appendChild(canvas);
    }
    const detach = engine.attach(sheet);
    engine.maxFillShare = picture.photoLook === "photo" || picture.photoLook === "comic" ? 0.5 : 1;
    const persist = () => {
      dirty.current = false;
      void savePicture(picture);
    };
    const onChange = () => {
      setCanUndo(engine.canUndo);
      dirty.current = true;
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(persist, 1500);
    };
    engine.onChange = onChange;
    setCanUndo(engine.canUndo);
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && (dirty.current || hadContent.current)) {
        clearTimeout(saveTimer.current);
        persist();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      detach();
      engine.onChange = () => {};
      engine.onEffect = () => {};
      clearTimeout(saveTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      if (!skipCleanupSave.current && (dirty.current || hadContent.current)) {
        dirty.current = false;
        void savePicture(picture);
      }
    };
  }, [engine, picture]);

  useEffect(() => {
    const stop = () => setDrawing(false);
    addEventListener("pointerup", stop);
    addEventListener("pointercancel", stop);
    return () => {
      removeEventListener("pointerup", stop);
      removeEventListener("pointercancel", stop);
    };
  }, []);

  useEffect(() => () => clearTimeout(shakeTimer.current), []);

  const chooseInk = (chosen: Ink) => {
    engine.ink = chosen;
    if (engine.tool !== "brush") {
      engine.tool = "brush";
      engine.brush = lastBrush.current;
    }
    syncEngine();
    setTray(null);
  };

  const chooseBrush = (kind: BrushKind) => {
    engine.brush = kind;
    engine.tool = "brush";
    lastBrush.current = kind;
    syncEngine();
    setTray(null);
  };

  const chooseSize = (index: 0 | 1 | 2) => {
    engine.size = index;
    syncEngine();
    setTray(null);
  };

  const onTool = (which: "brush" | "fill" | "stamp" | "eraser") => {
    if (which === "brush") {
      if (engine.tool === "brush") setTray((t) => (t === "brush" ? null : "brush"));
      else {
        engine.tool = "brush";
        engine.brush = lastBrush.current;
        setTray(null);
        syncEngine();
      }
      return;
    }
    if (which === "fill") {
      engine.tool = "fill";
      setTray(null);
      syncEngine();
      return;
    }
    if (which === "stamp") {
      engine.tool = "sticker";
      setTray("stamps");
      syncEngine();
      return;
    }
    if (engine.tool === "eraser") setTray((t) => (t === "eraser" ? null : "eraser"));
    else {
      engine.tool = "eraser";
      setTray(null);
      syncEngine();
    }
  };

  const onUndo = () => {
    engine.undo();
    setCanUndo(engine.canUndo);
  };

  const onHome = async () => {
    clearTimeout(saveTimer.current);
    skipCleanupSave.current = true;
    if (dirty.current || hadContent.current || !isPictureEmpty(picture)) {
      dirty.current = false;
      await savePicture(picture);
    }
    go("home");
  };

  const onPrint = () => {
    if (isPictureEmpty(picture)) {
      setShaking(false);
      requestAnimationFrame(() => setShaking(true));
      clearTimeout(shakeTimer.current);
      shakeTimer.current = window.setTimeout(() => setShaking(false), 450);
      return;
    }
    go("preview");
  };

  const exitBigPaper = () => {
    setBig(false);
    setTray(null);
    setDrawing(false);
  };

  const onSheetPointerDown = () => {
    if (big) setDrawing(true);
  };

  const style = { "--ratio": String(picture.width / picture.height) } as CSSProperties;

  return (
    <main
      className={`screen draw${big ? " big" : ""}${drawing ? " drawing" : ""}${shaking ? " shaking" : ""}`}
      data-screen="draw"
      style={style}
    >
      <div className="top">
        <div className="l">
          <Btn icon="1F3E0" label={t("goHome")} onClick={() => void onHome()} />
          <Btn icon="21A9" label={t("undo")} disabled={!canUndo} onClick={onUndo} />
        </div>
        <div className="r">
          <Btn tone="go" icon="1F5A8" label={t("print")} onClick={onPrint} />
        </div>
      </div>

      <div className="stage">
        <div
          ref={sheetRef}
          className={`sheet${shaking ? " shake" : ""}`}
          onPointerDown={onSheetPointerDown}
        />
      </div>

      <div className="crayons">
        {INKS.map((k) => (
          <Crayon key={k.id} ink={k} label={inkLabel(k)} selected={k.id === inkId} onSelect={chooseInk} />
        ))}
      </div>

      <div className="tools">
        <Btn icon="1F58C" label={t("brush")} selected={tool === "brush"} onClick={() => onTool("brush")} />
        <Btn icon="1FAA3" label={t("fill")} selected={tool === "fill"} onClick={() => onTool("fill")} />
        <Btn icon="2B50" label={t("stickers")} selected={tool === "sticker"} onClick={() => onTool("stamp")} />
        <Btn icon="1F9FD" label={t("eraser")} selected={tool === "eraser"} onClick={() => onTool("eraser")} />
        <Btn label={t("bigPaper")} selected={big} onClick={() => setBig(true)}>
          <BigPaperIcon direction="out" />
        </Btn>
      </div>

      {tray === "brush" && (
        <>
          <div className="tray-backdrop" onPointerDown={() => setTray(null)} />
          <div className="tray brush-tray" role="dialog" aria-label={t("brush")}>
            <div className="tray-row">
              {BRUSHES.map((b) => (
                <Btn
                  key={b.kind}
                  icon={b.icon}
                  label={t(b.phrase)}
                  selected={brush === b.kind}
                  onClick={() => chooseBrush(b.kind)}
                />
              ))}
            </div>
            <div className="tray-row">
              {SIZE_KEYS.map((key, i) => (
                <button
                  key={key}
                  type="button"
                  className={`size-choice${size === i ? " on" : ""}`}
                  aria-label={`${t(key)} ${t("brush")}`}
                  aria-pressed={size === i}
                  onClick={() => chooseSize(i as 0 | 1 | 2)}
                >
                  <i style={{ width: [10, 18, 28][i], height: [10, 18, 28][i] }} />
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {tray === "eraser" && (
        <>
          <div className="tray-backdrop" onPointerDown={() => setTray(null)} />
          <div className="tray eraser-tray" role="dialog" aria-label={t("eraser")}>
            <div className="tray-row">
              {SIZE_KEYS.map((key, i) => (
                <button
                  key={key}
                  type="button"
                  className={`size-choice${size === i ? " on" : ""}`}
                  aria-label={`${t(key)} ${t("eraser")}`}
                  aria-pressed={size === i}
                  onClick={() => chooseSize(i as 0 | 1 | 2)}
                >
                  <i style={{ width: [10, 18, 28][i], height: [10, 18, 28][i] }} />
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {tray === "stamps" && (
        <>
          <div className="tray-backdrop" onPointerDown={() => setTray(null)} />
          <StampTray
            lang={lang}
            size={size}
            onChooseSize={(i) => {
              engine.size = i;
              syncEngine();
            }}
            onChooseSticker={(sticker) => {
              engine.sticker = sticker;
              engine.tool = "sticker";
              syncEngine();
              setTray(null);
            }}
          />
        </>
      )}

      {big && (
        <div className="big-controls">
          <Btn
            className="float left"
            label={inkLabel(ink)}
            onClick={() => setTray((t) => (t === "crayons" ? null : "crayons"))}
          >
            <i className="chip" style={{ "--c": ink.hex } as CSSProperties} />
          </Btn>
          <Btn className="float center" icon="21A9" label={t("undo")} disabled={!canUndo} onClick={onUndo} />
          <Btn className="float right" label={t("bigPaper")} onClick={exitBigPaper}>
            <BigPaperIcon direction="in" />
          </Btn>
        </div>
      )}

      {tray === "crayons" && (
        <>
          <div className="tray-backdrop" onPointerDown={() => setTray(null)} />
          <div className="tray crayon-sheet" role="dialog" aria-label={t("crayon")}>
            {INKS.map((k) => (
              <Crayon key={k.id} ink={k} label={inkLabel(k)} selected={k.id === inkId} onSelect={chooseInk} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
