import { useSyncExternalStore } from "react";
import { api } from "./api";
import { buddySay } from "./buddy";
import { sourceOf, type Studied } from "./chapter";
import { parseQuiz } from "./mistakes";
import { practiceDirs, slug, today } from "./practiceFiles";

/** Guess first: a few questions about a chapter before it is read. The reader
 *  guesses, reads, and writes down each answer where the book gives it. A wrong
 *  guess helps too, as long as the right answer is found soon after.
 *    1. writing:  the agent writes the questions
 *    2. guessing: the reader guesses, before reading
 *    3. reading:  the questions stay beside the book until the answers are found
 *  One per book, kept for as long as the reading takes. */

export type GuessStage = "writing" | "guessing" | "reading";
export interface Guess {
  book: string;
  title: string;
  from: number;
  to: number;
  pages: number;
  /** The file with the questions and what was written. */
  rel: string;
  source: string;
  want: number;
  stage: GuessStage;
  since: number;
  prompt: string;
  asked: { name: string; question: string }[];
  guesses: Record<string, string>;
  found: Record<string, { text: string; page: number }>;
  at: number;
  folded?: boolean;
}

const KEY = "rhetoric.guess";
let runs: Record<string, Guess> = {};
try {
  runs = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Guess>;
} catch {
  runs = {};
}
const subs = new Set<() => void>();
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
function put(book: string, g: Guess | null) {
  runs = { ...runs };
  if (g) runs[book] = g;
  else delete runs[book];
  localStorage.setItem(KEY, JSON.stringify(runs));
  subs.forEach((f) => f());
}
export const useGuess = (book: string) => useSyncExternalStore(subscribe, () => runs[book] ?? null);
export const patchGuess = (book: string, p: Partial<Guess>) => runs[book] && put(book, { ...runs[book], ...p });
export const endGuess = (book: string) => put(book, null);

export const offerGuess = (s: Studied) => window.dispatchEvent(new CustomEvent<Studied>("rhetoric-guess", { detail: s }));

export const GUESSES = /\/guesses\/[^/]+\.md$/i;

/** Start, and return the request for the agent. `pages` says where the pages can be read. */
export async function beginGuess(s: Studied, n: number, pages: string): Promise<string> {
  const dir = `${s.track?.rel ? `${s.track.rel}/` : ""}${practiceDirs(s.track).questions}/guesses`;
  const names = await api.listTree(dir).then((e) => e.map((x) => x.name), () => [] as string[]);
  const base = `${today()}-${slug(s.title)}`;
  let file = `${base}.md`;
  for (let i = 2; names.includes(file); i++) file = `${base}-${i}.md`;
  const rel = `${dir}/${file}`;
  const prompt =
    `I'm about to read "${s.title}" and I want to guess first. Write ${n} questions about the ideas that matter most in ${pages}\n\n` +
    `Each question must be answered in those pages, in the order they come up, short enough to answer in a sentence or two, and guessable by someone who hasn't read them yet: ask how something works, why, or what will happen, not for names or numbers. ` +
    `Don't give the answers away, in the questions or here in the chat, because I look for them myself while I read. ` +
    `Save them with your file-writing tool as ${await api.absPath(rel)} in exactly this format:\n\n# Guess first: ${s.title}\n\n### Q1\nthe question\n\n### Q2\nthe next question\n\n` +
    `Write maths as LaTeX between dollar signs. Rhetoric shows the questions beside the book. When the file is saved, just say "Your questions are ready".`;
  put(s.rel!, {
    book: s.rel!,
    title: s.title,
    from: s.from!,
    to: s.to!,
    pages: s.pages ?? s.to!,
    rel,
    source: sourceOf(s),
    want: n,
    stage: "writing",
    since: Date.now(),
    prompt,
    asked: [],
    guesses: {},
    found: {},
    at: 0,
  });
  return prompt;
}

/** What was typed must not look like a new question when the file is read back. */
const safe = (s: string) => s.trim().replace(/^(\s*)(#{1,6}\s)/gm, "$1\\$2");

function page(g: Guess): string {
  const rows = g.asked.map((q) => {
    const f = g.found[q.name];
    return `### ${q.name}\n${q.question}\n\n**My guess:** ${safe(g.guesses[q.name] ?? "") || "(no guess)"}\n${f ? `\n**What I found:** ${safe(f.text) || "(only the page)"} (page ${f.page})\n` : g.stage === "reading" ? "\n**What I found:** (not found yet)\n" : ""}`;
  });
  return `# Guess first: ${g.title}\n\nGuessed before reading ${g.source}, ${today()}.\n\n${rows.join("\n")}`;
}
export const saveGuess = (book: string) => (runs[book]?.asked.length ? api.writeText(runs[book].rel, page(runs[book])).catch(() => undefined) : Promise.resolve());

/** The end: ask the agent to compare the guesses, the answers found and the book. */
export async function checkGuess(g: Guess): Promise<string> {
  return (
    `Before I read ${g.source}, I guessed the answers to ${g.asked.length} questions, and while I read I wrote down what I found. It is all in ${await api.absPath(g.rel)}. ` +
    `Read that file and those pages. Then edit the same file: on a new line under each question write "**Check:** " and one or two sentences: whether what I found is right and complete, and what my guess had wrong, if anything. If I found nothing, give the answer and its page. ` +
    `Don't change the questions or what I wrote. Add a last line "revise:: " with what I should read again. Then just say "Checked".`
  );
}

/* ---------- waiting for the questions ---------- */

/** The book whose questions are on screen: they need no announcement. */
let onScreen = "";
export const guessOnScreen = (book: string) => void (onScreen = book);

const last: Record<string, string> = {};
async function look() {
  for (const g of Object.values(runs)) {
    if (g.stage !== "writing") continue;
    const text = await api.readText(g.rel).catch(() => "");
    const now = runs[g.book];
    if (!text || now?.rel !== g.rel || now.stage !== "writing") continue;
    const quiet = last[g.rel] === text;
    last[g.rel] = text;
    const asked = parseQuiz(g.rel, text).questions.filter((q) => q.question).map(({ name, question }) => ({ name, question }));
    // Take them when the file has stopped changing; an agent that stopped short still gave something to guess.
    if (!quiet || !asked.length || (asked.length < g.want && Date.now() - g.since < 20_000)) continue;
    delete last[g.rel];
    put(g.book, { ...now, asked, stage: "guessing", since: Date.now(), at: 0, folded: false });
    if (onScreen !== g.book) buddySay("Your questions are ready. Guess before you read.", "wow", 8000);
  }
}
export function watchGuesses() {
  const id = window.setInterval(() => void look(), 1200);
  return () => window.clearInterval(id);
}
