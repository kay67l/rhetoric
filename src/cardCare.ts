import { api, readJson, writeJson, type Card, type Track } from "./api";
import { practiceDirs, slug } from "./practiceFiles";
import { addDays, today, type Grade, type Reviews, type ReviewState } from "./study";

/** Two ends of a pack of cards, where going on as before is no use:
 *   - easy ones, right three times in a row: two or more of them become one
 *     harder question about how they hang together, and rest behind it
 *   - stubborn ones, missed three times in a row: they need time on the idea,
 *     not another turn */

/** One card more, in the cards about this topic. */
export async function addCard(track: Track | undefined, topic: string, question: string, answer: string) {
  const rel = `${track?.rel ? `${track.rel}/` : ""}${practiceDirs(track).flashcards}/${slug(topic)}.md`;
  const before = await api.readText(rel).catch(() => `# ${topic}\n`);
  await api.writeText(rel, `${before.trimEnd()}\n\nQ: ${tidy(question)}\nA: ${tidy(answer)}\n`);
  return rel;
}
/** An empty line would end the card. */
const tidy = (s: string) => s.trim().replace(/\n\s*\n+/g, "\n");

/* ---------- easy: a harder question in their place ---------- */

export const EASY = 3;
export const isEasy = (r?: ReviewState) => !!r && !r.rest && r.reps >= EASY;

export interface Upgrade {
  /** The file with the harder question. */
  rel: string;
  /** The cards it stands for. */
  from: string[];
  since: number;
  /** The question is there, so the cards rest behind it. */
  ready?: boolean;
}
const UPGRADES = ".rhetoric/upgrades.json";
export const loadUpgrades = () => readJson<Upgrade[]>(UPGRADES, []);
export const saveUpgrades = (u: Upgrade[]) => writeJson(UPGRADES, u);
export const HARDER = /\/connected\/[^/]+\.md$/i;

export const MOST = 5;
/** Easy cards that could go together: those from one file, the largest group first. */
export function easyGroups(cards: Card[], reviews: Reviews): Card[][] {
  const by = new Map<string, Card[]>();
  for (const c of cards) if (isEasy(reviews[c.id])) by.set(c.rel, [...(by.get(c.rel) ?? []), c]);
  return [...by.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

async function newFile(track: Track | undefined, cards: Card[]) {
  const dir = `${track?.rel ? `${track.rel}/` : ""}${practiceDirs(track).flashcards}/connected`;
  const names = await api.listTree(dir).then((e) => e.map((x) => x.name), () => [] as string[]);
  const about = slug(cards[0].rel.split("/").pop()!.replace(/\.md$/i, ""));
  let file = `${about}.md`;
  for (let i = 2; names.includes(file); i++) file = `${about}-${i}.md`;
  return `${dir}/${file}`;
}

/** The reader wrote the harder question themselves. */
export async function upgradeByHand(track: Track | undefined, cards: Card[], question: string, answer: string) {
  const rel = await newFile(track, cards);
  await api.writeText(rel, `# Connected: ${cards.length} cards in one question\n\nQ: ${tidy(question)}\nA: ${tidy(answer)}\n`);
  await saveUpgrades([...(await loadUpgrades()), { rel, from: cards.map((c) => c.id), since: Date.now() }]);
}

/** The agent writes it. Returns the request. */
export async function upgradeByAgent(track: Track | undefined, cards: Card[]): Promise<string> {
  const rel = await newFile(track, cards);
  await saveUpgrades([...(await loadUpgrades()), { rel, from: cards.map((c) => c.id), since: Date.now() }]);
  return (
    `I know these ${cards.length} flashcards by heart now. Put them together into one harder question, about how these ideas affect each other:\n\n` +
    cards.map((c, i) => `${i + 1}. ${oneLine(c.question)}\n   Answer: ${oneLine(c.answer)}`).join("\n") +
    `\n\nA good question here can't be answered by reciting the cards one after another. It asks what happens to one thing when another changes, why both are needed, which one to use when, or what the first has to do with the last. ` +
    `But to answer it I must still need every fact on those cards, and the answer names each of them. ` +
    `Save it with your file-writing tool as ${await api.absPath(rel)}, in exactly this form: a line "Q: " with the question, and right under it a line "A: " with the answer in two to five sentences, without an empty line in between or inside the answer. ` +
    `Only one question. Write maths as LaTeX between dollar signs. Take the facts from the cards and from my notes in ${cards[0].rel}; don't change the cards themselves. ` +
    `Don't give the answer away in the chat: when the file is saved, just say "Your harder question is ready".`
  );
}

/** Let cards rest when their harder question has arrived, and wake them when it is gone.
 *  Returns new reviews and upgrades, or null when nothing changed. */
export function settle(cards: Card[], reviews: Reviews, upgrades: Upgrade[], now = Date.now()): { reviews: Reviews; upgrades: Upgrade[]; arrived: Upgrade[] } | null {
  const files = new Set(cards.map((c) => c.rel));
  const next = { ...reviews };
  const keep: Upgrade[] = [];
  const arrived: Upgrade[] = [];
  let changed = false;
  for (const u of upgrades) {
    if (!u.ready && files.has(u.rel)) {
      for (const id of u.from) if (next[id]) next[id] = { ...next[id], rest: u.rel };
      const done = { ...u, ready: true };
      keep.push(done);
      arrived.push(done);
      changed = true;
    } else if (!u.ready && now - u.since > 2 * 86_400_000) changed = true; // it never came
    else keep.push(u);
  }
  // a question that was deleted, or moved, can't stand for anything
  const standing = new Set(keep.filter((u) => u.ready).map((u) => u.rel));
  const known = new Set(cards.map((c) => c.id));
  for (const [id, r] of Object.entries(next)) {
    if (!r.rest || !known.has(id) || (standing.has(r.rest) && files.has(r.rest))) continue;
    next[id] = { ...r, rest: undefined };
    changed = true;
  }
  return changed ? { reviews: next, upgrades: keep.filter((u) => !u.ready || files.has(u.rel)), arrived } : null;
}

/** Answering the harder question: missed, and its cards come back; right, and they rest again. */
export function follow(reviews: Reviews, u: Upgrade | undefined, g: Grade, day = today()): Reviews {
  if (!u || g === "hard") return reviews;
  const next = { ...reviews };
  for (const id of u.from) {
    const r = next[id];
    if (!r) continue;
    next[id] = g === "again" ? { ...r, rest: undefined, due: day } : { ...r, rest: u.rel };
  }
  return next;
}

/* ---------- stubborn: work on the idea ---------- */

export const STUCK = 3;
export const isStuck = (r?: ReviewState) => (r?.wrong ?? 0) >= STUCK;

export interface Repair {
  day: string;
  /** How often it was worked on. */
  times: number;
  like: string;
  links: string;
  own: string;
}
export type Repairs = Record<string, Repair>;
const REPAIRS = ".rhetoric/repairs.json";
export const loadRepairs = () => readJson<Repairs>(REPAIRS, {});

/** Keep what was worked out with the card. It comes back tomorrow, as if new. */
export async function saveRepair(id: string, r: Omit<Repair, "day" | "times">, reviews: Reviews): Promise<{ repairs: Repairs; reviews: Reviews }> {
  const all = await loadRepairs();
  const repairs = { ...all, [id]: { like: r.like.trim(), links: r.links.trim(), own: r.own.trim(), day: today(), times: (all[id]?.times ?? 0) + 1 } };
  await writeJson(REPAIRS, repairs);
  const s = reviews[id];
  return { repairs, reviews: s ? { ...reviews, [id]: { ...s, wrong: 0, reps: 0, interval: 1, due: addDays(today(), 1) } } : reviews };
}

export const askMeAbout = (c: Card, again: boolean) =>
  `I have missed this flashcard from ${c.rel} three times in a row${again ? ", again, after I had already worked on it" : ""}: "${oneLine(c.question)}" (answer: "${oneLine(c.answer)}"). ` +
  (again
    ? `So the trouble is probably something underneath it that I never understood. Find out what: ask me short questions, one at a time, each about something simpler that this rests on, until we reach the thing I don't have. Then teach me that from the start, with the reason for each step, and come back up to the card.`
    : `Don't explain it yet. Ask me short questions, one at a time, and wait for my answer: what it reminds me of, what comes before it and what follows from it, and what would go wrong without it. Help only when I'm stuck, with a hint before an answer. Stop after about five questions, and say in one sentence what link I made.`);

/* ---------- a card that isn't needed ---------- */

/** The text without the card that starts on this line, or null when it isn't there any more. */
export function withoutCard(text: string, card: Pick<Card, "line" | "question" | "answer">): string | null {
  const lines = text.split("\n");
  const plain = (l = "") => l.trim().replace(/^[-*> ]+/, "").trim();
  const at = card.line - 1;
  const first = plain(lines[at]);
  const start = oneLine(card.question.split("\n")[0]);
  if (!start || !oneLine(first).includes(start)) return null;
  let end = at + 1;
  if (/^(\*\*Q:\*\*|Q:)/.test(first)) {
    // the same steps as in study.rs: up to "A:", then until an empty line or the next "Q:"
    while (end < lines.length && !/^(\*\*A:\*\*|A:)/.test(plain(lines[end])) && plain(lines[end])) end++;
    if (end < lines.length && plain(lines[end])) end++;
    while (end < lines.length && lines[end].trim() && !plain(lines[end]).startsWith("Q:")) end++;
  }
  if (!(lines[end] ?? "x").trim() && (at === 0 || !lines[at - 1].trim())) end++; // one empty line is enough
  lines.splice(at, end - at);
  return lines.join("\n");
}
export async function deleteCard(c: Card): Promise<boolean> {
  const text = await api.readText(c.rel);
  const next = withoutCard(text, c);
  if (next === null) return false;
  await api.writeText(c.rel, next);
  return true;
}

