import { useApp } from "../app/store.ts";

let ctx: AudioContext | null = null;
let active = 0;
const MAX_SOUNDS = 4;
const MASTER = 0.35;
let workingTimer: number | undefined;

const enabled = () => useApp.getState().soundEffects;

export function unlockAudio(): void {
  if (!ctx && typeof AudioContext !== "undefined") {
    try {
      ctx = new AudioContext();
    } catch {
      ctx = null;
    }
  }
  if (ctx?.state === "suspended") void ctx.resume();
}

function begin(): AudioContext | null {
  if (!enabled()) return null;
  unlockAudio();
  if (!ctx || active >= MAX_SOUNDS) return null;
  active++;
  return ctx;
}

function done(_c: AudioContext): void {
  active = Math.max(0, active - 1);
}

function tone(
  c: AudioContext,
  type: OscillatorType,
  f0: number,
  f1: number,
  ms: number,
  delay = 0,
  gain = 0.5,
): void {
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + ms / 1000);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(MASTER * gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + ms / 1000 + 0.02);
}

function noise(
  c: AudioContext,
  filterType: BiquadFilterType,
  f0: number,
  f1: number,
  ms: number,
  gain = 0.4,
  delay = 0,
): void {
  const t0 = c.currentTime + delay;
  const frames = Math.max(1, Math.round((ms / 1000) * c.sampleRate));
  const buffer = c.createBuffer(1, frames, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buffer;
  const filter = c.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + ms / 1000);
  const g = c.createGain();
  g.gain.setValueAtTime(MASTER * gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  src.connect(filter).connect(g).connect(c.destination);
  src.start(t0);
  src.stop(t0 + ms / 1000 + 0.02);
}

function run(fn: (c: AudioContext) => void): void {
  const c = begin();
  if (!c) return;
  try {
    fn(c);
  } finally {
    window.setTimeout(() => done(c), 50);
  }
}

/** S1 click. */
export const playClick = () => run((c) => tone(c, "sine", 660, 440, 60, 0, 0.55));

/** S2 whoosh. */
export const playWhoosh = () => run((c) => noise(c, "bandpass", 400, 1600, 250, 0.35));

/** S3 crayon: C D E G A over two octaves then C, D. */
const CRAYON_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
export const playCrayon = (index: number) =>
  run((c) => tone(c, "triangle", CRAYON_NOTES[index % CRAYON_NOTES.length], CRAYON_NOTES[index % CRAYON_NOTES.length], 120, 0, 0.5));

/** S4 scribble: band-pass noise, volume follows finger speed (max 0.06). */
export const playScribble = (speed: number) => {
  // speed is in px per ms: slow 0.3, quick 1.5. noise() multiplies by MASTER, the limit is meant after it.
  const volume = Math.min(0.06, 0.012 + speed * 0.032);
  run((c) => noise(c, "bandpass", 2500, 2500, 110, volume / MASTER, 0));
};

/** S5 splash. */
export const playSplash = () =>
  run((c) => {
    tone(c, "sine", 300, 900, 90, 0, 0.5);
    noise(c, "lowpass", 800, 400, 150, 0.35, 0.02);
  });

/** S6 plop. */
export const playPlop = () => run((c) => tone(c, "sine", 500, 180, 110, 0, 0.6));

/** S7 oops: two soft triangle notes. */
export const playOops = () =>
  run((c) => {
    tone(c, "triangle", 330, 330, 110, 0, 0.4);
    tone(c, "triangle", 262, 262, 110, 0.11, 0.4);
  });

/** S8 back: 440 -> 660 -> 440. */
export const playBack = () => {
  const c = begin();
  if (!c) return;
  tone(c, "sine", 440, 660, 80, 0, 0.45);
  tone(c, "sine", 660, 440, 80, 0.08, 0.45);
  window.setTimeout(() => done(c), 200);
};

/** S9 magic: 8 rising pentatonic sine notes, 70 ms apart. */
const MAGIC_NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
export const playMagic = () =>
  run((c) => MAGIC_NOTES.forEach((f, i) => tone(c, "sine", f, f, 300, i * 0.07, 0.3)));

/** S10 working: soft square 110 Hz 40 ms every 250 ms through a 600 Hz low-pass. */
export function startWorking(): void {
  stopWorking();
  if (!enabled()) return;
  const tick = () => {
    if (!enabled()) return;
    const c = begin();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    const g = c.createGain();
    osc.type = "square";
    osc.frequency.value = 110;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(MASTER * 0.25, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
    osc.connect(filter).connect(g).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + 0.06);
    window.setTimeout(() => done(c), 70);
  };
  tick();
  workingTimer = window.setInterval(tick, 250);
}
export function stopWorking(): void {
  if (workingTimer !== undefined) clearInterval(workingTimer);
  workingTimer = undefined;
}

/** S11 hooray: C-E-G-C arpeggio then a chord. */
export const playHooray = () =>
  run((c) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, "triangle", f, f, 220, i * 0.09, 0.35));
    [523.25, 659.25, 783.99].forEach((f) => tone(c, "triangle", f, f, 600, 0.36, 0.22));
  });

/** Dotty giggles: quick high chirps, a little different every time. */
export const playGiggle = () =>
  run((c) => {
    const base = 620 + Math.random() * 160;
    for (let i = 0; i < 4; i++) tone(c, "triangle", base * (1 + i * 0.06), base * 1.45, 70, i * 0.085, 0.4);
  });

/** A resident of the home screen hops. Each has its own note, so together they make a tune. */
export const playHop = (index: number) =>
  run((c) => {
    const f = CRAYON_NOTES[(index * 2 + 3) % CRAYON_NOTES.length];
    tone(c, "sine", f, f * 1.8, 110, 0, 0.5);
    tone(c, "triangle", f * 1.5, f * 1.5, 160, 0.2, 0.35);
  });

/** S12 beep. */
export const playBeep = () => run((c) => tone(c, "sine", 880, 880, 90, 0, 0.4));

/** S13 shutter: two noise bursts 60 ms apart. */
export const playShutter = () =>
  run((c) => {
    noise(c, "bandpass", 1800, 1800, 20, 0.45, 0);
    noise(c, "bandpass", 1800, 1800, 20, 0.45, 0.06);
  });

/** S14 crumple. */
export const playCrumple = () => run((c) => noise(c, "bandpass", 1200, 900, 300, 0.2 + Math.random() * 0.25));
