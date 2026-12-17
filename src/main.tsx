import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import "@fontsource-variable/nunito";
import "@fontsource-variable/noto-sans-armenian";
import "./styles/tokens.css";
import "./styles/layout.css";
import "./styles/motion.css";
import { App } from "./app/App.tsx";
import { installBackHandler } from "./app/nav.ts";
import { requestAppFullscreen } from "./app/device.ts";
import { useApp } from "./app/store.ts";

installBackHandler();

document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("contextmenu", (e) => e.preventDefault());

// Android: try to enter full screen on the first tap.
document.addEventListener("pointerdown", () => requestAppFullscreen(), { once: true });

// Apply service-worker updates only while on the home screen, never during drawing or printing.
let pendingUpdate = false;
const updateSW = registerSW({
  onNeedRefresh() {
    pendingUpdate = true;
    maybeApplyUpdate();
  },
});
function maybeApplyUpdate() {
  if (pendingUpdate && useApp.getState().screen === "home") {
    pendingUpdate = false;
    void updateSW(true);
  }
}
useApp.subscribe((state) => {
  if (state.screen === "home") maybeApplyUpdate();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
