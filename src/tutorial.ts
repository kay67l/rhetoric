import { useSyncExternalStore } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { api, isOffice, isPdf, readJson, writeJson, type Entry, type Track, type TutorialPage } from "./api";
import { nameOf, savePages, sourceOf } from "./chapter";
import type { Step } from "./path";
import { usePdf } from "./pdfDocs";
import { practiceDirs, slug, today } from "./practiceFiles";
import { READY } from "./sim/ready";
import { SIM_DIR, subjectOf } from "./sims";

/** A tutorial on one topic of a learning path. The agent writes it as small pages,
 *  one file each, so that the first can be read while the rest is still being
 *  written. The pages stay, so a topic can be opened again without an agent. */

export const TUTORIAL_DIR = ".rhetoric/tutorials";
/** A folder name for any words: never cut short without a mark, so two long names can't end up in one folder. */
const plain = (s: string) => {
  const k = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (k && k.length <= 60 && !/[^\x00-\x7f]/.test(s)) return k;
  const h = [...s].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7).toString(36);
  return `${k.slice(0, 50).replace(/-$/, "") || "topic"}-${h}`;
};
type HasId = Pick<Step, "id">;
export const trackKey = (t: Track) => plain(t.rel || t.name);
export const topicKey = (s: HasId) => plain(s.id);
/** The name a topic goes by in Rhetoric's own files. */
export const progressKey = (t: Track, s: HasId) => `${trackKey(t)}/${topicKey(s)}`;
const keyOf = progressKey;
export const pageRel = (t: Track, s: HasId, file: string) => `${TUTORIAL_DIR}/${keyOf(t, s)}/${file}`;
export const readTutorial = (t: Track, s: HasId) => api.tutorialPages(trackKey(t), topicKey(s));

/* ---------- where the reader is ---------- */

export interface Progress {
  /** The page on screen last time. */
  at?: string;
  /** What was guessed, and whether it was right, for each question. */
  tries?: Record<string, { guess: string; right?: boolean; topic?: string }>;
  finished?: string; // the day the last page was reached
}
const FILE = ".rhetoric/tutorial-progress.json";
export const loadProgress = () => readJson<Record<string, Progress>>(FILE, {});
export const progressOf = async (t: Track, s: HasId) => (await loadProgress())[keyOf(t, s)] ?? {};
let last: Promise<unknown> = Promise.resolve();
/** One change at a time, so that two quick answers can't overwrite each other. */
export function saveProgress(t: Track, s: HasId, change: (p: Progress) => Progress): Promise<Progress> {
  const next = last.then(async () => {
    const all = await loadProgress();
    const p = change(all[keyOf(t, s)] ?? {});
    await writeJson(FILE, { ...all, [keyOf(t, s)]: p });
    return p;
  });
  last = next.catch(() => undefined);
  return next;
}

/* ---------- what the agent is writing now ---------- */

export interface Writing {
  since: number;
  /** Rhetoric is still looking in the books; the agent hasn't been asked yet. */
  looking?: boolean;
  /** An extra page, and what it is about. */
  extra?: string;
  about?: string;
  /** What the tutorial is made from. */
  from?: string;
}
const writing = new Map<string, Writing>();
const subs = new Set<() => void>();
export function setWriting(t: Track, s: HasId, w: Writing | null) {
  if (w) writing.set(keyOf(t, s), w);
  else writing.delete(keyOf(t, s));
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useWriting = (t: Track, s: HasId) => useSyncExternalStore(subscribe, () => writing.get(keyOf(t, s)));
/** Simulations that belong to a tutorial play inside it, not in the window beside the agent. */
export const partOfTutorial = (file: string) => /^tut-/.test(file) || [...writing.values()].some((w) => Date.now() - w.since < 15 * 60_000);

/** Write a tutorial. Only ever called from a button. */
export async function beginTutorial(vault: string, t: Track, s: Step, steps: Step[], onAsk: (prompt: string) => void) {
  if (writing.get(keyOf(t, s))?.looking) return;
  setWriting(t, s, { since: Date.now(), looking: true });
  await api.deleteTutorial(trackKey(t), topicKey(s)).catch(() => undefined);
  await saveProgress(t, s, () => ({})).catch(() => undefined);
  const found = await findInBooks(t, s).catch(() => null);
  if (!writing.has(keyOf(t, s))) return; // stopped meanwhile
  setWriting(t, s, { since: Date.now(), from: found?.short });
  onAsk(tutorialPrompt(vault, t, s, steps, found));
}

/* ---------- finding the topic in the reader's own books ---------- */

const SKIP = new Set("a an and the of in on to for with by or from its their using use introduction intro basic basics general chapter section unit part overview review summary problems exercises methods method theory theorem law laws principles equivalent".split(" "));
const ODD: [RegExp, string][] = [[/^matrices$/, "matrix"], [/^(ind|vert)ices$/, "$1ex"], [/^(ax|analys|bas)es$/, "$1is"], [/ies$/, "y"], [/(ss|x|ch|sh)es$/, "$1"], [/([^su])s$/, "$1"]];
const stem = (w: string) => {
  const hit = ODD.find(([r]) => r.test(w));
  return hit ? w.replace(hit[0], hit[1]) : w;
};
const stems = (s: string) => {
  const all = s
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !/^\d+$/.test(w));
  const main = all.filter((w) => !SKIP.has(w));
  return [...new Set((main.length ? main : all).map(stem))];
};
const rootOf = (w: string) => w.replace(/(ances?|ors?|ers?|ivity|ive|ion|ing|al)$/, "");
/** The same word counts in full, a relative such as "inductor" and "inductance" for half. */
const alike = (a: string, list: string[]) => (list.includes(a) ? 1 : list.some((b) => rootOf(a).length > 4 && rootOf(a) === rootOf(b)) ? 0.5 : 0);
/** How well a heading in a book fits a topic, 0 to 1. */
export function fits(heading: string, topic: string): number {
  const [h, t] = [stems(heading), stems(topic)];
  if (!h.length || !t.length) return 0;
  // "Series and parallel resistors" is about resistors: the last word says what the topic is
  const weight = (i: number) => (i === t.length - 1 ? 2 : 1);
  const all = t.reduce((n, _, i) => n + weight(i), 0);
  const covered = t.reduce((n, w, i) => n + weight(i) * alike(w, h), 0) / all;
  const asked = h.reduce((n, w) => n + alike(w, t), 0) / h.length;
  return covered * 0.6 + asked * 0.4;
}

interface Heading {
  title: string;
  from: number;
  to: number;
}
type Item = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

/** Every entry of the book's table of contents with its pages, sections too. */
async function headings(doc: PDFDocumentProxy): Promise<Heading[]> {
  const flat: { title: string; from: number; level: number }[] = [];
  const walk = async (items: Item[], level: number) => {
    for (const i of items) {
      try {
        const dest = typeof i.dest === "string" ? await doc.getDestination(i.dest) : i.dest;
        if (dest) flat.push({ title: i.title.replace(/\s+/g, " ").trim(), from: (typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0])) + 1, level });
      } catch {
        /* a broken entry */
      }
      if (level < 3) await walk(i.items, level + 1);
    }
  };
  await walk((await doc.getOutline().catch(() => null)) ?? [], 0);
  return flat.map((h, i) => {
    const next = flat.slice(i + 1).find((x) => x.level <= h.level);
    return { title: h.title, from: h.from, to: Math.max(h.from, (next?.from ?? doc.numPages + 1) - 1) };
  });
}

const MOST_PAGES = 30;
/** The headings to read for a topic. "Series and parallel resistors" is in two sections of most books. */
export function choose(list: Heading[], topic: string): { score: number; parts: Heading[] } | null {
  const best = (from: Heading[]) => from.map((h) => ({ h, score: fits(h.title, topic) })).sort((a, b) => b.score - a.score || a.h.to - a.h.from - (b.h.to - b.h.from))[0];
  const first = best(list);
  if (!first || first.score < 0.45) return null;
  const parts = [first.h];
  const covers = (w: string) => parts.some((p) => alike(w, stems(p.title)) > 0);
  for (const w of stems(topic)) {
    if (parts.length === 3 || covers(w)) continue;
    const more = best(list.filter((h) => stems(h.title).includes(w) && parts.every((p) => h.to < p.from || h.from > p.to)));
    if (more && more.score >= 0.3) parts.push(more.h);
  }
  const all = stems(topic);
  return { score: first.score * 0.7 + (0.3 * all.filter(covers).length) / all.length, parts: parts.sort((a, b) => a.from - b.from) };
}

const flatten = (e: Entry[]): Entry[] => e.flatMap((x) => (x.is_dir ? flatten(x.children) : [x]));
export interface Found {
  /** For the request: where to read. */
  words: string;
  /** For the reader: "pages 41 to 46 of the book". */
  short: string;
}
const MOST_BOOKS = 10;

/** The part of the Track's books that is about this topic, saved as text for the agent. */
export async function findInBooks(t: Track, s: Step): Promise<Found | null> {
  const dir = t.sources ?? `${t.rel ? `${t.rel}/` : ""}sources`;
  const files = flatten(await api.listTree(dir).catch(() => [])).map((e) => e.rel).filter((r) => isPdf(r) || isOffice(r));
  const linked = (s.notes ?? []).map((n) => files.find((f) => f.endsWith(n.replace(/^\[\[|\]\]$/g, "").split(/[|#]/)[0]))).filter((x): x is string => !!x);
  const order = [...new Set([...linked, ...files.sort((a, b) => fits(nameOf(b), s.title) - fits(nameOf(a), s.title))])].slice(0, MOST_BOOKS);
  const load = (rel: string) => usePdf(rel, async () => api.readBytes(isOffice(rel) ? await api.convertOffice(rel) : rel), () => undefined);
  let best: { rel: string; parts: Heading[]; score: number; pages: number } | null = null;
  const until = Date.now() + 40_000;
  for (const rel of order) {
    if (Date.now() > until) break;
    const p = load(rel);
    try {
      // a book with a password, or one that doesn't open, is passed over
      const doc = await Promise.race([p.doc, new Promise<never>((_, no) => window.setTimeout(() => no(new Error("too slow")), 20_000))]);
      const list = await headings(doc);
      // short hand-outs and slides are often about one topic as a whole
      if (doc.numPages <= 60) list.push({ title: nameOf(rel), from: 1, to: doc.numPages });
      const hit = choose(list, s.title);
      const score = (hit?.score ?? 0) + (linked.includes(rel) ? 0.15 : 0);
      if (hit && (!best || score > best.score + 0.01)) best = { rel, parts: hit.parts, score, pages: doc.numPages };
      if (best && best.score >= 0.95) break;
    } catch {
      /* the next book */
    } finally {
      p.release();
    }
  }
  if (!best) return null;
  const { rel, parts, pages } = best;
  const most = Math.floor(MOST_PAGES / parts.length);
  const p = load(rel);
  try {
    const doc = await p.doc;
    const words: string[] = [];
    for (const h of parts) {
      const to = Math.min(h.to, h.from + most - 1);
      const source = sourceOf({ track: t, title: s.title, rel, from: h.from, to, pages });
      words.push(`${source} ("${h.title}"${to < h.to ? `, which goes on to page ${h.to}` : ""}). ${await savePages(doc, rel, h.from, to)}`);
    }
    const span = (h: Heading) => (h.from === h.to ? `${h.from}` : `${h.from} to ${h.to}`);
    return { words: words.join(" And also "), short: `${parts.map((h) => `“${h.title}”`).join(" and ")} in ${nameOf(rel)}, page${parts.length > 1 || parts[0].to > parts[0].from ? "s" : ""} ${parts.map(span).join(" and ")}` };
  } catch {
    return null;
  } finally {
    p.release();
  }
}

/* ---------- asking the agent ---------- */

const root = (vault: string) => vault.replace(/[\\/]$/, "");

/** How a page is written; the same for the whole tutorial and for one extra page. */
const FORM =
  `Write Markdown in short plain sentences, at most about 150 words a page, with LaTeX for maths ($...$ inline, $$...$$ on its own line). For a picture use an inline <svg viewBox="..."> or a \`\`\`mermaid block. ` +
  `A question I should think about first goes under the heading "### Your guess", and its answer under "### Answer" right after it: Rhetoric hides the answer until I have guessed, so never give it away earlier on the page.`;

const SUBJECT: Record<string, string> = {
  Mechanics: "This is mechanics: draw the object alone, name what causes each force, choose the axes and the positive direction before any equation, one equation for each direction, numbers last.",
  Electricity: "This is electricity: start from a real circuit, mark current directions and voltage signs first, say why each equation is true (charge doesn't pile up at a node, voltage changes round a loop add to zero), and check that the power supplied equals the power used.",
  Drawing: "This is technical drawing: start with the solid in 3D, put it in a glass box and unfold the box to get the views, say first or third angle, and give the reason for each line.",
  Maths: "This is maths: the picture first, then numbers, then letters.",
};

function simWords(vault: string, name: string) {
  const dir = `${root(vault)}/${SIM_DIR}`;
  return (
    `When something moves, or changes when a number changes, put a live simulation in the page: a line of its own that says "simulation: NAME". These are ready, use one whenever it fits:\n${READY.map((r) => `- ${r.id}: ${r.title}. ${r.about}`).join("\n")}\n` +
    `If none fits and a moving picture would really help, build one: read ${dir}/HOW-TO.md, save it as ${dir}/${name}.js, wait a few seconds, read ${dir}/result.md and fix it until it says OK, then write "simulation: ${name}" in the page. If it still fails after two tries, draw an <svg> instead.`
  );
}

/** The whole request. Every path is spelled out, so it works with any agent and with small models. */
export function tutorialPrompt(vault: string, t: Track, s: Step, steps: Step[], found: Found | null): string {
  const dir = `${root(vault)}/${TUTORIAL_DIR}/${keyOf(t, s)}`;
  const here = `${root(vault)}/${t.rel ? `${t.rel}/` : ""}`;
  const before = (s.after ?? []).map((a) => steps.find((x) => x.id === a)?.title).filter(Boolean);
  const files = [...(s.notes ?? []).map((n) => n.replace(/^\[\[|\]\]$/g, "")), ...(s.questions ? [s.questions] : [])];
  const page = (n: number, what: string) => `${dir}/${String(n).padStart(2, "0")}.md: ${what}`;
  return (
    `Teach me "${s.title}" (${t.name}) with a tutorial. ${s.why ? `What my path says about it: ${s.why} ` : ""}` +
    `I read it in Rhetoric beside this terminal, one page at a time, and each file you save is a page. So don't explain anything here in the chat, and don't use the whiteboard. Teach it in full, also when you are in coach mode.\n\n` +
    `First read what my course says about it: ${found ? found.words : `look in the contents of the books in ${here}sources for this topic, and read only those pages.`}` +
    `${files.length ? ` Also read ${files.join(", ")} in ${here}.` : ""} Look in ${here}past-questions for how it is asked in exams, if there is anything there. Use the symbols of my course. If you add something that isn't in my files, say so on that page.\n\n` +
    `Then save these pages with your file-writing tool, in this order, and save each one before you write the next:\n\n` +
    [
      page(1, `starts with "# ${s.title}". The question this topic answers, with one real thing it is used for. Then "What you will be able to do", three short points.${before.length ? ` Then one line on what it needs from ${before.join(" and ")}.` : ""}`),
      page(2, `"## See it". One small case with whole numbers, as a simulation or a picture. Say what to watch.`),
      page(3, `"## Guess first". Change one thing in that same case. Ask what happens under "### Your guess", then under "### Answer" say what happens and why.`),
      page(4, `"## The rule". The rule in plain words first. Then the symbols, each tied to something in the picture, with its unit. Say what the rule leaves out.`),
      page(5, `"## A worked example". A typical question from my course. For every step one line "**What:**" and one line "**Why:**"; "because that is the formula" is not a reason. Say why the first step is a sensible one to try. Check the answer: units, sign, and an extreme case.`),
      page(6, `"## Now you". A similar question with other numbers. Do the first steps for me, then stop at the step that matters: "### Your guess", then "### Answer" with the rest, and why.`),
      page(7, `"## Where people slip". The two or three mistakes that cost the most marks, and how to notice each one.`),
      page(8, `"## Try these". Three questions, from easy to exam level, each as "### Your guess" with the question and "### Answer" with the working. Finish this page with a line that says only: <!-- end -->`),
    ].join("\n") +
    `\n\nIf the topic has two or three main ideas, repeat pages 2 to 4 for each idea before the worked example, and number the files on from there.\n\n` +
    `${FORM} End each page with where it comes from, like *From: book.pdf, page 216*.${SUBJECT[subjectOf(t, s.title)] ? ` ${SUBJECT[subjectOf(t, s.title)]}` : ""}\n\n` +
    `${simWords(vault, simName(s))}\n\nWhen the last page is saved, just say "Your tutorial is ready".`
  );
}
const simName = (s: Step) => `tut-${topicKey(s).slice(0, 28).replace(/-$/, "")}`;

/** The name for an extra page after this one: 03.md, 03b.md, 03c.md. */
export function extraAfter(file: string, have: string[]): string {
  const base = /^(\d+)/.exec(file)?.[1] ?? file.replace(/\.md$/i, "");
  for (const c of "bcdefghijklmnopqrstuvwxyz") if (!have.includes(`${base}${c}.md`)) return `${base}${c}.md`;
  return `${base}z${Date.now()}.md`;
}

export type Wish = "other" | "example" | { ask: string };
/** Something on this page isn't clear yet: the agent answers on a page right after it. */
export function pagePrompt(vault: string, t: Track, s: Step, file: string, extra: string, w: Wish): string {
  const dir = `${root(vault)}/${TUTORIAL_DIR}/${keyOf(t, s)}`;
  const what =
    w === "other"
      ? `This page isn't clear to me yet. Explain the same thing in a different way: another picture or a comparison with something from daily life, smaller steps, and smaller numbers.`
      : w === "example"
        ? `Give me one more example like the one on this page, with other numbers. Put the question under "### Your guess" and the working under "### Answer".`
        : `My question about this page: ${w.ask.trim()}`;
  return (
    `I am reading the tutorial on "${s.title}" that you wrote for me, and I am on this page: ${dir}/${file}. Read it first. ${what}\n\n` +
    `Answer on a new page: save it with your file-writing tool as ${dir}/${extra}, starting with "## " and a short title. It opens right after that page. Don't change the other pages, and don't explain it here in the chat. ${FORM} ` +
    `You may put a live simulation in it with a line that says only "simulation: NAME", where NAME is one of: ${READY.map((r) => r.id).join(", ")}. When it is saved, just say "Done".`
  );
}

/** The pages as one note, with the answers folded away. */
export async function saveAsNote(t: Track, s: Step, pages: TutorialPage[]): Promise<string> {
  const text = pages
    .map((p) => partsOf(p.text).map((x) => (x.kind === "sim" ? "" : x.kind === "text" ? x.text : `${x.question}\n\n> [!success]- Answer\n${x.answer.split("\n").map((l) => `> ${l}`).join("\n")}`)).join("\n\n"))
    .join("\n\n");
  const rel = `${t.notes ?? `${t.rel ? `${t.rel}/` : ""}notes`}/${slug(s.title)}-tutorial.md`;
  await api.writeText(rel, `${text.trim()}\n\n*Tutorial written by my agent on ${today()}. Practice for it: ${practiceDirs(t).questions}/.*\n`);
  return rel;
}

/* ---------- reading a page ---------- */

export type Part = { kind: "text"; text: string } | { kind: "sim"; name: string } | { kind: "guess"; key: string; question: string; answer: string; sims: string[] /* they play once the answer is shown */ };

const ANSWER = /^#{2,6}\s+(?:the\s+)?(?:answers?|solutions?|what happens|working)\b/i;
const LAST = /<!--\s*end\s*-->/i;
export const isLast = (text: string) => LAST.test(text);

/** "`eigenvectors`", "sims/eigenvectors.js" and "Eigenvectors" all mean the same one. */
const simOf = (said: string) => {
  const name = said.replace(/[`"*]/g, "").trim().split("/").pop()!.replace(/\.+$/, "").replace(/\.js$/i, "");
  return READY.find((r) => r.id === name.toLowerCase() || r.title.toLowerCase() === name.toLowerCase())?.id ?? name;
};
/** Plain text and simulations, in order. */
function simsIn(text: string): Part[] {
  const out: Part[] = [];
  let at = 0;
  const re = /^[ \t]*(?:```[ \t]*simulation[ \t]*\n[ \t]*(?:simulation:[ \t]*)?(.+?)[ \t]*\n[ \t]*```|(?:[-*+][ \t]+)?[*_]*simulation:[*_]*[ \t]*(\S.*?))[ \t]*$/gim;
  for (const m of text.matchAll(re)) {
    if (text.slice(at, m.index).trim()) out.push({ kind: "text", text: text.slice(at, m.index).trim() });
    out.push({ kind: "sim", name: simOf(m[1] ?? m[2]) });
    at = m.index + m[0].length;
  }
  if (text.slice(at).trim()) out.push({ kind: "text", text: text.slice(at).trim() });
  return out;
}

const words = (parts: Part[]) => parts.flatMap((p) => (p.kind === "text" ? [p.text] : [])).join("\n\n");

const LEVEL = /^(#{2,6})\s/;
const QUESTION = /^#{2,6}\s.*(guess|question|\bq\s*\d|try|predict|your turn|now you|exercise|problem|task)/i;

/** What is on a page: text, simulations, and questions whose answer stays hidden. */
export function partsOf(page: string): Part[] {
  const blocks: string[] = [""];
  let fence = false;
  for (const line of page.replace(LAST, "").replace(/\r/g, "").split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence;
    const now = blocks[blocks.length - 1];
    const add = (text: string) => (blocks[blocks.length - 1] = `${now}${now ? "\n" : ""}${text}`);
    const answering = ANSWER.test(now);
    const level = fence ? undefined : LEVEL.exec(line)?.[1].length;
    // "**Answer:** ..." under a question does the same as a heading
    const bold = !fence && QUESTION.test(now) && /^\s*\*\*\s*(?:answer|solution)\s*:?\s*\*\*\s*:?\s*(.*)$/i.exec(line);
    if (bold) blocks.push(`### Answer\n${bold[1]}`);
    // steps inside an answer stay hidden with it
    else if (level && !(answering && (level > LEVEL.exec(now)![1].length || ANSWER.test(line)))) blocks.push(line);
    else add(line);
  }
  const out: Part[] = [];
  let plain = "";
  const flush = () => (plain.trim() && out.push(...simsIn(plain)), (plain = ""));
  let n = 0;
  for (let i = 0; i < blocks.length; i++) {
    const [b, next] = [blocks[i], blocks[i + 1]];
    if (next && ANSWER.test(next) && b.trim()) {
      flush();
      const asked = simsIn(b);
      // a simulation in the question stays in view above it
      out.push(...asked.filter((p) => p.kind === "sim"));
      const answer = simsIn(next.replace(/^.*\n?/, ""));
      out.push({ kind: "guess", key: `${n++}`, question: words(asked), answer: words(answer), sims: answer.flatMap((p) => (p.kind === "sim" ? [p.name] : [])) });
      i++; // the answer went with its question
    } else plain += `${b}\n\n`;
  }
  flush();
  return out;
}

export const titleOf = (page: string) => /^#{1,3}\s+(.+?)\s*#*$/m.exec(page)?.[1].replace(/[*_`]/g, "") ?? "Page";

/** The last page is there. Some agents forget the mark at the end, so eight quiet pages will do. */
export const isComplete = (pages: TutorialPage[]) => pages.some((p) => isLast(p.text)) || (pages.length >= 7 && Date.now() - Math.max(...pages.map((p) => p.saved)) > 90_000);

/** The agent stopped half way, or was closed. */
export function goOnPrompt(vault: string, t: Track, s: Step, pages: TutorialPage[]): string {
  const dir = `${root(vault)}/${TUTORIAL_DIR}/${keyOf(t, s)}`;
  const next = String(Math.max(0, ...pages.map((p) => parseInt(p.file, 10) || 0)) + 1).padStart(2, "0");
  return (
    `Carry on with the tutorial on "${s.title}" (${t.name}) that you were writing for me. Read the pages in ${dir} first. The next one is ${dir}/${next}.md, then the ones after it, one small Markdown file each, saved one by one. ` +
    `It still needs, if they aren't there yet: "## The rule" in words and then symbols, "## A worked example" with What: and Why: for each step, "## Now you", "## Where people slip", and "## Try these" with three questions. ` +
    `${FORM} The very last page ends with a line that says only: <!-- end -->. When it is saved, just say "Your tutorial is ready".`
  );
}
