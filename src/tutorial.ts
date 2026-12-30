import { useSyncExternalStore } from "react";
import { api, readJson, writeJson, type Track, type TutorialPage } from "./api";
import { COVER, covered, givePages, itemsOf, kindsOf, readCover, saveHeads, type Covered } from "./coverage";
import { goesOutside, readOnline, sitesFor, type Outside } from "./outside";
import { loadSteps, type Step } from "./path";
import { practiceDirs, slug, today } from "./practiceFiles";
import { READY } from "./sim/ready";
import { SHORT, SIM_DIR, exampleFile, subjectOf, writeExamples, spatial, IN_SPACE } from "./sims";
import { FILMS, LIKE_THE_BEST, chosenStyle, pickStyle, styleWords, stylesFor, type Style } from "./teaching";
import { findInBooks, fits, type Found } from "./topicFiles";
import { checkWords, listWords, nextTo, planWords, whereWords, levelWords } from "./tutorialPlan";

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
export const tutorialDir = (t: Track, s: HasId) => `${TUTORIAL_DIR}/${keyOf(t, s)}`;
export const readTutorial = (t: Track, s: HasId) => api.tutorialPages(trackKey(t), topicKey(s));

/* ---------- where the reader is ---------- */

export interface Progress {
  /** The page on screen last time. */
  at?: string;
  /** What was guessed, and whether it was right, for each question. */
  tries?: Record<string, { guess: string; right?: boolean; topic?: string }>;
  finished?: string; // the day the last page was reached
  /** The teaching style it was written in. */
  style?: string;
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
  style?: string;
  /** It may go beyond the course. */
  outside?: boolean;
  /** More pages for a finished tutorial: the first one, which opens by itself, and what they are to teach. */
  opens?: string;
  teaches?: string[];
  /** Only the list of what is covered is being made. This is how it was before. */
  checks?: { was: string };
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

/** What there is to read about a topic: in the reader's own files, and online. */
async function gather(t: Track, s: Step, steps: Step[], tracks: Track[] | undefined) {
  const outside = await goesOutside();
  // the course and the internet at the same time; without a connection the second one just isn't there
  const [all, online] = await Promise.all([findInBooks(t, s, outside ? tracks : undefined).catch(() => null), outside ? readOnline(t, s.title, fits).catch(() => null) : null]);
  // a note about the whole chapter: what belongs to another step of the path is taught there
  const found = all && { ...all, heads: all.heads.filter((h) => !steps.some((x) => x.id !== s.id && !x.together && fits(h.title, x.title) > Math.max(0.3, fits(h.title, s.title)))) };
  const from = [found?.short, online && `${online.titles.map((x) => `“${x}”`).join(" and ")} on Wikipedia`].filter(Boolean).join(", and ");
  return { found, outside: outside ? { online } : null, from: from || undefined };
}

/** Write a tutorial. Only ever called from a button. `style`: instead of the usual one. */
export async function beginTutorial(vault: string, t: Track, s: Step, steps: Step[], onAsk: (prompt: string) => void, o: { style?: string; tracks?: Track[] } = {}) {
  if (writing.get(keyOf(t, s))?.looking) return;
  setWriting(t, s, { since: Date.now(), looking: true });
  const style = await styleOf(t, o.style);
  setWriting(t, s, { since: Date.now(), looking: true, style: style.name });
  await api.deleteTutorial(trackKey(t), topicKey(s)).catch(() => undefined);
  // the films of the tutorial before this one would play in the new pages
  for (const f of await api.listSims().catch(() => [])) if (f.file.startsWith(`${sceneBase(t, s)}-`)) await api.deleteSim(f.file).catch(() => undefined);
  await saveProgress(t, s, () => ({ style: style.id })).catch(() => undefined);
  await writeExamples().catch(() => undefined);
  const { found, outside, from } = await gather(t, s, steps, o.tracks);
  if (!writing.has(keyOf(t, s))) return; // stopped meanwhile
  await saveHeads(tutorialDir(t, s), found?.heads ?? []).catch(() => undefined);
  setWriting(t, s, { since: Date.now(), from, style: style.name, outside: !!outside });
  onAsk(tutorialPrompt(vault, t, s, steps, found, style, await styleWords(vault, style), outside));
}

/** What a tutorial covers: the agent's list against the pages, and against the reader's own files. */
export async function coverOf(t: Track, s: HasId, pages: TutorialPage[]): Promise<Covered & { text: string }> {
  const { text, heads } = await readCover(tutorialDir(t, s));
  return { ...covered(itemsOf(text), heads, pages), text };
}
/** Compare a tutorial with everything there is about its topic. It writes the list, no pages. */
export async function beginCheck(vault: string, t: Track, s: Step, steps: Step[], onAsk: (prompt: string) => void, tracks?: Track[]) {
  if (writing.has(keyOf(t, s))) return;
  const { text: was } = await readCover(tutorialDir(t, s));
  setWriting(t, s, { since: Date.now(), looking: true, checks: { was } });
  const { found, outside } = await gather(t, s, steps, tracks);
  if (!writing.has(keyOf(t, s))) return;
  await saveHeads(tutorialDir(t, s), found?.heads ?? []).catch(() => undefined);
  setWriting(t, s, { since: Date.now(), checks: { was } });
  onAsk(checkPrompt(vault, t, s, steps, found, outside));
}
/** Teach what a finished tutorial left out, on new pages after the last one. */
export async function teachMore(vault: string, t: Track, s: Step, steps: Step[], pages: TutorialPage[], wanted: { text: string; from: string }[], onAsk: (prompt: string) => void) {
  if (writing.has(keyOf(t, s)) || !wanted.length) return;
  const opens = `${nextPage(pages)}.md`;
  setWriting(t, s, { since: Date.now(), opens, teaches: wanted.map((w) => w.text) });
  const { text } = await readCover(tutorialDir(t, s));
  await api.writeText(`${tutorialDir(t, s)}/${COVER}`, givePages(text, wanted, parseInt(opens, 10)));
  // it isn't finished any more: the mark at the end moves to the last of the new pages
  for (const p of pages.filter((p) => isLast(p.text))) await api.writeText(pageRel(t, s, p.file), `${p.text.replace(LAST, "").trimEnd()}\n`);
  onAsk(await morePrompt(vault, t, s, steps, pages, wanted));
}
/** The kinds of question that the tutorial on this topic worked out, for a quiz about it. */
export async function kindsFor(t: Track, topic: string): Promise<string[]> {
  const step = (await loadSteps(t)).find((x) => x.title.toLowerCase() === topic.toLowerCase());
  if (!step) return [];
  return kindsOf((await coverOf(t, step, await readTutorial(t, step))).taught);
}
const nextPage = (pages: TutorialPage[]) => String(Math.max(0, ...pages.map((p) => parseInt(p.file, 10) || 0)) + 1).padStart(2, "0");
const styleOf = async (t: Track, wish?: string) => pickStyle(wish ?? (await chosenStyle()), await stylesFor(t));
/** The style a tutorial was begun in, for the pages that come later. */
const styleOfThis = async (t: Track, s: HasId) => styleOf(t, (await progressOf(t, s)).style ?? LIKE_THE_BEST);

/* ---------- asking the agent ---------- */

const root = (vault: string) => vault.replace(/[\\/]$/, "");

/** How a page is written; the same for the whole tutorial and for one extra page. */
const form = (words: number) =>
  `Write Markdown in short plain sentences, at most about ${words} words a page (a worked question needs as many as its steps take), with LaTeX for maths ($...$ inline, $$...$$ on its own line). ` +
  `Never crowd a page: one new idea, rule or formula on it, at most two new symbols, each explained in a plain line before it is used, and one operation in a line of working. If a page needs more, make it two pages. Don't send me to another page by its number: say the thing again in a few words. ` +
  `A question I should think about first goes under the heading "### Your guess", and its answer under "### Answer" right after it: Rhetoric hides the answer until I have guessed, so never give it away earlier on the page.`;
/** The last line of a page. */
const FROM = (outside: boolean) => `End each page with where it comes from, like *From: book.pdf, page 216*.${outside ? ` For what isn't in my course, add a line like *Beyond your course: [All About Circuits, Thevenin's theorem](https://...)*, with the real address, or *Beyond your course: from your agent's own knowledge*.` : ""}`;
const wordsFor = (style: Style) => (style.id === FILMS ? 60 : 130);

const SUBJECT: Record<string, string> = {
  Mechanics: "This is mechanics: draw the object alone, name what causes each force, choose the axes and the positive direction before any equation, one equation for each direction, numbers last.",
  Electricity: "This is electricity: start from a real circuit, mark current directions and voltage signs first, say why each equation is true (charge doesn't pile up at a node, voltage changes round a loop add to zero), and check that the power supplied equals the power used.",
  Drawing: "This is technical drawing: start with the solid in 3D, put it in a glass box and unfold the box to get the views, say first or third angle, and give the reason for each line.",
  Maths: "This is maths: the picture first, then numbers, then letters.",
};

/** The name that the films of a tutorial start with: tut-algebra-matrices-04.js belongs to page 04.md. */
export const sceneBase = (t: Track, s: HasId) => `tut-${trackKey(t).split("-").slice(-1)[0].slice(0, 12)}-${topicKey(s).slice(0, 26).replace(/-$/, "")}`;
export const sceneOf = (t: Track, s: HasId, page: string) => `${sceneBase(t, s)}-${page.replace(/\.md$/i, "")}`;

/** The simulation of a page: what the reader watches while the point is being made. */
function filmWords(vault: string, t: Track, s: HasId & { title: string }, page: string, style?: Style) {
  const dir = `${root(vault)}/${SIM_DIR}`;
  const scene = page ? sceneOf(t, s, page) : `${sceneBase(t, s)}-NN`;
  const name = page.replace(/\.md$/i, "") || "NN";
  const subject = subjectOf(t, s.title);
  const deep = spatial(s.title);
  const near = [...READY].sort((a, b) => nearness(b, s.title, subject) - nearness(a, s.title, subject)).slice(0, 2);
  const film = [...(deep ? [IN_SPACE] : []), subject === "Electricity" ? "one-lamp-then-two" : "slope-at-a-point"].map((x) => exampleFile(vault, x)).join(" and ");
  return (
    `THE SIMULATIONS. ${
      page
        ? "This page has its own live simulation of exactly that point. It plays by itself while I read, like a film, so the page has few words. Without it the page is not finished."
        : style?.id === FILMS
          ? "Every page that explains something has its own live simulation of exactly that point. It plays by itself while I read, like a film, so it does the teaching and the page has few words. Without it the page is not finished."
          : "Every page that explains an idea or a rule has its own live simulation of exactly that point. It plays by itself while I read, like a film. A page that works out a question gets one only when something moves or has a shape: the working itself is always written on the page, so that I can copy it by hand. Tables, recipes, summaries and pages of questions have none."
    }\n` +
    `- In ${page ? "" : "such "}a page, ${name}.md, a line of its own near the top says only: simulation: ${scene}\n` +
    `- Then save the simulation as ${dir}/${scene}.js, one JavaScript file.\n` +
    `- Wait five seconds and read ${dir}/result.md. It is about the last file you saved: it says OK, or what to put right. Fix the file until it says OK. If it still fails after three tries, make it simpler.\n` +
    `Before the first one, read ${dir}/HOW-TO.md: it has every command and whole examples. Use only those commands: no import, no HTML, no Python. These are the nearest to this topic, start from one: ${film} (${deep ? "whole films in steps, the first one in 3D" : "a whole film in steps"}), ${near.map((r) => exampleFile(vault, r.id)).join(", ")}.\n` +
    `Each simulation: title("..."), then view2d({...}) or view3d({...}), then the things to draw, then steps([...]) with four to seven steps. Every step says one or two short sentences (at most 25 words) and changes the picture with show, draw, flash, center or zoom. Use the numbers of this page and the symbols of my course, keep one colour for one thing on all pages, and put one slider at the end that I can play with.\n` +
    (deep
      ? `3D: this topic lives in space, so a flat picture is not enough. ${page ? `Make this one with view3d, unless its point is really flat.` : `Make at least half of the simulations with view3d, and the ones that introduce an idea always. A small flat example first is fine; then show the same idea in space.`} In space every arrow and point has three numbers [x, y, z] with z up, a matrix is 3×3, and at least two steps move the camera (camera: [8, -10, 6], or "top", "front", "side") so that I see the depth.\n`
      : `Use view3d when the thing itself has depth, and view2d for graphs, circuit diagrams and flat drawings.\n`) +
    `THE PICTURE MUST DO WHAT THE WORDS SAY. If a step says that an arrow turns, that a box stretches or that a point moves, then draw: (p) => ... in that same step must move exactly that thing. A plain value never moves: write vector(() => [1 + k, 0]), not vector([1 + k, 0]). When a matrix moves space, let it take everything along: space(A, { amount: () => k, carry: [i, j, box] }). Name a colour only if the thing on the screen has it.\n` +
    SHORT
  );
}
const nearness = (r: (typeof READY)[number], topic: string, subject: string) => fits(`${r.title} ${r.about}`, topic) + (r.subject === subject ? 0.3 : 0);

/** The whole request. Every path is spelled out, so it works with any agent and with small models. */
export function tutorialPrompt(vault: string, t: Track, s: Step, steps: Step[], found: Found | null, style: Style, words: string, outside: { online: Outside | null } | null): string {
  const dir = `${root(vault)}/${TUTORIAL_DIR}/${keyOf(t, s)}`;
  const here = `${root(vault)}/${t.rel ? `${t.rel}/` : ""}`;
  const before = (s.after ?? []).map((a) => steps.find((x) => x.id === a)?.title).filter((x): x is string => !!x);
  const files = filesOf(s);
  const extra = SUBJECT[subjectOf(t, s.title)];
  return (
    `Teach me "${s.title}" (${t.name}) with a tutorial. ${s.why ? `What my path says about it: ${s.why} ` : ""}` +
    `I read it in Rhetoric beside this terminal, one page at a time, and each file you save is a page. So don't explain anything here in the chat, and don't use the whiteboard. Teach it in full, also when you are in coach mode. ` +
    `This tutorial is my main way to learn the topic: understand it, and then solve every kind of question about it. After it, only practice should be left.\n\n` +
    `${words}` +
    whereWords(t, s, here, found, files, outside) +
    levelWords(s.title, !!outside) +
    nextTo(s, steps) +
    listWords(dir, s.title, found) +
    planWords(style, s.title, before, dir) +
    `${form(wordsFor(style))} ${FROM(!!outside)}${extra ? ` ${extra}` : ""}\n\n` +
    `${filmWords(vault, t, s, "", style)}\n\nWhen the last page is saved and the list is right, just say "Your tutorial is ready".`
  );
}

/** The name for an extra page after this one: 03.md, 03b.md, 03c.md. */
export function extraAfter(file: string, have: string[]): string {
  const base = /^(\d+)/.exec(file)?.[1] ?? file.replace(/\.md$/i, "");
  for (const c of "bcdefghijklmnopqrstuvwxyz") if (!have.includes(`${base}${c}.md`)) return `${base}${c}.md`;
  return `${base}z${Date.now()}.md`;
}

export type Wish = "other" | "example" | "use" | "harder" | { ask: string };
/** Something on this page isn't clear yet: the agent answers on a page right after it. */
export async function pagePrompt(vault: string, t: Track, s: Step, file: string, extra: string, w: Wish): Promise<string> {
  const style = await styleOfThis(t, s);
  await writeExamples().catch(() => undefined);
  const dir = `${root(vault)}/${TUTORIAL_DIR}/${keyOf(t, s)}`;
  const what =
    w === "other"
      ? `This page isn't clear to me yet. Explain the same thing in a different way: another picture that moves, or a comparison with something from daily life, smaller steps, and smaller numbers.`
      : w === "example"
        ? `Give me one more example like the one on this page, with other numbers. Put the question under "### Your guess" and the working under "### Answer".`
        : w === "use"
          ? `I understand the idea on this page, but not how it is used to solve questions. Show me. First how to spot that a question needs it: the words or shapes that call for it. Then the first line I write, and how I would know that. Then a typical exam question worked out in full, for each step "**What:**", "**Why:**" and the line as I should write it on paper. Then one like it for me: the question under "### Your guess" and every line under "### Answer".`
          : w === "harder"
            ? `The questions so far are too small for me. Look for the hardest ones about this in ${s.questions ? `${link(s.questions)}, ` : ""}my question banks, past papers, problem sheets and the exercises of my book, and see how big they get: the highest power, the most terms, unknowns and steps. Take one of that size, bigger than everything in this tutorial, with other numbers than theirs. First say what is different now that it is bigger, and what still works. Then work it out in full, for each step "**What:**", "**Why:**" and the line as I should write it on paper. Then one just as big for me, in another form: the question under "### Your guess" and every line under "### Answer". End with one line on how big they can get and what I would do then.`
            : `My question about this page: ${w.ask.trim()}`;
  return (
    `I am reading the tutorial on "${s.title}" that you wrote for me, and I am on this page: ${dir}/${file}. Read it first. ${what}\n\n` +
    `${(await goesOutside()) ? `Look in my course first. If it doesn't explain this well, use other sources too: ${sitesFor(t, s.title).map((x) => x.url).join(", ")}, or what you know yourself. ${FROM(true)}\n\n` : ""}` +
    `Answer on a new page: save it with your file-writing tool as ${dir}/${extra}, starting with "## " and a short title. It opens right after that page. Don't change the other pages, and don't explain it here in the chat. ${form(wordsFor(style)).replace("If a page needs more, make it two pages.", "Here everything goes on this one page: put each part under its own small heading.")}\n\n` +
    `${await styleWords(vault, style)}${w === "use" || w === "harder" ? "A simulation is only needed here when a picture shows something that the working doesn't.\n\n" : ""}${filmWords(vault, t, s, extra)}\n\nWhen it is saved, just say "Done".`
  );
}

/** A page that has no simulation, or one that never came. */
export async function scenePrompt(vault: string, t: Track, s: Step, file: string): Promise<string> {
  await writeExamples().catch(() => undefined);
  const page = `${root(vault)}/${TUTORIAL_DIR}/${keyOf(t, s)}/${file}`;
  return (
    `This page of my tutorial on "${s.title}" has no simulation yet: ${page}. Read the page, and the ones before it, so that you use the same example. Then make its simulation. Don't change the words on the page. If the line that names the simulation is missing, add it right under the heading.\n\n` +
    `${filmWords(vault, t, s, file)}\n\nWhen it is saved and result.md says OK, just say "Done".`
  );
}

/** The pages as one note, with the answers folded away and the list of what was covered. */
export async function saveAsNote(t: Track, s: Step, pages: TutorialPage[]): Promise<string> {
  const cover = await coverOf(t, s, pages);
  const line = (i: { text: string; question: boolean; from: string }) => `- ${i.question ? "Question: " : ""}${i.text}${i.from ? ` *(${i.from})*` : ""}`;
  const left = [...cover.left, ...cover.coming];
  const list = cover.taught.length ? `\n\n## What was covered\n\n${cover.taught.map(line).join("\n")}${left.length ? `\n\n## Left out\n\n${left.map((i) => `${line(i)}${i.left ? `: ${i.left}` : ""}`).join("\n")}` : ""}` : "";
  const text = pages
    .map((p) => partsOf(p.text).map((x) => (x.kind === "sim" ? "" : x.kind === "text" ? x.text : `${x.question}\n\n> [!success]- Answer\n${x.answer.split("\n").map((l) => `> ${l}`).join("\n")}`)).join("\n\n"))
    .join("\n\n");
  const rel = `${t.notes ?? `${t.rel ? `${t.rel}/` : ""}notes`}/${slug(s.title)}-tutorial.md`;
  await api.writeText(rel, `${text.trim()}${list}\n\n*Tutorial written by my agent on ${today()}. Practice for it: ${practiceDirs(t).questions}/.*\n`);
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

/** The last page is there. Some agents forget the mark at the end: then a quiet last page with the
 *  practice questions will do, unless the agent's own list promises pages that aren't there. */
export const isComplete = (pages: TutorialPage[], coming = 0) => {
  if (pages.some((p) => isLast(p.text))) return true;
  const last = pages.filter((p) => /^\d+\.md$/.test(p.file)).pop();
  return !coming && !!last && pages.length >= 7 && /^try these/i.test(titleOf(last.text)) && Date.now() - Math.max(...pages.map((p) => p.saved)) > 90_000;
};

const READY_WORDS = `When the last page is saved and the list is right, just say "Your tutorial is ready".`;
const stepWords = (t: Track, s: Step) => `"${s.title}" (${t.name})`;

/** The agent stopped half way, or was closed. */
export async function goOnPrompt(vault: string, t: Track, s: Step, steps: Step[], pages: TutorialPage[]): Promise<string> {
  const dir = `${root(vault)}/${tutorialDir(t, s)}`;
  const next = nextPage(pages);
  const style = await styleOfThis(t, s);
  await writeExamples().catch(() => undefined);
  return (
    `Carry on with the tutorial on ${stepWords(t, s)} that you were writing for me. Read ${dir}/${COVER}, the list of what belongs in it, and the pages in ${dir} that are there. The next page is ${dir}/${next}.md, then the ones after it, one small Markdown file each, saved one by one. ` +
    `Teach every item on the list whose page isn't there yet. If there is no list, make it first: everything there is to know about the topic, from my files and from outside, every kind of question, and how hard they get in my course.\n\n` +
    `This was the plan for the pages; leave out what is there already.\n\n${planWords(style, s.title, [], dir)}` +
    `${nextTo(s, steps)}${await styleWords(vault, style)}${form(wordsFor(style))} ${FROM(await goesOutside())}\n\n${filmWords(vault, t, s, "", style)}\n\n${READY_WORDS}`
  );
}

/** Pages for what a finished tutorial left out. */
async function morePrompt(vault: string, t: Track, s: Step, steps: Step[], pages: TutorialPage[], wanted: { text: string; from: string }[]): Promise<string> {
  const dir = `${root(vault)}/${tutorialDir(t, s)}`;
  const style = await styleOfThis(t, s);
  const outside = await goesOutside();
  await writeExamples().catch(() => undefined);
  return (
    `The tutorial on ${stepWords(t, s)} that you wrote for me doesn't teach these yet:\n${wanted.map((w) => `- ${w.text}${w.from ? ` (${w.from})` : ""}`).join("\n")}\n\n` +
    `Teach me ${wanted.length > 1 ? "every one of them, one after the other," : "this"} on new pages after the last one: ${dir}/${nextPage(pages)}.md and on, saved one by one with your file-writing tool. Read the pages that are there first, so that you use the same symbols and examples, and don't change them. ` +
    `Read what my files say about ${wanted.length > 1 ? "them" : "it"}${outside ? `, and look further: ${sitesFor(t, s.title).map((x) => x.url).join(", ")}, or what you know yourself` : ", and use only my own files"}.\n\n` +
    `For each one these pages: 1) "## " and a short title: the idea or the rule, in short, with a simulation. 2) How to spot that a question needs it, the first line to write, and one question worked out in full, for each step "**What:**", "**Why:**" and the line as I should write it on paper. 3) A page for each other way it is asked, from easy to hard, worked in full too. If it is about how hard the questions get, then instead of these three: a page for each way to begin a question of that size, worked in full, and what is different from the small ones. 4) "Now you": two questions, each under "### Your guess" with every line under "### Answer". ` +
    `The very last page is "## Try these" with a question on each of them, easy to hard, in the same form, and at its end a line that says only: <!-- end -->\n\n` +
    `Then correct the last part of their lines in ${dir}/${COVER}: the page where each one is really taught now. Keep all other lines.\n\n` +
    `${nextTo(s, steps)}${await styleWords(vault, style)}${form(wordsFor(style))} ${FROM(outside)}\n\n${filmWords(vault, t, s, "", style)}\n\n${READY_WORDS}`
  );
}

/** What does this tutorial leave out? Only the list is written. */
function checkPrompt(vault: string, t: Track, s: Step, steps: Step[], found: Found | null, outside: { online: Outside | null } | null): string {
  const dir = `${root(vault)}/${tutorialDir(t, s)}`;
  const here = `${root(vault)}/${t.rel ? `${t.rel}/` : ""}`;
  return (
    `Check a tutorial for me: does it teach everything there is to know about ${stepWords(t, s)}, and every kind of question about it? Read all its pages in ${dir} (01.md and on). Don't change them, don't write new pages, and don't explain anything here in the chat.\n\n` +
    whereWords(t, s, here, found, filesOf(s), outside) +
    levelWords(s.title, !!outside) +
    nextTo(s, steps) +
    `${checkWords(dir, s.title, found)}\nBe strict: my exam depends on it. When the list is saved, just say "The list is ready".`
  );
}
const link = (n: string) => n.replace(/^\[\[|\]\]$/g, "");
const filesOf = (s: Step) => ({ notes: (s.notes ?? []).map(link), questions: s.questions ? [link(s.questions)] : [] });
