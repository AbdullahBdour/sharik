import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base so the site works on GitHub Pages under /<repo>/ and on any custom domain.
export default defineConfig({
  base: "./",
  plugins: [react()],
});
