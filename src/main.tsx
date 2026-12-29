import React from "react";
import ReactDOM from "react-dom/client";
import "katex/dist/katex.min.css";
import "@xterm/xterm/css/xterm.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/caveat";
import "@fontsource/caveat-brush";
import "./styles.css";
import "./motion.css";
import "./calm.css";
import "./map.css";
import "./cards.css";
import "./reading.css";
import App from "./App";
import { installMotion } from "./motion";
import { installRest } from "./rest";
import { TimerWindow } from "./components/FocusTimer";

async function boot() {
  installMotion();
  installRest();
  // Outside the desktop app (a browser preview), serve a sample vault from memory.
  if (!("__TAURI_INTERNALS__" in window) || import.meta.env.VITE_DEMO) {
    const { installDemoBackend } = await import("./demo/backend");
    installDemoBackend();
  }
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      {location.hash === "#timer" ? <TimerWindow /> : <App />}
    </React.StrictMode>,
  );
}

void boot();
