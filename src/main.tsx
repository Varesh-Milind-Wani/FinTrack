import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import { AppDialogProvider } from "./components/AppDialog";

import "./index.css";
import "./enhanced.css";
import "./redesign.css";
import "./mobile.css";
import "./advanced-ui.css";
import "./theme-light-extra.css";
import "./theme-light.css";

import { initTheme } from "./hooks/useTheme";

initTheme();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const swPath = `${import.meta.env.BASE_URL}sw.js`;
    navigator.serviceWorker.register(swPath).catch(() => {
      // Service worker registration is optional in unsupported environments.
    });
  });
}

ReactDOM.createRoot(
  document.getElementById("root")!
).render(
  <React.StrictMode>
    <AppDialogProvider><App /></AppDialogProvider>
  </React.StrictMode>
);
