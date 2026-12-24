import type { PDFDocumentProxy } from "pdfjs-dist";
import { api, isOffice, type Track } from "./api";
import { practiceDirs, slug, today } from "./practiceFiles";

/** What happens when a chapter is finished: Rhetoric offers to check what
 *  stayed. It only ever offers; the agent starts when a button is pressed. */

export interface Chapter {
  title: string;
  from: number;
  to: number;
}

/** Something that was just studied: pages of a book, or a step on the path. */
export interface Studied {
  track?: Track;
  title: string;
  /** The PDF or slides, with the pages. */
  rel?: string;
  from?: number;
  to?: number;
  pages?: number;
  /** Notes about it, when there is no book. */
  notes?: string[];
}
export const offerCheck = (s: Studied) => window.dispatchEvent(new CustomEvent<Studied>("rhetoric-chapter", { detail: s }));
export const offerExplain = (s: Studied) => window.dispatchEvent(new CustomEvent<Studied>("rhetoric-explain", { detail: s }));

/* ---------- chapters in a book ---------- */

type Item = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

/** The chapters in the book's own table of contents. Parts are opened, sections are not. */
function level(items: Item[]): Item[] {
  if (items.length === 1 && items[0].items.length) return level(items[0].items);
  return items.flatMap((i) => (/^\s*part\b/i.test(i.title) && i.items.length ? level(i.items) : [i]));
}

export async function chaptersOf(doc: PDFDocumentProxy, rel: string): Promise<Chapter[]> {
  const whole = doc.numPages <= 60 ? [{ title: nameOf(rel), from: 1, to: doc.numPages }] : [];
  if (isOffice(rel)) return whole; // slides: every slide title is in the outline
  const outline = await doc.getOutline().catch(() => null);
  if (!outline?.length) return whole;
  const starts: { title: string; from: number }[] = [];
  for (const i of level(outline)) {
    try {
      const dest = typeof i.dest === "string" ? await doc.getDestination(i.dest) : i.dest;
      if (!dest) continue;
      const at = typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0]);
      const title = i.title.replace(/\s+/g, " ").trim();
      if (title) starts.push({ title, from: at + 1 });
    } catch {
      /* a broken entry */
    }
  }
  starts.sort((a, b) => a.from - b.from);
  const list = starts
    .map((s, i) => ({ ...s, to: Math.max(s.from, (starts[i + 1]?.from ?? doc.numPages + 1) - 1) }))
    .filter((c) => !/^(cover|title page|contents|table of contents|index|copyright.*|front matter|back matter|bibliography|references|preface.*|foreword|dedication|acknowledge?ments?|about the authors?)$/i.test(c.title));
  // An outline with an entry for every page is no list of chapters.
  return list.length && list.reduce((n, c) => n + c.to - c.from + 1, 0) / list.length >= 3 ? list : whole;
}

export const nameOf = (rel: string) => (rel.split("/").pop() ?? rel).replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim();

/* ---------- what was read ---------- */

interface Read {
  seen: number[];
  /** First pages of the chapters that were already offered. */
  asked: number[];
  /** First pages of the chapters where "Guess first" was offered. */
  guess?: number[];
  /** Where the last finished chapter ended, for books without a table of contents. */
  upTo?: number;
  at: number;
}
const KEY = "rhetoric.read";
const all = (): Record<string, Read> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Read>;
  } catch {
    return {};
  }
};
export const readIn = (rel: string): Read => all()[rel] ?? { seen: [], asked: [], at: 0 };
function change(rel: string, f: (r: Read) => void) {
  const map = all();
  const r = map[rel] ?? { seen: [], asked: [], at: 0 };
  f(r);
  r.at = Date.now();
  map[rel] = r;
  const keep = Object.entries(map).sort((a, b) => b[1].at - a[1].at).slice(0, 80);
  localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep)));
}
export const markSeen = (rel: string, page: number) => change(rel, (r) => !r.seen.includes(page) && r.seen.push(page));
export const markAsked = (rel: string, c: Chapter) => change(rel, (r) => !r.asked.includes(c.from) && r.asked.push(c.from));
export const markGuessed = (rel: string, c: Chapter) => change(rel, (r) => !r.guess?.includes(c.from) && (r.guess = [...(r.guess ?? []), c.from]));
export const markFinished = (rel: string, to: number) => change(rel, (r) => (r.upTo = to));

/** The chapter that ended just before (or on) this page, if most of it was read and it wasn't offered before. */
export function justFinished(chapters: Chapter[], page: number, r: Read): Chapter | null {
  const c = [...chapters].reverse().find((x) => (page === x.to && page === chapters[chapters.length - 1].to) || (page > x.to && page <= x.to + 2));
  if (!c || r.asked.includes(c.from)) return null;
  const pages = c.to - c.from + 1;
  const seen = r.seen.filter((p) => p >= c.from && p <= c.to);
  return pages >= 2 && seen.length >= pages * 0.6 && seen.some((p) => p >= c.to - 1) ? c : null;
}

/** The chapter that begins on this page, if none of it was read yet. Only for books with chapters. */
export function justBegun(chapters: Chapter[], page: number, r: Read): Chapter | null {
  const c = chapters.length > 1 ? chapters.find((x) => x.from === page && x.to > x.from) : undefined;
  if (!c || r.guess?.includes(c.from) || r.asked.includes(c.from)) return null;
  return r.seen.some((p) => p > c.from && p <= c.to) ? null : c;
}

/** What is about to be read: the chapter this page is in, the first one when still in front of it, or the next pages. */
export function chapterAhead(chapters: Chapter[], page: number, pages: number): Chapter {
  const c = chapters.find((x) => x.from <= page && page <= x.to) ?? (chapters[0]?.from > page ? chapters[0] : undefined);
  return c ?? { title: "", from: page, to: Math.min(pages, page + 14) };
}

/** The chapter being read, or the pages since the last one that was finished. */
export function chapterAt(chapters: Chapter[], page: number, rel: string): Chapter {
  const c = [...chapters].reverse().find((x) => x.from <= page && page <= x.to);
  if (c) return c;
  const from = (readIn(rel).upTo ?? 0) + 1;
  return { title: "", from: from <= page ? from : Math.max(1, page - 20), to: page };
}

/* ---------- giving the pages to the agent ---------- */

const MAX_PICTURES = 30;

/** Write the text of these pages to a file any agent can read. Scanned pages have no text and are saved as pictures. */
export async function savePages(doc: PDFDocumentProxy, rel: string, from: number, to: number): Promise<string> {
  await api.clearReading().catch(() => undefined);
  const base = `.rhetoric/reading/${slug(nameOf(rel))}-p${from}-${to}`;
  const parts: string[] = [];
  let letters = 0;
  for (let n = from; n <= to; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    const text = tc.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join("").replace(/[ \t]+/g, " ").trim();
    letters += text.length;
    parts.push(`## Page ${n}\n\n${text}`);
  }
  if (letters >= (to - from + 1) * 60) {
    await api.writeText(`${base}.md`, `# ${nameOf(rel)}, pages ${from} to ${to}\n\n${parts.join("\n\n")}\n`);
    return `The text of those pages is in ${await api.absPath(`${base}.md`)}. Maths and pictures may be missing from it, so look in the book itself for those.`;
  }
  const last = Math.min(to, from + MAX_PICTURES - 1);
  for (let n = from; n <= last; n++) {
    const page = await doc.getPage(n);
    const v = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: 1100 / v.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    await api.writeBase64(`${base}/page-${String(n).padStart(3, "0")}.jpg`, canvas.toDataURL("image/jpeg", 0.8).split(",")[1]);
    canvas.width = 0;
  }
  return `The book is a scan, so it has no text. The pages are saved as pictures in the folder ${await api.absPath(base)} (page-${String(from).padStart(3, "0")}.jpg and on${last < to ? `, up to page ${last}` : ""}). Look at them. If you can't see pictures, say so and stop; don't guess what they say.`;
}

const inTrack = (rel: string, t?: Track) => (t?.rel && rel.startsWith(`${t.rel}/`) ? rel.slice(t.rel.length + 1) : rel);

/** "pages 4 to 9 of sources/book.pdf", in words an agent and a person understand. */
export const sourceOf = (s: Studied) =>
  s.rel ? (s.from && s.to && !(s.from === 1 && s.to === s.pages) ? `${s.from === s.to ? `page ${s.from}` : `pages ${s.from} to ${s.to}`} of ${inTrack(s.rel, s.track)}` : inTrack(s.rel, s.track)) : s.notes?.length ? s.notes.join(", ") : "my notes and sources in this Track";

export const cardsRequest = (s: Studied, from: string, about = "") =>
  `Make 6 to 10 flashcards on "${s.title}"${about || ` from ${from}`}. Save them in ${practiceDirs(s.track).flashcards}/${slug(s.title)}.md (make the folder if needed) as "Q: ..." then "A: ..." lines with a blank line between cards. One idea per card, a short answer, and the source with its page at the end of the answer. If that file already has cards, keep them and add only what is missing.`;

/* ---------- explaining it aloud ---------- */

export const EXPLAINED = /\/explained\/[^/]+\.md$/i;
export const LEFT_OUT = /^#{2,4}\s+Left out/im;

/** Save what was said, and return the file and the request for the agent. */
export async function saveExplanation(s: Studied, said: string, from: string, speakFile: string): Promise<{ rel: string; prompt: string }> {
  const dir = `${s.track?.rel ? `${s.track.rel}/` : ""}${practiceDirs(s.track).questions}/explained`;
  const name = slug(s.title);
  const names = await api.listTree(dir).then((e) => e.filter((x) => !x.is_dir).map((x) => x.name), () => [] as string[]);
  const before = names.filter((n) => n.replace(/^\d{4}-\d\d-\d\d-/, "").replace(/(-\d+)?\.md$/, "") === name).sort().pop();
  let file = `${today()}-${name}.md`;
  for (let i = 2; names.includes(file); i++) file = `${today()}-${name}-${i}.md`;
  const rel = `${dir}/${file}`;
  await api.writeText(rel, `# Explained aloud: ${s.title}\n\nFrom memory, ${today()}. Checked against ${sourceOf(s)}.\n\n## What I said\n\n${said.trim()}\n\n## Check\n\n*Your agent fills this in.*\n`);
  const prompt =
    `I explained "${s.title}" out loud, from memory, to find out what I don't know yet. What I said is in ${await api.absPath(rel)} under "## What I said". A speech-to-text program wrote it down, so ignore spelling, grammar and words that only sound alike. ` +
    `Compare it with ${from}\n\n` +
    `In that same file, replace the line under "## Check" with:\n\n### Left out\nthe important things I didn't mention, most important first, at most six bullets, each with its page or note\n\n### Not right\nwhat I said, and what it should be (leave this heading out if everything was right)\n\n### Clear\none or two things I explained well\n\n### Say this next\none question that would show if I understand the biggest gap; don't answer it\n\n` +
    `Don't change "## What I said" and don't write my explanation again for me. Write maths as LaTeX between dollar signs.` +
    (before ? ` I explained this before, in ${await api.absPath(`${dir}/${before}`)}: say in one line which of its gaps are closed now.` : "") +
    ` Then write what you would say to me out loud to ${await api.absPath(speakFile)}: 2 to 4 short plain sentences that start with what I left out, with no symbols, LaTeX or headings.`;
  localStorage.setItem(ASKED, JSON.stringify({ rel, prompt }));
  return { rel, prompt };
}

const ASKED = "rhetoric.explained";
/** The request again, for when the agent wasn't ready or was closed. */
export async function askedFor(rel: string): Promise<string> {
  try {
    const last = JSON.parse(localStorage.getItem(ASKED) ?? "null") as { rel: string; prompt: string } | null;
    if (last?.rel === rel) return last.prompt;
  } catch {
    /* ask afresh */
  }
  return `I explained a topic out loud, from memory. What I said is in ${await api.absPath(rel)} under "## What I said", and above it stands what to compare it with. Under "## Check" write "### Left out" (what I didn't mention, most important first, with pages), "### Not right", "### Clear", and "### Say this next" (one question, without the answer). Don't change "## What I said".`;
}
