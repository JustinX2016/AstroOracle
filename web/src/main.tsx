import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { triggerChunkReloadOnce } from "./lib/lazyWithRetry";
import "./styles/app.css";

window.addEventListener("vite:preloadError", (event) => {
  if (triggerChunkReloadOnce()) {
    event.preventDefault();
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
