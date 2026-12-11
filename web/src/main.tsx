import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/kufam/700.css";
import "@fontsource/kufam/800.css";
import "./index.css";
import App from "./App";
import { I18nProvider } from "./lib/i18n";
import { trackVisit } from "./lib/track";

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

// Anonymous visit count for the admin dashboard (lib/track.ts says exactly what is sent). The admin page itself is not counted.
if (!location.hash.startsWith("#/admin")) trackVisit();
