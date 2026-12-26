import { build, type Plugin } from "vite";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

/** Simulations run in a sealed page of their own, which can't load anything: its
 *  script, style sheet and fonts are packed into two strings here. */
const ID = "virtual:sim-parts";
const DIR = "src/sim/runtime";
// the KaTeX fonts ordinary maths needs
const FONTS = /KaTeX_(Main-(Regular|Bold|Italic)|Math-Italic|AMS-Regular|Size[1-4]-Regular)\.woff2/;

const font = (file: string) => `data:font/woff2;base64,${readFileSync(file).toString("base64")}`;
function styles() {
  const katex = readFileSync("node_modules/katex/dist/katex.min.css", "utf8").replace(/@font-face\{[^}]*\}/g, (f) => {
    const file = FONTS.exec(f)?.[0];
    return file ? f.replace(/src:[^;}]*/, `src:url(${font(`node_modules/katex/dist/fonts/${file}`)}) format("woff2")`) : "";
  });
  const inter = `@font-face{font-family:"Inter";font-weight:100 900;src:url(${font("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")}) format("woff2")}`;
  return inter + katex + readFileSync(`${DIR}/page.css`, "utf8");
}

export default function simParts(): Plugin {
  let made: { key: number; text: string } | null = null;
  return {
    name: "sim-parts",
    resolveId: (id) => (id === ID ? `\0${ID}` : null),
    async load(id) {
      if (id !== `\0${ID}`) return null;
      const files = readdirSync(DIR).map((f) => resolve(DIR, f));
      files.forEach((f) => this.addWatchFile(f));
      const key = Math.max(...files.map((f) => statSync(f).mtimeMs));
      if (made?.key === key) return made.text;
      const out = await build({
        configFile: false,
        logLevel: "error",
        publicDir: false,
        build: { write: false, target: "es2022", minify: true, lib: { entry: resolve(DIR, "main.ts"), formats: ["iife"], name: "RhetoricSim" } },
      });
      const code = (Array.isArray(out) ? out[0] : (out as { output: { type: string; code?: string }[] })).output.find((c) => c.type === "chunk") as { code: string };
      made = { key, text: `export const script = ${JSON.stringify(code.code)};\nexport const css = ${JSON.stringify(styles())};` };
      return made.text;
    },
    handleHotUpdate({ file, server }) {
      if (!file.includes("/sim/runtime/")) return;
      const m = server.moduleGraph.getModuleById(`\0${ID}`);
      if (m) server.moduleGraph.invalidateModule(m);
      server.ws.send({ type: "full-reload" });
      return [];
    },
  };
}
