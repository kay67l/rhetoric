import type { PDFDocumentProxy } from "pdfjs-dist";
import { api, isOffice, isPdf, type Entry, type Track } from "./api";
import { nameOf, savePages, sourceOf } from "./chapter";
import type { Step } from "./path";
import { usePdf } from "./pdfDocs";
import { practiceDirs } from "./practiceFiles";

/** Finding a topic in the reader's own files: the sections of their books, their notes, and
 *  the questions they have about it. The headings in there are what a tutorial must not miss. */

/* ---------- does a heading fit a topic? ---------- */

const SKIP = new Set("a an and the of in on to for with by or from its their using use introduction intro basic basics general chapter section unit part overview review summary problems exercises methods method theory theorem law laws principles equivalent".split(" "));
/** Words of a heading that only say what kind of section it is. */
const EMPTY = new Set("example exercise problem question solution answer objective outcome learning aim goal reference reading further contents table figure page key term self test quiz case note more worked practice revision recap homework assignment tutorial lecture week day date title agenda thank thanks conclusion warm conceptual check point source tag related link see also todo".split(" "));
const ODD: [RegExp, string][] = [[/^matrices$/, "matrix"], [/^(ind|vert)ices$/, "$1ex"], [/^(ax|analys|bas)es$/, "$1is"], [/ies$/, "y"], [/(ss|x|ch|sh)es$/, "$1"], [/([^su])s$/, "$1"]];
const stem = (w: string) => {
  const hit = ODD.find(([r]) => r.test(w));
  return hit ? w.replace(hit[0], hit[1]) : w;
};
export const stems = (s: string) => {
  const all = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // Thévenin is Thevenin
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !/^\d+$/.test(w));
  const main = all.filter((w) => !SKIP.has(w));
  return [...new Set((main.length ? main : all).map(stem))];
};
const rootOf = (w: string) => w.replace(/(ances?|ors?|ers?|ivity|ive|ion|ing|al)$/, "");
/** The same word counts in full, a relative such as "inductor" and "inductance" for half. */
export const alike = (a: string, list: string[]) => (list.includes(a) ? 1 : list.some((b) => rootOf(a).length > 4 && rootOf(a) === rootOf(b)) ? 0.5 : 0);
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

/* ---------- books and slides ---------- */

interface Heading {
  title: string;
  from: number;
  to: number;
  /** The headings under this one. */
  inside?: string[];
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
    const inside = flat.slice(i + 1, next ? flat.indexOf(next) : undefined).map((x) => x.title);
    return { title: h.title, from: h.from, to: Math.max(h.from, (next?.from ?? doc.numPages + 1) - 1), inside };
  });
}

/** A whole section, also a long one: what the agent doesn't get to see, the reader never hears about. */
const MOST_PAGES = 80;
/** For a second book, which only adds to the first. */
const MORE_PAGES = 30;
/** Pages in one file, and at most as many when they are pictures. */
const PIECE = 30;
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

const EXERCISES = /\b(exercises?|problems?|practice|questions|review|self[- ]?test|test yourself)\b/i;
/** The exercises that go with a section: right after it, or at the end of the chapter around it. The hardest questions are there. */
export function exercisesOf(list: Heading[], part: Heading): Heading | null {
  const own = list.filter((h) => h !== part && EXERCISES.test(h.title) && !/answer|solution/i.test(h.title));
  if (own.some((h) => h.from >= part.from && h.to <= part.to)) return null; // they are in the section itself
  const after = own.filter((h) => h.from >= part.to).sort((a, b) => a.from - b.from || a.to - b.to);
  const chapter = list.filter((h) => h.from <= part.from && h.to >= part.to && h.to - h.from > part.to - part.from).sort((a, b) => a.to - a.from - (b.to - b.from))[0];
  return after.find((h) => (chapter ? h.to <= chapter.to : h.from <= part.to + 1)) ?? null;
}

const flatten = (e: Entry[]): Entry[] => e.flatMap((x) => (x.is_dir ? flatten(x.children) : [x]));
/** Something the tutorial must not miss, and the file it is in. */
export interface Heads {
  title: string;
  where: string;
}
export interface Found {
  /** For the request: where to read. */
  words: string;
  /** For the reader: "pages 41 to 46 of the book". */
  short: string;
  /** How many pages the reader's own course has about it. */
  pages: number;
  /** The same topic in another Track's books, for what this course leaves out. */
  elsewhere?: string;
  /** The headings under this topic in the reader's books, slides and notes. */
  heads: Heads[];
  /** Notes and questions about it that nobody linked to the topic, as paths in the Track. */
  notes: string[];
  questions: string[];
  /** For the request: past papers, problem sheets and the exercises of the book, saved as text. */
  asked?: string;
  /** The syllabus of the course. */
  outline: string[];
}
const MOST_BOOKS = 12;

interface Hit {
  t: Track;
  rel: string;
  parts: Heading[];
  exercises: Heading[];
  score: number;
  pages: number;
}
const openBook = (rel: string) => usePdf(rel, async () => api.readBytes(isOffice(rel) ? await api.convertOffice(rel) : rel), () => undefined);
const inTrack = (t: Track, rel: string) => (t.rel && rel.startsWith(`${t.rel}/`) ? rel.slice(t.rel.length + 1) : rel);
/** Every file of a Track. A vault that is one Track gives only its sources and notes: the rest can be anything. */
async function filesOf(t: Track): Promise<string[]> {
  const dirs = t.rel ? [t.rel] : [t.sources ?? "sources", t.notes ?? "notes"];
  const lists = await Promise.all([...dirs, ...(t.sources && t.rel && !t.sources.startsWith(`${t.rel}/`) ? [t.sources] : [])].map((d) => api.listTree(d).catch(() => [])));
  return [...new Set(lists.flatMap(flatten).map((e) => e.rel))].filter((r) => !/(^|\/)\./.test(r));
}

/** Every book of a Track that has something about the topic, the best one first. */
async function hits(t: Track, s: Step, until: number): Promise<Hit[]> {
  const inSources = `${t.sources ?? `${t.rel ? `${t.rel}/` : ""}sources`}/`;
  const files = (await filesOf(t)).filter((r) => (isPdf(r) || isOffice(r)) && !/past[-_ ]?(questions|papers)\//i.test(r));
  const linked = (s.notes ?? []).map((n) => files.find((f) => f.endsWith(n.replace(/^\[\[|\]\]$/g, "").split(/[|#]/)[0]))).filter((x): x is string => !!x);
  const near = (f: string) => fits(nameOf(f), s.title) + (f.startsWith(inSources) ? 0.05 : 0);
  const order = [...new Set([...linked, ...files.sort((a, b) => near(b) - near(a))])].slice(0, MOST_BOOKS);
  const out: Hit[] = [];
  for (const rel of order) {
    if (Date.now() > until) break;
    const p = openBook(rel);
    try {
      // a book with a password, or one that doesn't open, is passed over
      const doc = await Promise.race([p.doc, new Promise<never>((_, no) => window.setTimeout(() => no(new Error("too slow")), 20_000))]);
      const list = await headings(doc);
      // short hand-outs and slides are often about one topic as a whole
      if (doc.numPages <= 60) list.push({ title: nameOf(rel), from: 1, to: doc.numPages, inside: list.map((h) => h.title) });
      const hit = choose(list, s.title);
      if (hit) out.push({ t, rel, parts: hit.parts, exercises: [...new Set(hit.parts.flatMap((x) => exercisesOf(list, x) ?? []))], score: hit.score + (linked.includes(rel) ? 0.15 : 0), pages: doc.numPages });
    } catch {
      /* the next book */
    } finally {
      p.release();
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
/** Share the pages out: a short section leaves what it doesn't need to a long one. */
export function shareOut(needs: number[], most: number): number[] {
  const out = needs.map(() => 0);
  let left = most;
  const order = needs.map((n, i) => ({ n, i })).sort((a, b) => a.n - b.n);
  order.forEach(({ n, i }, k) => {
    out[i] = Math.min(n, Math.max(1, Math.floor(left / (order.length - k))));
    left -= out[i];
  });
  return out;
}
/** One file that can't be read is no reason to stop a whole tutorial. */
const goOn = (said: string, rel: string) => said.replace(/If you can't see pictures, say so and stop; don't guess what they say\./, `If you can't see pictures, go on without them, don't guess what they say, and put "${nameOf(rel)}, a scan I couldn't read" on your list as left out.`);
/** The pages of a hit as text for the agent, and in words for the reader. */
async function take(h: Hit, title: string, most: number) {
  const p = openBook(h.rel);
  try {
    const doc = await p.doc;
    const words: string[] = [];
    const each = shareOut(h.parts.map((x) => x.to - x.from + 1), most);
    let scan = false;
    for (const [k, x] of h.parts.entries()) {
      let to = x.from - 1;
      const saved: string[] = [];
      for (const end = x.from + each[k] - 1; to < end && !(scan && saved.length); ) {
        const [a, b] = [to + 1, Math.min(end, to + PIECE)];
        const said = goOn(await savePages(doc, h.rel, a, b), h.rel);
        scan = /is a scan/.test(said);
        saved.push(`${b - a + 1 < x.to - x.from + 1 ? `Pages ${a} to ${b}: ` : ""}${said}`);
        to = b;
      }
      const source = sourceOf({ track: h.t, title, rel: h.rel, from: x.from, to, pages: h.pages });
      const rest = to < x.to ? ` This part goes on to page ${x.to}, which is not in those files. Read pages ${to + 1} to ${x.to} in ${await api.absPath(h.rel)} too. If you can't open it, put what its headings name on your list anyway.` : "";
      words.push(`${source} ("${x.title}"). ${saved.join(" ")}${rest}`);
    }
    const tasks: string[] = [];
    for (const x of h.exercises.slice(0, 2)) {
      const to = Math.min(x.to, x.from + PAPER_PAGES - 1);
      tasks.push(`${sourceOf({ track: h.t, title, rel: h.rel, from: x.from, to, pages: h.pages })} ("${x.title}"). ${goOn(await savePages(doc, h.rel, x.from, to), h.rel)}`);
    }
    const span = (x: Heading) => (x.from === x.to ? `${x.from}` : `${x.from} to ${x.to}`);
    return {
      words: words.join(" And also "),
      short: `${h.parts.map((x) => `“${x.title}”`).join(" and ")} in ${nameOf(h.rel)}, page${h.parts.length > 1 || h.parts[0].to > h.parts[0].from ? "s" : ""} ${h.parts.map(span).join(" and ")}`,
      pages: h.parts.reduce((n, x) => n + x.to - x.from + 1, 0),
      tasks,
      heads: h.parts.flatMap((x) => [...(h.parts.length > 1 ? [x.title] : []), ...(x.inside ?? [])]).map((title) => ({ title, where: inTrack(h.t, h.rel) })),
    };
  } finally {
    p.release();
  }
}

/* ---------- past papers and problem sheets ---------- */

/** Files made of questions: a past paper, an assignment, "Tutorial sheet 3". */
const PAPER = /past[-_ ]?(questions|papers)\/|(^|[/\s_-])(past[-_ ]?(questions?|papers?)|problem[-_ ]?(sets?|sheets?)|problems|exercises?|assignments?|worksheets?|home ?works?|tutorial[-_ ]?(sheets?|questions?|\d+)|exams?|mid[-_ ]?sem\w*|end[-_ ]?of[-_ ]?sem\w*|quiz(zes)?)([\s_-][^/]*)?\.\w+$/i;
export const isPaper = (rel: string) => PAPER.test(rel) && (isPdf(rel) || isOffice(rel));
const MOST_PAPERS = 5;
/** Pages read of one paper, and of all of them. */
const PAPER_PAGES = 12;
const ALL_PAPERS = 40;
/** Where in a long collection of papers the topic comes up most. */
export function bestRun(words: string[], topic: string, most: number): number {
  const own = stems(topic).filter((w) => w.length > 3);
  const on = words.map((w) => (own.some((x) => alike(x, stems(w)) > 0) ? 1 : 0));
  let best = 0;
  const sum = (i: number) => on.slice(i, i + most).reduce<number>((a, b) => a + b, 0);
  for (let i = 1; i + most <= on.length; i++) if (sum(i) > sum(best)) best = i;
  return best;
}
/** The reader's past papers and problem sheets as text: they show how hard the questions really get. */
async function papersAbout(t: Track, topic: string, until: number): Promise<string[]> {
  const files = (await filesOf(t)).filter(isPaper);
  const past = await api.listTree(`${t.rel ? `${t.rel}/` : ""}past-questions`).then((e) => flatten(e).map((x) => x.rel).filter((r) => isPdf(r) || isOffice(r)), () => []);
  // about this topic first, then the newest: their names begin or end with the year
  const year = (f: string) => Number(/(?:19|20)\d\d/.exec(nameOf(f))?.[0] ?? 0);
  const order = [...new Set([...files, ...past])].sort((a, b) => Number(fits(nameOf(b), topic) >= 0.45) - Number(fits(nameOf(a), topic) >= 0.45) || year(b) - year(a) || a.localeCompare(b));
  const out: string[] = [];
  let left = ALL_PAPERS;
  for (const rel of order) {
    if (out.length === MOST_PAPERS || left < 1 || Date.now() > until) break;
    const p = openBook(rel);
    try {
      const doc = await Promise.race([p.doc, new Promise<never>((_, no) => window.setTimeout(() => no(new Error("too slow")), 15_000))]);
      if (doc.numPages > 200) continue; // a book of problems: its table of contents was looked at already
      const most = Math.min(PAPER_PAGES, left);
      let from = 1;
      if (doc.numPages > most) {
        const words: string[] = [];
        for (let n = 1; n <= doc.numPages; n++) words.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" "));
        from = bestRun(words, topic, most) + 1;
      }
      const to = Math.min(doc.numPages, from + most - 1);
      out.push(`${sourceOf({ track: t, title: topic, rel, from, to, pages: doc.numPages })}. ${goOn(await savePages(doc, rel, from, to), rel)}`);
      left -= to - from + 1;
    } catch {
      /* the next paper */
    } finally {
      p.release();
    }
  }
  return out;
}

/* ---------- notes and questions ---------- */

const OURS = /(^|\/)(path|schema|index|log|skills|readme)\.md$|-tutorial\.md$|\/(maps|reading|explained|quizzes|flashcards)\//i;
const OUTLINE = /(outline|syllabus|roadmap|scheme|course[-_ ]?content)[^/]*$/i;
/** The headings of a note that belong to the topic: all of them when the whole note is about it. */
export function headsIn(text: string, name: string, topic: string): string[] | null {
  const all = [...text.replace(/^```[\s\S]*?^```/gm, "").matchAll(/^(#{1,4})\s+(.+?)\s*#*$/gm)].map((m) => ({ level: m[1].length, title: m[2].replace(/[*_`]|\[\[|\]\]/g, "").trim() }));
  if (fits(name, topic) >= 0.45 || (all[0]?.level === 1 && fits(all[0].title, topic) >= 0.45)) return all.map((h) => h.title);
  const at = all.map((h, i) => ({ i, score: fits(h.title, topic) })).sort((a, b) => b.score - a.score)[0];
  if (!at || at.score < 0.6) return null;
  const rest = all.slice(at.i + 1);
  const end = rest.findIndex((h) => h.level <= all[at.i].level);
  return [all[at.i], ...(end < 0 ? rest : rest.slice(0, end))].map((h) => h.title);
}
async function notesAbout(t: Track, topic: string): Promise<Pick<Found, "heads" | "notes" | "questions" | "outline">> {
  const bank = `${t.rel ? `${t.rel}/` : ""}${practiceDirs(t).questions}/`;
  const files = (await filesOf(t)).filter((r) => /\.md$/i.test(r) && !OURS.test(r));
  const out: Pick<Found, "heads" | "notes" | "questions" | "outline"> = { heads: [], notes: [], questions: [], outline: files.filter((f) => OUTLINE.test(f)).map((f) => inTrack(t, f)).slice(0, 3) };
  const near = files.filter((f) => !OUTLINE.test(f)).sort((a, b) => fits(nameOf(b), topic) - fits(nameOf(a), topic)).slice(0, 80);
  const texts = await Promise.all(near.map((f) => api.readText(f).catch(() => "")));
  near.forEach((f, i) => {
    const heads = headsIn(texts[i].slice(0, 200_000), nameOf(f), topic);
    if (!heads) return;
    const rel = inTrack(t, f);
    if (f.startsWith(bank) || /past[-_ ]?(questions|papers)\//i.test(f)) return void (out.questions.length < 6 && out.questions.push(rel));
    if (out.notes.length === 8) return;
    out.notes.push(rel);
    out.heads.push(...heads.map((title) => ({ title, where: rel })));
  });
  return out;
}

/** Headings that say nothing by themselves, twice the same, or only the topic again. */
export function worthTeaching(heads: Heads[], topic: string): Heads[] {
  const own = stems(topic);
  const seen = new Set<string>();
  return heads
    .map((h) => ({ ...h, title: h.title.replace(/^(?:chapter|section|unit|lecture|week|slide)?\s*[\d.]+[:.)]?\s+/i, "").trim() }))
    .filter((h) => {
      const w = stems(h.title);
      const key = [...w].sort().join(" ");
      const says = w.some((x) => !SKIP.has(x) && !EMPTY.has(x) && alike(x, own) < 1);
      if (!says || seen.has(key) || h.title.length > 110) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 60);
}

/** The parts of the reader's files that are about this topic. Books are saved as text for the agent: the
 *  best one of the course, a second one, and one from another Track when `others` are given. */
export async function findInBooks(t: Track, s: Step, others: Track[] = []): Promise<Found | null> {
  const [own, written, papers] = await Promise.all([
    hits(t, s, Date.now() + 40_000),
    notesAbout(t, s.title).catch(() => ({ heads: [], notes: [], questions: [], outline: [] })),
    papersAbout(t, s.title, Date.now() + 30_000).catch(() => []),
  ]);
  const second = own.slice(1).find((h) => h.score >= 0.6);
  const parts = [];
  for (const [h, most] of [[own[0], MOST_PAGES], [second, MORE_PAGES]] as const) if (h) parts.push(await take(h, s.title, most).catch(() => null));
  const mine = parts.filter((x) => !!x);
  // the other Tracks only when they are clearly about the same thing
  let other: Hit | undefined;
  const until = Date.now() + 15_000;
  for (const o of others.filter((o) => o.id !== t.id)) {
    if (Date.now() > until) break;
    const h = (await hits(o, { ...s, notes: undefined }, until))[0];
    if (h && h.score >= 0.75 && h.score > (other?.score ?? 0)) other = h;
  }
  const more = other && (await take(other, s.title, MORE_PAGES).catch(() => null));
  if (!mine.length && !more && !written.notes.length && !written.questions.length && !written.outline.length && !papers.length) return null;
  const short = [...mine, ...(more ? [more] : [])].map((x) => x.short);
  if (written.notes.length) short.push(`your note${written.notes.length > 1 ? "s" : ""} ${written.notes.slice(0, 3).map((n) => `“${nameOf(n)}”`).join(", ")}${written.notes.length > 3 ? ` and ${written.notes.length - 3} more` : ""}`);
  const tasks = mine.flatMap((x) => x.tasks);
  return {
    ...written,
    asked: [tasks.length && `The exercises of my book: ${tasks.join(" And ")}`, papers.length && `My past papers and problem sheets: ${papers.join(" And ")}`].filter(Boolean).join(" ") || undefined,
    words: mine.map((x) => x.words).join(" And in another book: "),
    short: short.join(", and "),
    pages: mine.reduce((n, x) => n + x.pages, 0),
    elsewhere: more ? `${other!.t.name}: ${more.words}` : undefined,
    heads: worthTeaching([...written.heads, ...mine.flatMap((x) => x.heads)], s.title),
  };
}
