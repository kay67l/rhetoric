import type { Plugin } from "vite";
import { readdirSync, readFileSync } from "node:fs";

/** pdf.js draws many PDFs only with files it loads while running: decoders for
 *  scanned pages (CCITT, JBIG2 and JPEG 2000 pictures), the standard fonts a
 *  PDF may leave out, and character maps for Chinese, Japanese and Korean.
 *  Without them those pages stay blank. They are served from `pdfjs/`. */
const FROM = "node_modules/pdfjs-dist";
const PARTS: Record<string, RegExp> = {
  wasm: /^(jbig2|openjpeg)\.wasm$|^LICENSE_(JBIG2|OPENJPEG|PDFJS_JBIG2|PDFJS_OPENJPEG)$/,
  standard_fonts: /./,
  cmaps: /./,
};

export default function pdfParts(): Plugin {
  const files = Object.entries(PARTS).flatMap(([dir, want]) => readdirSync(`${FROM}/${dir}`).filter((f) => want.test(f)).map((f) => `${dir}/${f}`));
  return {
    name: "pdf-parts",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = /\/pdfjs\/([^?]+)/.exec(req.url ?? "")?.[1];
        if (!file || !files.includes(file)) return next();
        res.setHeader("Content-Type", file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream");
        res.end(readFileSync(`${FROM}/${file}`));
      });
    },
    generateBundle() {
      for (const f of files) this.emitFile({ type: "asset", fileName: `pdfjs/${f}`, source: readFileSync(`${FROM}/${f}`) });
    },
  };
}
