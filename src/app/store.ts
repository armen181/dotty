import { create } from "zustand";
import type { Lang } from "../core/phrases.ts";
import { forcedLanguage } from "./device.ts";
import type { Label, Orientation } from "./label.ts";
import type { Screen } from "./nav.ts";
import type { Picture } from "./picture.ts";
import {
  isLang,
  loadSettings,
  saveSettings,
  type PrintMethodChoice,
} from "../storage/settings.ts";

export type Capture = {
  source: HTMLCanvasElement;
  orientation: Orientation;
  dpmm: number;
  dark: boolean;
};

export type PrintRequest = {
  mode: "print" | "limit";
  picture: Picture;
  label: Label;
  copies: number;
  dpmm: number;
  headDots: number;
};

const DAY_KEY = "dotty.dailyCount";

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadPrintedToday(): number {
  try {
    const raw = localStorage.getItem(DAY_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date === today() && typeof parsed.count === "number") return parsed.count;
  } catch {
    // ignore
  }
  return 0;
}

function savePrintedToday(count: number): void {
  try {
    localStorage.setItem(DAY_KEY, JSON.stringify({ date: today(), count }));
  } catch {
    // ignore
  }
}

const initial = loadSettings();
const forced = forcedLanguage();
if (forced && isLang(forced)) initial.lang = forced;
if (typeof document !== "undefined") document.documentElement.lang = initial.lang;

type AppState = {
  screen: Screen;
  setScreen: (screen: Screen) => void;
  picture: Picture | null;
  setPicture: (picture: Picture | null) => void;
  lang: Lang;
  setLang: (lang: Lang) => void;
  soundEffects: boolean;
  setSoundEffects: (on: boolean) => void;
  voice: boolean;
  setVoice: (on: boolean) => void;
  cameraOn: boolean;
  setCameraOn: (cameraOn: boolean) => void;
  chooseFromPhotos: boolean;
  setChooseFromPhotos: (allow: boolean) => void;
  label: Label;
  setLabel: (label: Label) => void;
  copiesLimit: number;
  setCopiesLimit: (limit: number) => void;
  dailyLimit: number;
  setDailyLimit: (limit: number) => void;
  printedToday: number;
  addPrinted: (count: number) => void;
  density: number;
  setDensity: (density: number) => void;
  alignmentX: number;
  alignmentY: number;
  setAlignment: (x: number, y: number) => void;
  printMethod: PrintMethodChoice;
  setPrintMethod: (method: PrintMethodChoice) => void;
  capture: Capture | null;
  setCapture: (capture: Capture | null) => void;
  galleryFullNotice: boolean;
  setGalleryFullNotice: (full: boolean) => void;
  storageError: string | null;
  setStorageError: (message: string | null) => void;
  printRequest: PrintRequest | null;
  setPrintRequest: (request: PrintRequest | null) => void;
  printingNow: boolean;
  printLockedUntil: number;
  beginPrinting: () => void;
  endPrinting: () => void;
  gateUntil: number;
  setGateUntil: (until: number) => void;
};

export const useApp = create<AppState>((set, get) => {
  const persist = () => {
    const s = get();
    saveSettings({
      version: 1,
      lang: s.lang,
      soundEffects: s.soundEffects,
      voice: s.voice,
      copiesLimit: s.copiesLimit,
      dailyLimit: s.dailyLimit,
      cameraOn: s.cameraOn,
      chooseFromPhotos: s.chooseFromPhotos,
      density: s.density,
      alignmentX: s.alignmentX,
      alignmentY: s.alignmentY,
      printMethod: s.printMethod,
      label: s.label,
    });
  };
  return {
    screen: "home",
    setScreen: (screen) => set({ screen }),
    picture: null,
    setPicture: (picture) => set({ picture }),
    lang: initial.lang,
    setLang: (lang) => {
      if (typeof document !== "undefined") document.documentElement.lang = lang;
      set({ lang });
      persist();
    },
    soundEffects: initial.soundEffects,
    setSoundEffects: (soundEffects) => {
      set({ soundEffects });
      persist();
    },
    voice: initial.voice,
    setVoice: (voice) => {
      set({ voice });
      persist();
    },
    cameraOn: initial.cameraOn,
    setCameraOn: (cameraOn) => {
      set({ cameraOn });
      persist();
    },
    chooseFromPhotos: initial.chooseFromPhotos,
    setChooseFromPhotos: (chooseFromPhotos) => {
      set({ chooseFromPhotos });
      persist();
    },
    label: initial.label,
    setLabel: (label) => {
      set({ label });
      persist();
    },
    copiesLimit: initial.copiesLimit,
    setCopiesLimit: (copiesLimit) => {
      set({ copiesLimit });
      persist();
    },
    dailyLimit: initial.dailyLimit,
    setDailyLimit: (dailyLimit) => {
      set({ dailyLimit });
      persist();
    },
    printedToday: loadPrintedToday(),
    addPrinted: (count) => {
      const next = get().printedToday + count;
      savePrintedToday(next);
      set({ printedToday: next });
    },
    density: initial.density,
    setDensity: (density) => {
      set({ density: Math.min(5, Math.max(1, Math.round(density))) });
      persist();
    },
    alignmentX: initial.alignmentX,
    alignmentY: initial.alignmentY,
    setAlignment: (alignmentX, alignmentY) => {
      set({
        alignmentX: Math.round(Math.min(3, Math.max(-3, alignmentX)) * 4) / 4,
        alignmentY: Math.round(Math.min(3, Math.max(-3, alignmentY)) * 4) / 4,
      });
      persist();
    },
    printMethod: initial.printMethod,
    setPrintMethod: (printMethod) => {
      set({ printMethod });
      persist();
    },
    capture: null,
    setCapture: (capture) => set({ capture }),
    galleryFullNotice: false,
    setGalleryFullNotice: (galleryFullNotice) => set({ galleryFullNotice }),
    storageError: null,
    setStorageError: (storageError) => set({ storageError }),
    printRequest: null,
    setPrintRequest: (printRequest) => set({ printRequest }),
    printingNow: false,
    printLockedUntil: 0,
    beginPrinting: () => set({ printingNow: true }),
    endPrinting: () => set({ printingNow: false, printLockedUntil: Date.now() + 3000 }),
    gateUntil: 0,
    setGateUntil: (gateUntil) => set({ gateUntil }),
  };
});
