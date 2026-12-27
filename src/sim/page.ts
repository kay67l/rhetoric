import { css, script } from "virtual:sim-parts";
import type { Look } from "./runtime/stage";

/** The sealed page a simulation runs in. The frame it goes into has no access to
 *  the app, and the page itself may not load or send anything. */

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** `film`: it plays by itself in a tutorial. `check`: it only runs to find mistakes. */
export function simPage(code: string, look: Look, name = "Simulation", how: { film?: boolean; check?: boolean } = {}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${esc(name)}</title>
<style>${css}</style>
</head>
<body>
<div id="view"><div id="over"></div><div id="words"><h1 id="title" hidden></h1><p id="about" hidden></p></div><div id="wrong" hidden><b>This simulation stopped</b><p></p></div></div>
<div id="side" hidden><div id="controls"></div><div id="maths"></div><div id="numbers"></div><div id="graphs"></div></div>
<div id="steps" hidden><div class="bits"></div><button class="auto"></button><div class="say"></div><button class="go">Show me</button><span class="count"></span><button class="prev" title="Back"></button><button class="next" title="Next"></button></div>
<div id="bar"><button class="play"></button><button class="again" title="Start again"></button><span class="clock"></span><span class="speed"><button data-x="0.25">¼×</button><button data-x="0.5">½×</button><button data-x="1">1×</button><button data-x="2">2×</button></span><span class="slow"></span><span class="fill"></span><span class="views"><button data-v="top">Top</button><button data-v="front">Front</button><button data-v="side">Side</button></span><button class="home" title="Back to the first view"></button></div>
<script type="application/json" id="sim">${json({ code, look, ...how })}</script>
<script>${script.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script>
</body>
</html>`;
}

/** The dark stage of a film, whatever the theme. */
export const filmLook = (): Look => ({ dark: true, bg: "#0b0d12", panel: "#12151c", ink: "#eef1f7", soft: "#98a1b3", line: "#262b37", accent: "#58c4dd", onAccent: "#07141a" });

/** The app's colours, for a page that can't see its style sheet. */
export function lookNow(from: Element = document.documentElement): Look {
  const s = getComputedStyle(from);
  const v = (n: string, d: string) => s.getPropertyValue(n).trim() || d;
  const dark = document.documentElement.dataset.theme === "dark";
  return {
    dark,
    bg: dark ? v("--sim-bg", "#14161c") : v("--sim-bg", "#fbfaf7"),
    panel: v("--panel", dark ? "#1b1e26" : "#ffffff"),
    ink: v("--text", dark ? "#e8eaf0" : "#1f2430"),
    soft: v("--muted", dark ? "#9aa1b0" : "#667085"),
    line: v("--line", dark ? "#2c313d" : "#dcdfe6"),
    accent: v("--accent", "#3b6cf6"),
    onAccent: v("--on-accent", "#ffffff"),
  };
}
