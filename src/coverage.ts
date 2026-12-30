import { api, readJson, writeJson, type TutorialPage } from "./api";
import { alike, fits, stems, type Heads } from "./topicFiles";

/** What a tutorial covers. Before the first page the agent writes a list of everything there is
 *  to know about the topic, with the page that teaches it, in coverage.txt beside the pages.
 *  The reader sees it, so that nothing is left out without them knowing.
 *
 *      The product rule for logs | notes/logs.md | 05
 *      question: solve $2^x = 7$ | past-questions/2023.md, question 2 | 06
 *      level: as hard as in my course: two bases in one equation | past-questions/2023.md | 07
 *      Logs of complex numbers | outside: OpenStax | left out: needs polar form first
 */

export const COVER = "coverage.txt";
const HEADS = "headings.json";

export interface Item {
  text: string;
  /** A kind of question, not an idea or a rule. */
  question: boolean;
  /** Not a new kind, but how hard the questions get: the hardest of the course, and one step harder. */
  level?: boolean;
  /** Where it comes from: a file of the reader, or outside. */
  from: string;
  /** The page that teaches it, such as "05.md". */
  page?: string;
  /** Why it isn't in the tutorial. */
  left?: string;
}

const LEFT = /^\W*(?:left\s*out|not\s+(?:taught|covered|included|yet)|skipped|missing|none|later|next tutorial)\b\W*/i;
const PAGE = /^\W*(?:pages?\W*|p\.?\s*)?0*(\d{1,3})([a-z]?)(?:\.md)?\b/i;
const KIND = /^\W*(?:kind of )?questions?\s*:\s*/i;
const HARD = /^\W*(?:level|how hard)\s*:\s*/i;

/** One line of the list. Agents also write it as a table or with dashes in front. */
function itemOf(line: string): Item | null {
  let s = line.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/, "");
  if (/^\|.*\|$/.test(s)) s = s.slice(1, -1).trim();
  if (!s || /^(#|```|<!--)/.test(s) || /^[\s|:-]+$/.test(s)) return null;
  // a "|" without spaces round it belongs to the maths
  const cells = s.split(/\s\|(?=\s|$)/).map((c) => c.trim());
  if (cells.length < 2) return null;
  const last = cells[cells.length - 1];
  if (/^\**(page|where|taught|tutorial page)\b[^|]{0,20}$/i.test(last) && !/\d/.test(last)) return null; // the head of a table
  const at = PAGE.exec(last);
  const known = !!at || LEFT.test(last) || !last;
  const from = cells.length > 2 ? cells[cells.length - 2] : known ? "" : last;
  const text = (cells.length > 2 ? cells.slice(0, -2).join(" | ") : cells[0]).replace(/^\*\*|\*\*$/g, "").trim();
  if (!text) return null;
  const level = HARD.test(text);
  const item: Item = { text: text.replace(level ? HARD : KIND, ""), question: level || KIND.test(text), from };
  if (level) item.level = true;
  if (at) item.page = `${at[1].padStart(2, "0")}${at[2].toLowerCase()}.md`;
  else if (LEFT.test(last)) item.left = last.replace(LEFT, "").trim();
  return item;
}
export const itemsOf = (text: string) => text.split(/\r?\n/).flatMap((l) => itemOf(l) ?? []);

export interface Covered {
  /** On a page that is there. */
  taught: Item[];
  /** Promised for a page that isn't there. */
  coming: Item[];
  /** Left out by the agent, with its reason, or never given a page. */
  left: Item[];
  /** In the reader's own files, but neither on the list nor in the words of a page. */
  unseen: Heads[];
}
/** `heads`: the headings Rhetoric found in the reader's files. The agent's list may have missed some. */
export function covered(items: Item[], heads: Heads[], pages: TutorialPage[]): Covered {
  const there = new Set(pages.map((p) => p.file));
  const said = [...new Set(stems(`${pages.map((p) => p.text).join(" ")} ${items.map((i) => i.text).join(" ")}`))];
  const inWords = (h: string) => stems(h).every((w) => alike(w, said) > 0);
  return {
    taught: items.filter((i) => i.page && there.has(i.page)),
    coming: items.filter((i) => i.page && !there.has(i.page)),
    left: items.filter((i) => !i.page),
    unseen: heads.filter((h) => !inWords(h.title) && !items.some((i) => fits(i.text, h.title) >= 0.75)),
  };
}

/** Everything a finished tutorial doesn't teach. */
export const gapsOf = (c: Covered): { text: string; from: string; why: string }[] => [
  ...c.left.map((i) => ({ text: i.text, from: i.from, why: i.left ?? "" })),
  ...c.coming.map((i) => ({ text: i.text, from: i.from, why: "its page never came" })),
  ...c.unseen.map((h) => ({ text: h.title, from: h.where, why: "a heading in your files that this tutorial doesn't mention" })),
];

/** What is on disk for one tutorial: the agent's list, and the headings to compare it with. */
export async function readCover(dir: string): Promise<{ text: string; heads: Heads[] }> {
  const [text, heads] = await Promise.all([api.readText(`${dir}/${COVER}`).catch(() => ""), readJson<Heads[]>(`${dir}/${HEADS}`, [])]);
  return { text, heads: Array.isArray(heads) ? heads : [] };
}
export const saveHeads = (dir: string, heads: Heads[]) => writeJson(`${dir}/${HEADS}`, heads);

/** These get pages of their own now. The agent corrects the numbers when it has written them. */
export function givePages(text: string, wanted: { text: string; from: string }[], first: number): string {
  const page = (i: number) => String(first + i).padStart(2, "0");
  const done = new Set<string>();
  const lines = text.split(/\r?\n/).map((l) => {
    const i = itemOf(l);
    const at = i ? wanted.findIndex((w) => w.text === i.text) : -1;
    if (at < 0) return l;
    done.add(i!.text);
    return `${i!.level ? "level: " : i!.question ? "question: " : ""}${i!.text} | ${i!.from || "my files"} | ${page(at)}`;
  });
  const fresh = wanted.flatMap((w, i) => (done.has(w.text) ? [] : [`${w.text} | ${w.from || "my files"} | ${page(i)}`]));
  return `${[...lines, ...fresh].filter((l, i, all) => l.trim() || i < all.length - 1).join("\n").trim()}\n`;
}

/** The kinds of question a tutorial worked out, to practise next. How hard they get comes last. */
export const kindsOf = (items: Item[]) => [...items.filter((i) => i.question && !i.level), ...items.filter((i) => i.level)].map((i) => i.text);
