import voiceFiles from "virtual:voice-files";
import { PHRASES, type Lang, type PhraseKey } from "../core/phrases.ts";
import { useApp } from "../app/store.ts";

const files = new Set(voiceFiles as string[]);
let currentAudio: HTMLAudioElement | null = null;
const toolCounts = new Map<string, number>();

// Browsers load their voices in the background after the first question, so ask early.
if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();

let helloSaid = false;
/** Once per visit, and only after the first completed tap: before that, browsers block speech. */
export function sayHello(lang: Lang): void {
  if (helloSaid || navigator.userActivation?.hasBeenActive === false) return;
  helloSaid = true;
  speak("hello", lang);
}

const LANG_TAGS: Record<Lang, string> = { hy: "hy-AM", en: "en-US", ru: "ru-RU", de: "de-DE" };

function stopCurrent(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  try {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

function hasVoiceFor(lang: Lang): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang.toLowerCase().split("-")[0] === lang) ?? null;
}

/** Recorded file if it exists; then device voice only if it has that language; else nothing. */
export function speak(key: PhraseKey | string, lang: Lang, opts: { recordingOnly?: boolean } = {}): void {
  if (!useApp.getState().voice) return;
  stopCurrent();
  const path = `voice/${lang}/${key}.mp3`;
  if (files.has(path)) {
    const audio = new Audio(`/${path}`);
    audio.volume = 0.85;
    currentAudio = audio;
    // Players ask for parts of a file, which are not stored. This asks for the whole file once, so it works offline.
    void fetch(`/${path}`).catch(() => {});
    void audio.play().catch(() => {});
    return;
  }
  if (opts.recordingOnly) return;
  if (!(key in PHRASES)) return;
  const phrase = PHRASES[key as PhraseKey];
  if (!(lang in phrase)) return;
  const voice = hasVoiceFor(lang);
  if (!voice) return;
  try {
    const utterance = new SpeechSynthesisUtterance(phrase[lang]);
    utterance.lang = LANG_TAGS[lang];
    utterance.voice = voice;
    speechSynthesis.speak(utterance);
  } catch {
    // ignore speech failures
  }
}

/** Tool names are spoken only the first three times each. */
export function speakTool(key: PhraseKey, lang: Lang): void {
  const count = toolCounts.get(key) ?? 0;
  if (count >= 3) return;
  toolCounts.set(key, count + 1);
  speak(key, lang);
}
