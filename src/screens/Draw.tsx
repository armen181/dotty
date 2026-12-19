import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { INKS, type Ink } from "../core/inks.ts";
import { isAndroid } from "../app/device.ts";
import { playBack, playCrayon, playOops, playPlop, playScribble, playSplash, playWhoosh } from "../audio/sounds.ts";
import { speak, speakTool } from "../audio/voice.ts";
import { spawnFillDrops, spawnSparkle, spawnStampRing } from "../ui/particles.ts";
import { PHRASES, type PhraseKey } from "../core/phrases.ts";
import type { BrushKind, Tool } from "../core/paintEngine.ts";
import { createPicture, isPictureEmpty, layerCanvases, type Picture } from "../app/picture.ts";
import { go, useCloser, useScreenBack } from "../app/nav.ts";
import { useApp } from "../app/store.ts";
import { useMedia } from "../app/device.ts";
import { savePicture } from "../storage/pictures.ts";
import { Btn } from "../ui/Btn.tsx";
import { BigPaperIcon } from "../ui/BigPaperIcon.tsx";
import { Companion, type Cheer } from "../ui/Companion.tsx";
import { Crayon } from "../ui/Crayon.tsx";
import { dropStamp, revealFill } from "../ui/drawEffects.ts";
import { LineIcon } from "../ui/LineIcon.tsx";
import { StampTray } from "../ui/StampTray.tsx";
import { TextEditor } from "../ui/TextEditor.tsx";
import { TextIcon } from "../ui/TextIcon.tsx";
import { TextOverlay } from "../ui/TextOverlay.tsx";
import { commitText, dropTextLive, newTextBox, setTextLive } from "../app/texts.ts";
import type { TextBox, TextStyle } from "../core/textLayout.ts";

const BRUSHES: { kind: BrushKind; icon: string; phrase: PhraseKey }[] = [
  { kind: "crayon", icon: "1F58D", phrase: "crayon" },
  { kind: "marker", icon: "1F58A", phrase: "marker" },
  { kind: "rainbow", icon: "1F308", phrase: "rainbow" },
  { kind: "stars", icon: "1FA84", phrase: "stars" },
];

const SIZE_KEYS: PhraseKey[] = ["small", "medium", "large"];

/** Share of the page width, from the stamp sizes in paintEngine.ts. */
const STAMP_MM = [9, 14, 20];

type Tray = "brush" | "eraser" | "crayons" | "stamps" | null;
/** The box being typed into, and how it was before (null: a new box). */
type Editing = { before: TextBox | null; box: TextBox };
const TEXT_DEFAULT: Omit<TextStyle, "ink"> = { font: "round", size: 1, bold: false, italic: false };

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
  const screenRef = useRef<HTMLElement>(null);
  const shakeTimer = useRef<number | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);
  const dirty = useRef(false);
  const skipCleanupSave = useRef(false);
  /** Worth saving although the child has not drawn yet: a new photo. An untouched sketch is not. */
  const hadContent = useRef(!!picture.photoSource && !picture.createdAt);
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
  const [undoTilt, setUndoTilt] = useState(false);
  const [cheer, setCheer] = useState<Cheer>(null);
  const [selectedText, setSelectedText] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  /** Bumped on every change, so the text frames follow undo. */
  const [, setTextsVersion] = useState(0);
  /** Style for the next new box: the last box finished, with the last crayon chosen. */
  const nextTextStyle = useRef<Partial<TextStyle>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  /** Save in 1.5 s, as after a stroke. Words typed into an open editor must not be lost. */
  const saveSoon = useRef<() => void>(() => {});
  /** A finger is moving or resizing a box. */
  const textGesture = useRef(false);
  const onTextGesture = useCallback((active: boolean) => {
    textGesture.current = active;
  }, []);
  const steps = useRef(0);
  /** The print button waves once there is something worth printing. */
  const [printCalls, setPrintCalls] = useState(false);
  const printTimer = useRef<number | undefined>(undefined);
  const pointerDown = useRef(false);
  const lastSparkle = useRef<{ x: number; y: number } | null>(null);
  const sparkleCarry = useRef(0);
  const lastMoveTime = useRef(0);
  const lastScribble = useRef(0);
  const undoAnimTimer = useRef<number | undefined>(undefined);
  const lang = useApp((s) => s.lang);

  /** A phone on its side: the paper fills the height, so Dotty stands next to the tools instead of behind the paper. */
  const lowScreen = useMedia("(orientation: landscape) and (max-height: 499px)");

  const t = (key: PhraseKey) => PHRASES[key][lang];
  const ink = INKS.find((k) => k.id === inkId) ?? INKS[0];
  /** While a box is chosen, the crayon row shows its colour. */
  const litInk = (tool === "text" && picture.texts.find((b) => b.id === selectedText)?.ink) || inkId;
  const inkLabel = (k: Ink) => t(k.key as PhraseKey);

  const shakePage = useCallback(() => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    clearTimeout(shakeTimer.current);
    shakeTimer.current = window.setTimeout(() => setShaking(false), 260);
  }, []);

  const syncEngine = useCallback(() => {
    setTool(engine.tool);
    setBrush(engine.brush);
    setInkId(engine.ink.id);
    setSize(engine.size);
  }, [engine]);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    // Emptied when this screen was left (see below), so give it its size back.
    picture.live.width = picture.width;
    picture.live.height = picture.height;
    for (const [name, canvas] of layerCanvases(picture)) {
      canvas.dataset.layer = name;
      sheet.appendChild(canvas);
    }
    const detach = engine.attach(sheet);
    engine.maxFillShare = picture.photoLook === "photo" || picture.photoLook === "comic" ? 0.5 : 1;
    engine.onFilled = (patch) => {
      if (!picture.photoSource) revealFill(picture.paint, picture, patch);
    };
    engine.onEffect = (kind, x, y) => {
      const color = engine.ink.hex;
      if (kind !== "sticker") setCheer({ kind: kind === "fill" ? "fill" : "blocked", n: steps.current });
      if (kind === "fill") {
        spawnFillDrops(x, y, color);
        playSplash();
      } else if (kind === "sticker") {
        if (engine.sticker) dropStamp(sheet, engine.sticker, x, y, (STAMP_MM[engine.size] * 24) / picture.width);
        setCheer({ kind: "stamp", n: steps.current });
        spawnStampRing(x, y, color);
        playPlop();
        if (isAndroid()) navigator.vibrate?.(10);
      } else if (kind === "blocked") {
        playOops();
        shakePage();
      }
    };
    const persist = () => {
      dirty.current = false;
      void savePicture(picture);
    };
    saveSoon.current = () => {
      dirty.current = true;
      clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(persist, 1500);
    };
    const onChange = () => {
      setCanUndo(engine.canUndo);
      setTextsVersion((v) => v + 1);
      dirty.current = true;
      steps.current++;
      if (engine.tool === "brush") setCheer({ kind: "stroke", n: steps.current });
      setPrintCalls(false);
      clearTimeout(printTimer.current);
      if (steps.current >= 4) printTimer.current = window.setTimeout(() => setPrintCalls(true), 6000);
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
      // Old iPads: keep page canvas memory low while away from the drawing screen.
      picture.live.width = 0;
      picture.live.height = 0;
      engine.onChange = () => {};
      engine.onEffect = () => {};
      engine.onFilled = () => {};
      clearTimeout(printTimer.current);
      clearTimeout(saveTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      if (!skipCleanupSave.current && (dirty.current || hadContent.current)) {
        dirty.current = false;
        void savePicture(picture);
      }
    };
  }, [engine, picture]);

  useEffect(() => {
    if (tray) playWhoosh();
  }, [tray]);

  useEffect(() => {
    const stop = () => {
      setDrawing(false);
      pointerDown.current = false;
      delete screenRef.current?.dataset.busy;
    };
    addEventListener("pointerup", stop);
    addEventListener("pointercancel", stop);
    return () => {
      removeEventListener("pointerup", stop);
      removeEventListener("pointercancel", stop);
    };
  }, []);

  useEffect(() => () => clearTimeout(shakeTimer.current), []);

  useEffect(() => {
    if (tool !== "text") setSelectedText(null);
  }, [tool]);

  // Back, like the buttons: close what is open, otherwise the home button (which saves).
  useScreenBack(() => void onHome());
  useCloser(big, () => exitBigPaper());
  useCloser(tray !== null, () => setTray(null));
  useCloser(!!editing, () => finishText());

  const chooseInk = (chosen: Ink) => {
    playCrayon(chosen.id - 1);
    engine.ink = chosen;
    nextTextStyle.current.ink = chosen.id;
    if (engine.tool === "text") {
      // Words stay chosen: the crayon colours the chosen box, or the next one.
      const box = picture.texts.find((b) => b.id === selectedText);
      if (box) commitText(picture, box, { ...box, ink: chosen.id });
      syncEngine();
      setTray(null);
      return;
    }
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

  /** Thin, medium, thick, thin again. It is about lines, so the paint bucket makes way for the brush. */
  const nextSize = () => {
    engine.size = ((engine.size + 1) % 3) as 0 | 1 | 2;
    if (engine.tool === "fill") {
      engine.tool = "brush";
      engine.brush = lastBrush.current;
    }
    setTray(null);
    syncEngine();
  };

  const backToBrush = () => {
    engine.tool = "brush";
    engine.brush = lastBrush.current;
    syncEngine();
  };

  /** A tap on empty paper with the Words tool: a new box, and the keyboard opens inside this tap. */
  const startText = (at: { x: number; y: number }) => {
    // A box undone away is no longer chosen.
    if (picture.texts.some((b) => b.id === selectedText)) {
      setSelectedText(null);
      backToBrush();
      return;
    }
    const box = newTextBox(picture, at, { ...TEXT_DEFAULT, ink: engine.ink.id, ...nextTextStyle.current });
    textareaRef.current?.focus({ preventScroll: true });
    setTextLive(picture, box);
    setEditing({ before: null, box });
    playPlop();
    playWhoosh();
  };

  /** A tap on the chosen box: change its words. Focus inside the tap, for iPhone keyboards. */
  const openText = (id: string) => {
    const box = picture.texts.find((b) => b.id === id);
    if (!box) return;
    textareaRef.current?.focus({ preventScroll: true });
    setEditing({ before: { ...box }, box });
    playWhoosh();
  };

  const typeText = (box: TextBox) => {
    setTextLive(picture, box);
    saveSoon.current();
    setEditing((e) => e && { ...e, box });
  };

  /** Done or a tap beside the editor. Empty words remove the box and hand the page back to the brush. */
  const finishText = () => {
    if (!editing) return;
    const { before, box } = editing;
    textareaRef.current?.blur();
    setEditing(null);
    playWhoosh();
    if (!box.text.trim()) {
      if (before) commitText(picture, before, null);
      else dropTextLive(picture, box.id);
      setSelectedText(null);
      backToBrush();
      return;
    }
    commitText(picture, before, box);
    nextTextStyle.current = { font: box.font, size: box.size, bold: box.bold, italic: box.italic, ink: box.ink };
    setSelectedText(box.id);
    if (!before) {
      setCheer({ kind: "stamp", n: steps.current });
      const r = sheetRef.current?.getBoundingClientRect();
      if (r) spawnStampRing(r.left + ((box.x + box.width / 2) / picture.width) * r.width, r.top + (box.y / picture.height) * r.height, INKS[box.ink - 1]?.hex ?? ink.hex);
    }
  };

  const onTool = (which: "brush" | "fill" | "stamp" | "eraser" | "text") => {
    if (which === "text") {
      speakTool("text", lang);
      engine.tool = "text";
      setTray(null);
      syncEngine();
      return;
    }
    if (which === "brush") {
      speakTool("brush", lang);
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
      speakTool("fill", lang);
      engine.tool = "fill";
      setTray(null);
      syncEngine();
      return;
    }
    if (which === "stamp") {
      speakTool("stickers", lang);
      engine.tool = "sticker";
      setTray("stamps");
      syncEngine();
      return;
    }
    if (engine.tool === "eraser") setTray((t) => (t === "eraser" ? null : "eraser"));
    else {
      speakTool("eraser", lang);
      engine.tool = "eraser";
      setTray(null);
      syncEngine();
    }
  };

  const onUndo = () => {
    if (textGesture.current) return;
    engine.undo();
    setCanUndo(engine.canUndo);
    playBack();
    speakTool("undo", lang);
    setUndoTilt(false);
    requestAnimationFrame(() => setUndoTilt(true));
    clearTimeout(undoAnimTimer.current);
    undoAnimTimer.current = window.setTimeout(() => setUndoTilt(false), 270);
  };

  const onHome = async () => {
    clearTimeout(saveTimer.current);
    skipCleanupSave.current = true;
    if (dirty.current || hadContent.current) {
      dirty.current = false;
      const saved = await savePicture(picture);
      // The picture is safe. The box is just very full, so let the child choose what may go.
      if (saved.ok && saved.full) return go("gallery");
    }
    go("home");
  };

  const onPrint = () => {
    if (isPictureEmpty(picture)) {
      playOops();
      speak("emptyPage", lang);
      setShaking(false);
      requestAnimationFrame(() => setShaking(true));
      clearTimeout(shakeTimer.current);
      shakeTimer.current = window.setTimeout(() => setShaking(false), 450);
      return;
    }
    speak("print", lang);
    go("preview");
  };

  const exitBigPaper = () => {
    playWhoosh();
    setBig(false);
    setTray(null);
    setDrawing(false);
  };

  const onSheetPointerDown = () => {
    pointerDown.current = true;
    // Everything decorative holds still while the finger draws (see data-busy in world.css). No re-render needed for that.
    if (screenRef.current) screenRef.current.dataset.busy = "";
    lastSparkle.current = null;
    sparkleCarry.current = 0;
    lastMoveTime.current = performance.now();
    if (big) setDrawing(true);
  };

  const onSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDown.current) return;
    if (engine.tool !== "brush") return;
    const now = performance.now();
    const prev = lastSparkle.current;
    const x = e.clientX;
    const y = e.clientY;
    const distance = prev ? Math.hypot(x - prev.x, y - prev.y) : 0;
    lastSparkle.current = { x, y };
    sparkleCarry.current += distance;
    while (sparkleCarry.current >= 40) {
      sparkleCarry.current -= 40;
      spawnSparkle(x, y, engine.ink.hex);
    }
    if (now - lastScribble.current > 80) {
      const speed = distance / Math.max(1, now - lastMoveTime.current);
      playScribble(speed);
      lastScribble.current = now;
    }
    lastMoveTime.current = now;
  };

  const style = { "--ratio": String(picture.width / picture.height) } as CSSProperties;

  return (
    <main
      ref={screenRef}
      className={`screen draw${big ? " big-paper" : ""}${drawing ? " drawing" : ""}${shaking ? " shaking" : ""}`}
      data-screen="draw"
      style={style}
    >
      <div className="top">
        <div className="l">
          <Btn icon="1F3E0" label={t("goHome")} onClick={() => void onHome()} />
          <Btn icon="21A9" label={t("undo")} className={undoTilt ? "spin-arrow" : ""} disabled={!canUndo} onClick={onUndo} />
        </div>
        <div className="r">
          <Btn tone="go" icon="1F5A8" label={t("print")} className={printCalls ? "calls" : ""} onClick={onPrint} />
        </div>
      </div>

      <div className="toybox a" aria-hidden="true" />
      <div className="toybox b" aria-hidden="true" />

      {lowScreen && <Companion cheer={cheer} />}
      <div className="stage">
        {!lowScreen && (
          <div className="peek">
            <Companion cheer={cheer} />
          </div>
        )}
        <div
          ref={sheetRef}
          className={`sheet${picture.label.round ? " round" : ""}${shaking ? " shake" : ""}${undoTilt ? " undo-tilt" : ""}`}
          onPointerDown={onSheetPointerDown}
          onPointerMove={onSheetPointerMove}
        />
        {tool === "text" && !big && (
          <TextOverlay
            picture={picture}
            lang={lang}
            selected={selectedText}
            onSelect={setSelectedText}
            onOpen={openText}
            onEmptyTap={startText}
            onGesture={onTextGesture}
          />
        )}
      </div>

      <div className="crayons">
        {INKS.map((k) => (
          <Crayon key={k.id} ink={k} label={inkLabel(k)} selected={k.id === litInk} onSelect={chooseInk} />
        ))}
      </div>

      <div className="tools">
        <Btn icon="1F58C" className="t-brush" label={t("brush")} selected={tool === "brush"} onClick={() => onTool("brush")} />
        <Btn icon="1FAA3" className="t-fill" label={t("fill")} selected={tool === "fill"} onClick={() => onTool("fill")} />
        <Btn icon="2B50" className="t-stamp" label={t("stickers")} selected={tool === "sticker"} onClick={() => onTool("stamp")} />
        <Btn icon="1F9FD" className="t-eraser" label={t("eraser")} selected={tool === "eraser"} onClick={() => onTool("eraser")} />
        <Btn className="t-text" label={t("text")} selected={tool === "text"} onClick={() => onTool("text")}>
          <TextIcon lang={lang} />
        </Btn>
        <Btn
          className="t-big"
          label={t("bigPaper")}
          selected={big}
          onClick={() => {
            playWhoosh();
            speakTool("bigPaper", lang);
            // Big paper has no Words tool: draw with the last brush there.
            if (engine.tool === "text") {
              setSelectedText(null);
              backToBrush();
            }
            setBig(true);
          }}
        >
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
          <Btn className="float size" label={`${t("thickness")}: ${t(SIZE_KEYS[size])}`} onClick={nextSize}>
            <LineIcon size={size} color={ink.hex} />
          </Btn>
          <Btn className="float center" icon="21A9" label={t("undo")} disabled={!canUndo} onClick={onUndo} />
          <Btn className="float right" label={t("bigPaper")} onClick={exitBigPaper}>
            <BigPaperIcon direction="in" />
          </Btn>
        </div>
      )}

      {tool === "text" && (
        <TextEditor
          open={!!editing}
          box={editing?.box ?? null}
          lang={lang}
          textareaRef={textareaRef}
          onChange={typeText}
          onDone={finishText}
        />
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
