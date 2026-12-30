import { api } from "./api";
import { PRACTICE_RULES } from "./practiceFiles";
import { boardRules } from "./board";
import { COACH_HINT } from "./coach";
import { planRules } from "./planner";
import { simRules } from "./sims";
import { pathRules } from "./skillGuide";

/** What the user has on screen right now. Written to .rhetoric/now-viewing.md so the
 *  Track agent can answer questions about "this page" without copy-paste. */
export interface Viewing {
  rel: string | null; // vault-relative file
  pdfPage?: number;
  pdfPages?: number;
  pageText?: string; // text of the visible PDF page
  selection?: string;
  question?: string; // practice question or flashcard on screen
  tutorial?: string; // the page of a topic's tutorial that is being read
}

export const NOW_FILE = ".rhetoric/now-viewing.md";

let cur: Viewing = { rel: null };
let timer: number | undefined;
let lastWritten = "";

export function setViewing(p: Partial<Viewing>) {
  if (p.rel !== undefined && p.rel !== cur.rel) cur = { rel: p.rel, question: p.rel ? undefined : (p.question ?? cur.question), tutorial: p.rel ? undefined : cur.tutorial }; // new file: forget page/selection
  else cur = { ...cur, ...p };
  window.clearTimeout(timer);
  timer = window.setTimeout(write, 500);
}

function clip(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + " …[cut]" : s;
}

function render(v: Viewing): string {
  const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const out = [`# What is open in Rhetoric right now`, ``, `Updated ${t}. Paths are relative to the vault root.`, ``];
  if (v.tutorial) out.push(`- The user is reading a page of a tutorial you wrote for them: \`${v.tutorial}\`. "This page" means that file.`);
  else if (!v.rel && !v.question) out.push("No file is open (the user is on a dashboard or Track page).");
  else if (v.rel) {
    out.push(`- File: \`${v.rel}\``);
    if (v.pdfPage) out.push(`- PDF page on screen: ${v.pdfPage}${v.pdfPages ? ` of ${v.pdfPages}` : ""}`);
  }
  if (v.question) out.push("", "## Practice question on screen", "", clip(v.question, 4000));
  if (v.selection) out.push("", "## Highlighted text", "", ...clip(v.selection, 6000).split("\n").map((l) => `> ${l}`));
  if (v.pageText) out.push("", `## Text of PDF page ${v.pdfPage ?? ""}`, "", clip(v.pageText, 8000));
  return out.join("\n") + "\n";
}

async function write() {
  const body = render(cur);
  const key = body.replace(/^Updated .*$/m, "");
  if (key === lastWritten) return;
  lastWritten = key;
  try {
    await api.writeText(NOW_FILE, body);
  } catch {
    /* preview / read-only */
  }
}

/** Tracks text the user highlights inside the reading area. Call once. */
export function watchSelection() {
  let t: number | undefined;
  document.addEventListener("selectionchange", () => {
    window.clearTimeout(t);
    t = window.setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return; // keep the last highlight until something new is picked
      const node = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      if (!node?.closest(".content")) return; // only the reading area, not the agent panel
      const text = sel.toString().trim();
      if (text) setViewing({ selection: text });
    }, 400);
  });
}

/** Text appended to Claude Code's system prompt for Track agents. */
export function agentHint(vaultPath: string, coach = false) {
  const abs = `${vaultPath.replace(/\/$/, "")}/${NOW_FILE}`;
  return `The user reads their notes and PDFs in the Rhetoric app beside this terminal. ${abs} always says which file (and PDF page) they have open and any text they highlighted. When they say this page, this, here or what I am reading, or ask about something without naming it, read that file first, then open the file it names (for a PDF, read the pages around the page it gives). ${boardRules(vaultPath)} ${simRules(vaultPath)} ${PRACTICE_RULES} ${pathRules(vaultPath)} ${planRules(vaultPath)}${coach ? ` ${COACH_HINT}` : ""}`;
}
