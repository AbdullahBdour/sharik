import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base so the site works on GitHub Pages under /<repo>/ and on any custom domain.
export default defineConfig({
  base: "./",
  plugins: [react()],
  // Ship every asset as its own file: the page's security policy (index.html) allows no data: fonts or images.
  build: { assetsInlineLimit: 0 },
});
