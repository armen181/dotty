import { create } from "zustand";
import type { Lang } from "../core/phrases.ts";
import { countToday, localDay, type Daily } from "./daily.ts";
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
  /** Camera: already cropped to the page at page dots. Picked file: the whole picture, fitted on the Looks screen. */
  source: HTMLCanvasElement;
  orientation: Orientation;
  dpmm: number;
  dark: boolean;
  fromFile?: boolean;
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

function loadDaily(): Daily | null {
  try {
    return JSON.parse(localStorage.getItem(DAY_KEY) ?? "null") as Daily | null;
  } catch {
    return null;
  }
}

function saveDaily(daily: Daily): void {
  try {
    localStorage.setItem(DAY_KEY, JSON.stringify(daily));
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
  fullScreen: boolean;
  setFullScreen: (on: boolean) => void;
  label: Label;
  setLabel: (label: Label) => void;
  copiesLimit: number;
  setCopiesLimit: (limit: number) => void;
  dailyLimit: number;
  setDailyLimit: (limit: number) => void;
  daily: Daily | null;
  /** Asks the clock each time, so the limit starts again at midnight in an app that stays open. */
  printedToday: () => number;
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
      version: 2,
      lang: s.lang,
      soundEffects: s.soundEffects,
      voice: s.voice,
      copiesLimit: s.copiesLimit,
      dailyLimit: s.dailyLimit,
      cameraOn: s.cameraOn,
      chooseFromPhotos: s.chooseFromPhotos,
      fullScreen: s.fullScreen,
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
    fullScreen: initial.fullScreen,
    setFullScreen: (fullScreen) => {
      set({ fullScreen });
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
    daily: loadDaily(),
    printedToday: () => countToday(get().daily),
    addPrinted: (count) => {
      const daily = { date: localDay(), count: get().printedToday() + count };
      saveDaily(daily);
      set({ daily });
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
