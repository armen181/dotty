import type { Lang } from "../core/phrases.ts";
import { DEFAULT_LABEL, normaliseLabel, type Label } from "../app/label.ts";

export const LANGS: readonly Lang[] = ["hy", "en", "ru", "de"];
export const LANGUAGE_NAMES: Record<Lang, string> = {
  hy: "Հայերեն",
  en: "English",
  ru: "Русский",
  de: "Deutsch",
};

export type PrintMethodChoice = "auto" | "B1" | "B21_V1" | "D110M_V4";
export const PRINT_METHODS: readonly PrintMethodChoice[] = ["auto", "B1", "B21_V1", "D110M_V4"];

export type Settings = {
  version: 2;
  lang: Lang;
  soundEffects: boolean;
  voice: boolean;
  copiesLimit: number;
  dailyLimit: number;
  cameraOn: boolean;
  chooseFromPhotos: boolean;
  /** Android: ask for full screen on the first tap at home. */
  fullScreen: boolean;
  density: number;
  alignmentX: number;
  alignmentY: number;
  printMethod: PrintMethodChoice;
  label: Label;
};

const KEY = "dotty.settings";

const isLang = (value: unknown): value is Lang =>
  typeof value === "string" && (LANGS as readonly string[]).includes(value);

export function deviceLanguage(): Lang {
  try {
    const nav = (navigator.languages?.[0] ?? navigator.language ?? "en").toLowerCase();
    const base = nav.split("-")[0];
    return isLang(base) ? base : "en";
  } catch {
    return "en";
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function quarter(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(3, Math.max(-3, value));
  return Math.round(clamped * 4) / 4;
}

function readLegacyLabel(): Label | null {
  try {
    const raw = localStorage.getItem("dotty.label");
    if (!raw) return null;
    return normaliseLabel(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function loadSettings(): Settings {
  const defaults: Settings = {
    version: 2,
    lang: deviceLanguage(),
    soundEffects: true,
    voice: true,
    copiesLimit: 3,
    dailyLimit: 20,
    cameraOn: true,
    chooseFromPhotos: true,
    fullScreen: true,
    density: 3,
    alignmentX: 0,
    alignmentY: 0,
    printMethod: "auto",
    label: { ...DEFAULT_LABEL },
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const legacy = readLegacyLabel();
      if (legacy) defaults.label = legacy;
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<Settings> | null;
    if (!parsed || typeof parsed !== "object") return defaults;
    const label = normaliseLabel(parsed.label) ?? readLegacyLabel() ?? defaults.label;
    const dailyChoices = [0, 5, 10, 20];
    const dailyLimit =
      typeof parsed.dailyLimit === "number" && dailyChoices.includes(parsed.dailyLimit)
        ? parsed.dailyLimit
        : defaults.dailyLimit;
    // Version 1 saved "choose from photos" as false only because that was the default then: it is on now,
    // except for families who had switched the camera off (the Camera card would come back with the photos).
    const before2 = (typeof parsed.version === "number" ? parsed.version : 1) < 2;
    return {
      version: 2,
      lang: isLang(parsed.lang) ? parsed.lang : defaults.lang,
      soundEffects: typeof parsed.soundEffects === "boolean" ? parsed.soundEffects : defaults.soundEffects,
      voice: typeof parsed.voice === "boolean" ? parsed.voice : defaults.voice,
      copiesLimit: Math.round(clamp(parsed.copiesLimit, 1, 5, defaults.copiesLimit)),
      dailyLimit,
      cameraOn: typeof parsed.cameraOn === "boolean" ? parsed.cameraOn : defaults.cameraOn,
      chooseFromPhotos: before2
        ? parsed.cameraOn !== false
        : typeof parsed.chooseFromPhotos === "boolean"
          ? parsed.chooseFromPhotos
          : defaults.chooseFromPhotos,
      fullScreen: typeof parsed.fullScreen === "boolean" ? parsed.fullScreen : defaults.fullScreen,
      density: Math.round(clamp(parsed.density, 1, 5, defaults.density)),
      alignmentX: quarter(parsed.alignmentX, defaults.alignmentX),
      alignmentY: quarter(parsed.alignmentY, defaults.alignmentY),
      printMethod:
        typeof parsed.printMethod === "string" &&
        (PRINT_METHODS as readonly string[]).includes(parsed.printMethod)
          ? (parsed.printMethod as PrintMethodChoice)
          : defaults.printMethod,
      label,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...settings, version: 2 }));
  } catch {
    // Storage can be unavailable; the app keeps working in memory.
  }
}

export { isLang };
