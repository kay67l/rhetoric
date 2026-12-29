import { useSyncExternalStore } from "react";
import { api, type Track } from "./api";
import { sourceOf, type Studied } from "./chapter";
import { newId } from "./maps";
import { slug } from "./practiceFiles";

/** Reading a chapter: in passes, each deeper than the last, and sorting what is
 *  met on the way by what to do with it. One chapter per book at a time. What
 *  was written is kept in <track>/reading/<chapter>.md, for the reader and the agent. */

export const PASSES = [
  { name: "Skim", minutes: 3, what: "Leaf through it. Look only at the headings, the pictures and the words in bold. Don't stop to read." },
  { name: "Main ideas", minutes: 10, what: "Read the start and the end of each section. Leave out proofs, numbers and long examples." },
  { name: "Read", minutes: 25, what: "Now read it properly. You know where it goes, so stop only where something is new, and sort what you meet." },
  { name: "Gaps", minutes: 10, what: "Look away from the book and tell yourself what it said. Then look up only what you couldn't say." },
] as const;

export type Kind = "do" | "like" | "idea" | "proof" | "detail";
export const KINDS: Record<Kind, { name: string; head: string; hint: string }> = {
  do: { name: "Steps", head: "How to do it", hint: "How something is done. You don't learn it from the page: practise it soon." },
  like: { name: "Comparison", head: "Like something I know", hint: "It reminds you of something. Test that: where is it the same, where does it stop working?" },
  idea: { name: "Idea", head: "What and why", hint: "What something is, or why it is so. It belongs on your map, beside the ideas it touches." },
  proof: { name: "Evidence", head: "Evidence and examples", hint: "A fact or example that backs up an idea. Collect it now and use it later." },
  detail: { name: "Detail", head: "Details", hint: "A name, a number, a constant. Don't stop to learn it. Note it, and read on." },
};
export const KIND_IDS = Object.keys(KINDS) as Kind[];

export interface Item {
  id: string;
  kind: Kind;
  text: string;
  page: number;
  done?: boolean;
  /** For a comparison: the same, different, where it breaks down. */
  more?: string[];
}
export const MORE = ["The same", "Different", "Stops working where"];

export interface Reading {
  book: string;
  title: string;
  from: number;
  to: number;
  pages: number;
  rel: string;
  /** null: only sorting, no passes. */
  pass: number | null;
  /** Seconds spent on this pass. */
  spent: number;
  folded?: boolean;
  about: string;
  ideas: string;
  open: string;
  items: Item[];
}

const KEY = "rhetoric.reading";
let runs: Record<string, Reading> = {};
try {
  runs = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Reading>;
} catch {
  runs = {};
}
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
function put(book: string, r: Reading | null) {
  runs = { ...runs };
  if (r) runs[book] = r;
  else delete runs[book];
  localStorage.setItem(KEY, JSON.stringify(runs));
  subs.forEach((f) => f());
}
export const useReading = (book: string) => useSyncExternalStore(subscribe, () => runs[book] ?? null);

const timers: Record<string, number> = {};
const write = (r: Reading, track?: Track) => api.writeText(r.rel, readingText(r, track)).catch(() => undefined);
const said = (r: Reading) => !!(r.about.trim() || r.ideas.trim() || r.open.trim() || r.items.length);
/** Change what is on screen; what was written goes to the file a moment later. */
export function patchReading(book: string, p: Partial<Reading>, track?: Track) {
  const now = runs[book];
  if (!now) return;
  const next = { ...now, ...p };
  put(book, next);
  if (!("about" in p || "ideas" in p || "open" in p || "items" in p) || !said(next)) return;
  window.clearTimeout(timers[book]);
  timers[book] = window.setTimeout(() => void write(next, track), 600);
}
export function endReading(book: string, track?: Track) {
  const r = runs[book];
  window.clearTimeout(timers[book]);
  if (r && said(r)) void write(r, track);
  put(book, null);
}

export const studiedOf = (r: Reading, track?: Track): Studied => ({ track, title: r.title, rel: r.book, from: r.from, to: r.to, pages: r.pages });

/** Start, or go on with what was written about this chapter before. */
export async function beginReading(s: Studied, pass: number | null) {
  const rel = `${s.track?.rel ? `${s.track.rel}/` : ""}reading/${slug(s.title.replace(/['’]/g, ""))}.md`;
  const before = parseReading(await api.readText(rel).catch(() => ""));
  put(s.rel!, { book: s.rel!, title: s.title, from: s.from!, to: s.to!, pages: s.pages ?? s.to!, rel, pass, spent: 0, ...before });
}

/* ---------- the file ---------- */

const line = (s: string) => s.replace(/\s+/g, " ").trim();
const rows = (s: string) => s.split("\n").map(line).filter(Boolean);
export const ideasOf = (r: Pick<Reading, "ideas">) => rows(r.ideas);

export function readingText(r: Reading, track?: Track): string {
  const out = [`# Reading: ${r.title}`, "", `From ${sourceOf(studiedOf(r, track))}.`];
  if (r.about.trim()) out.push("", "## What it is about", "", r.about.trim().replace(/^#/gm, "\\#"));
  if (r.ideas.trim()) out.push("", "## Main ideas", "", ...rows(r.ideas).map((x) => `- ${x}`));
  for (const k of KIND_IDS) {
    const list = r.items.filter((i) => i.kind === k);
    if (!list.length) continue;
    out.push("", `## ${KINDS[k].head}`, "");
    for (const i of list) {
      out.push(`- [${i.done ? "x" : " "}] ${line(i.text)} (page ${i.page})`);
      MORE.forEach((m, n) => i.more?.[n]?.trim() && out.push(`  - ${m}: ${line(i.more[n])}`));
    }
  }
  if (r.open.trim()) out.push("", "## What I couldn't say yet", "", ...rows(r.open).map((x) => `- ${x}`));
  return `${out.join("\n")}\n`;
}

export function parseReading(text: string): Pick<Reading, "about" | "ideas" | "open" | "items"> {
  const r = { about: "", ideas: "", open: "", items: [] as Item[] };
  let part = "";
  const about: string[] = [];
  const add = (k: "ideas" | "open", l: string) => /^[-*]\s+\S/.test(l) && (r[k] += `${r[k] ? "\n" : ""}${l.replace(/^[-*]\s+/, "").trim()}`);
  for (const l of text.replace(/\r/g, "").split("\n")) {
    const h = /^##\s+(.+?)\s*$/.exec(l);
    if (h) {
      part = h[1].toLowerCase();
      continue;
    }
    if (part === "what it is about") about.push(l.replace(/^\\#/, "#"));
    else if (part === "main ideas") add("ideas", l);
    else if (part.startsWith("what i couldn")) add("open", l);
    else {
      const kind = KIND_IDS.find((k) => KINDS[k].head.toLowerCase() === part);
      if (!kind) continue;
      const m = /^[-*]\s+\[([ xX])\]\s+(.+?)(?:\s+\(page (\d+)\))?\s*$/.exec(l);
      if (m) r.items.push({ id: newId(), kind, text: m[2], page: Number(m[3]) || 1, ...(m[1] === " " ? {} : { done: true }) });
      const sub = /^\s+[-*]\s+(.+?):\s*(.*)$/.exec(l);
      const n = sub ? MORE.indexOf(sub[1]) : -1;
      const last = r.items[r.items.length - 1];
      if (n >= 0 && last) (last.more ??= ["", "", ""])[n] = sub![2];
    }
  }
  r.about = about.join("\n").trim();
  return r;
}

/* ---------- for the agent ---------- */

export async function checkSorting(r: Reading, pages: string): Promise<string> {
  return (
    `While I read "${r.title}" I sorted what I met by what to do with it. It is in ${await api.absPath(r.rel)}. The five kinds:\n` +
    KIND_IDS.map((k) => `- ${KINDS[k].head}: ${KINDS[k].hint}`).join("\n") +
    `\n\nRead that file and compare it with ${pages}\n\n` +
    `Tell me here in the chat, in at most six short lines: which ones you would sort differently, and which important thing in those pages I passed by, with its page. Put each as a question that lets me find out myself, for example "Is that a detail, or does the next section depend on it?". ` +
    `Don't sort them for me, don't explain the chapter and don't change the file. If the sorting is good, say so in one sentence and tell me which one to work on first.`
  );
}
