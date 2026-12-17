import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/nunito";
import "@fontsource-variable/noto-sans-armenian";
import "./styles/tokens.css";
import "./styles/layout.css";
import "./styles/motion.css";
import { App } from "./app/App.tsx";
import { installBackHandler } from "./app/nav.ts";

installBackHandler();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
