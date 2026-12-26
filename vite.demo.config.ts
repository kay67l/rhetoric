import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import pdfParts from "./vite.pdf";
import simParts from "./vite.sim";

// Browser preview: one script with a fixed name, so an update changes only a few files.
// npx vite build --config vite.demo.config.ts
export default defineConfig({
  base: "./",
  plugins: [react(), pdfParts(), simParts()],
  build: {
    outDir: "dist-demo",
    emptyOutDir: true,
    chunkSizeWarningLimit: 20000,
    rolldownOptions: {
      output: {
        codeSplitting: false,
        entryFileNames: "assets/preview.js",
        assetFileNames: (a) => (a.names?.some((n) => n.endsWith(".css")) ? "assets/preview.css" : "assets/[name]-[hash][extname]"),
      },
    },
  },
});
