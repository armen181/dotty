import { useEffect, useRef } from "react";
import { useApp } from "./store.ts";

export const SCREENS = [
  "home",
  "sketches",
  "draw",
  "camera",
  "looks",
  "preview",
  "printing",
  "gallery",
  "parents",
] as const;

export type Screen = (typeof SCREENS)[number];

/** One history entry is pushed when leaving home, so Android's Back reaches Dotty instead of leaving it. */
let leftHome = false;
/** go("home") went back through history itself: the popstate that follows is ours, not the person's Back. */
let poppingHome = false;

function commitScreen(screen: Screen): void {
  useApp.getState().setScreen(screen);
}

export function go(screen: Screen): void {
  const current = useApp.getState().screen;
  if (screen === current) return;

  if (screen === "home" && leftHome) {
    leftHome = false;
    poppingHome = true;
    history.back();
    return;
  }
  if (screen !== "home" && !leftHome) {
    history.pushState({ dotty: true }, "");
    leftHome = true;
  }
  commitScreen(screen);
}

type Action = () => void;
/** Open pop-ups (trays, editor, sheets, dialogs), newest last. Back closes the newest first. */
const closers: Action[] = [];
/** What the screen's top-left button does. Without one, Back goes home. */
let screenBack: Action | null = null;

/**
 * Back, the way Dotty's own buttons go back: close the newest pop-up, otherwise do what the screen's top-left button
 * does, otherwise go home. Used for Android's Back (browser and app) so it never jumps further than the buttons.
 */
export function goBackOneStep(): void {
  const closer = closers.at(-1);
  if (closer) return closer();
  if (screenBack) return screenBack();
  go("home");
}

/** Registers the screen's own way back (its top-left button) while the screen is shown. */
export function useScreenBack(action: Action): void {
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    const run = () => latest.current();
    screenBack = run;
    return () => {
      if (screenBack === run) screenBack = null;
    };
  }, []);
}

/** While `open`, Back closes this pop-up before anything else. */
export function useCloser(open: boolean, close: Action): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const run = () => latest.current();
    closers.push(run);
    return () => {
      const i = closers.lastIndexOf(run);
      if (i >= 0) closers.splice(i, 1);
    };
  }, [open]);
}

/** Listens for Android's Back. One entry was pushed when leaving home; it is pushed again while Dotty stays away from home. */
export function installBackHandler(): () => void {
  const onPop = () => {
    leftHome = false;
    if (poppingHome) {
      poppingHome = false;
      commitScreen("home");
      return;
    }
    goBackOneStep();
    // Still away from home (a pop-up closed, a step back, or Back ignored while printing): catch the next Back too.
    if (useApp.getState().screen !== "home" && !leftHome && !poppingHome) {
      history.pushState({ dotty: true }, "");
      leftHome = true;
    }
  };
  addEventListener("popstate", onPop);
  return () => removeEventListener("popstate", onPop);
}
