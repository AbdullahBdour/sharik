import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/readex-pro/400.css";
import "@fontsource/readex-pro/500.css";
import "@fontsource/readex-pro/600.css";
import "@fontsource/el-messiri/600.css";
import "@fontsource/el-messiri/700.css";
import "./index.css";
import App from "./App";
import { I18nProvider } from "./lib/i18n";

// Sharik moved to sharik.pages.dev: visitors of the old GitHub Pages address are forwarded, keeping filters and event links.
if (location.hostname.endsWith("github.io")) {
  location.replace("https://sharik.pages.dev/" + location.pathname.replace(/^\/sharik\/?/, "") + location.search + location.hash);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);
