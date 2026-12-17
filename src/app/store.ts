import { create } from "zustand";
import type { Screen } from "./nav.ts";

type AppState = {
  screen: Screen;
  setScreen: (screen: Screen) => void;
};

export const useApp = create<AppState>((set) => ({
  screen: "home",
  setScreen: (screen) => set({ screen }),
}));
