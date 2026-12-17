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

let leftHome = false;

function commitScreen(screen: Screen): void {
  useApp.getState().setScreen(screen);
}

export function go(screen: Screen): void {
  const current = useApp.getState().screen;
  if (screen === current) return;

  if (screen === "home" && leftHome) {
    leftHome = false;
    history.back();
    return;
  }
  if (screen !== "home" && !leftHome) {
    history.pushState({ dotty: true }, "");
    leftHome = true;
  }
  commitScreen(screen);
}

/** Listens for the Android back button; one entry was pushed when leaving home. */
export function installBackHandler(): () => void {
  const onPop = () => {
    leftHome = false;
    commitScreen("home");
  };
  addEventListener("popstate", onPop);
  return () => removeEventListener("popstate", onPop);
}
