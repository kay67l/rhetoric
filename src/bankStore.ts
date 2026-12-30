import { api, readJson, writeJson, type Track } from "./api";
import { bankDir, bankRef, guard, levelOf, LEVELS, loadBanks, parseBank, quizRef, quizRefs, readBankRef, realQuestions, sameText, updateQuestion, withEarlier, type Bank, type BankQuestion, type Status } from "./banks";
import { isMock, loadMistakeReviews, loadQuizzes, MISTAKE_STEPS, parseQuiz, quizTopic, saveMistakeReviews, type Quiz, type QuizQuestion } from "./mistakes";
import { loadSteps } from "./path";
import { practiceDirs, slug, today } from "./practiceFiles";
import { sameTopic } from "./rating";
import { questionNext } from "./reviewPlan";
import { shuffle, topicOf } from "./shuffle";

/** The question bank is the store of every question, and a quiz is one sitting.
 *   - Questions that come from a quiz are put in the bank, in questions/more-<topic>.md.
 *     Files the reader or the agent wrote are only added to, never rewritten.
 *   - A quiz can take its questions from the bank. Each one carries a line
 *     "bank:: [[file]] Q3" that says where it belongs.
 *   - After marking, the answer and the mark go to the question in the bank: right is
 *     solved, right again on a later day is mastered, the rest comes back.
 *  The app does this itself; no agent is needed, and the quiz files stay as they are. */

const FILE = ".rhetoric/bank.json";
/** What is in the bank from each quiz: quiz file, question, how far it got. */
type Done = Record<string, Record<string, string>>;
const stateOf = (q: QuizQuestion) => q.verdict ?? "asked";

export interface Filed {
  added: number;
  updated: number;
}

// One after another: two of these at once would write over each other.
let line: Promise<unknown> = Promise.resolve();
const inLine = <T>(f: () => Promise<T>): Promise<T> => {
  const next = line.then(f, f);
  line = next.catch(() => undefined);
  return next;
};

export interface SyncOptions {
  /** A quiz the agent is still writing. */
  skip?: string;
  /** The quiz that was marked just now: its answers are from today. */
  live?: string;
}
/** Put what the quizzes of a Track have into its bank. Does nothing when it is all there. */
export const syncBank = (t: Track, o: SyncOptions = {}) => inLine(() => sync(t, o));

async function sync(t: Track, { skip, live }: SyncOptions): Promise<Filed> {
  const out: Filed = { added: 0, updated: 0 };
  const [quizzes, done] = await Promise.all([loadQuizzes(t), readJson<Done>(FILE, {})]);
  const open = quizzes
    .filter((z) => z.rel !== skip && !(isMock(z.title) && !z.questions.some((q) => q.verdict))) // an exam that wasn't sat yet stays closed
    .map((z) => ({ z, qs: z.questions.filter((q) => q.question && (z.rel === live || (done[z.rel]?.[q.name] ?? "") !== stateOf(q))) }))
    .filter((x) => x.qs.length)
    .reverse(); // the oldest first
  if (!open.length) return out;

  const [banks, steps] = await Promise.all([loadBanks(t), loadSteps(t).catch(() => [])]);
  const topicFor = topicNames([...new Set([...banks.map(topicOf), ...steps.map((s) => s.title)])].filter(Boolean), quizzes, banks);
  const files = new Map<string, string>();
  const read = async (rel: string) => {
    if (!files.has(rel)) files.set(rel, await api.readText(rel).catch(() => ""));
    return files.get(rel)!;
  };
  const changed = new Set<string>();
  const put = (rel: string, text: string) => (files.set(rel, text), changed.add(rel));
  type Place = { rel: string; heading: string };
  const byRef = new Map<string, Place>();
  const byText = new Map<string, Place>();
  for (const q of banks.flatMap(realQuestions)) {
    const at = { rel: q.bank, heading: q.heading };
    quizRefs(q).forEach((r) => byRef.set(r, at));
    byText.set(sameText(q.parts.Question), byText.get(sameText(q.parts.Question)) ?? at);
  }
  const moved: [string, string][] = []; // mistakes that go on in the bank

  for (const { z, qs } of open) {
    const day = z.rel === live ? today() : z.date || today();
    for (const q of qs) {
      const ref = quizRef(z.rel, q.name);
      const from = readBankRef(q.bank);
      let at = [from, byRef.get(ref), byText.get(sameText(q.question))].find((x) => !!x) ?? null;
      const find = async (p: Place) => parseBank(p.rel, await read(p.rel)).questions.find((x) => x.heading === p.heading);
      let cur = at && (await find(at));
      if (at && !cur && from) cur = (at = byText.get(sameText(q.question)) ?? null) && (await find(at!)); // the bank was changed since
      if (at && cur) {
        const change = result(cur, q, day, ref, z.rel === live);
        if (change) {
          put(at.rel, updateQuestion(await read(at.rel), cur, change));
          if (change.mark !== undefined) {
            out.updated++;
            if (!from) moved.push([`${z.rel}#${q.name}`, `${at.rel}#${at.heading}`]);
          }
        }
      } else if (!from) {
        const topic = topicFor(z, q);
        const rel = `${bankDir(t)}/more-${slug(topic)}.md`;
        const text = (await read(rel)) || `---\ntitle: "More questions on ${topic.replace(/"/g, "'")}"\n---\n\n# More questions on ${topic}\n`;
        const heading = `Q${Math.max(0, ...parseBank(rel, text).questions.map((x) => Number(/\d+/.exec(x.heading)?.[0] ?? 0))) + 1}`;
        at = { rel, heading };
        put(rel, `${text.trimEnd()}\n\n${written(heading, q, day, ref)}`);
        out.added++;
        moved.push([`${z.rel}#${q.name}`, `${rel}#${heading}`]);
      } else continue;
      byRef.set(ref, at);
      if (!byText.has(sameText(q.question))) byText.set(sameText(q.question), at);
    }
  }

  // Mistakes that were redone or ticked off already go on where they were.
  const later = await loadMistakeReviews();
  for (const [quiz, bank] of moved) {
    const r = later[quiz];
    if (!r) continue;
    const [rel, heading] = [bank.slice(0, bank.lastIndexOf("#")), bank.slice(bank.lastIndexOf("#") + 1)];
    if (r.step < MISTAKE_STEPS.length) later[bank] ??= r;
    else {
      const cur = parseBank(rel, files.get(rel)!).questions.find((x) => x.heading === heading);
      if (cur?.status === "review") put(rel, updateQuestion(files.get(rel)!, cur, { fields: { status: "solved" } }));
    }
  }
  for (const rel of changed) await api.writeText(rel, files.get(rel)!);
  if (moved.some(([quiz]) => later[quiz])) await saveMistakeReviews(later);
  const all = await readJson<Done>(FILE, {});
  for (const { z, qs } of open) all[z.rel] = { ...all[z.rel], ...Object.fromEntries(qs.map((q) => [q.name, stateOf(q)])) };
  await writeJson(FILE, all);
  return out;
}

const answerOf = (q: QuizQuestion) => (/^\(no answer\)$/i.test(q.mine.trim()) ? "" : q.mine.trim());

/** What a mark changes in the bank; null = nothing. */
function result(cur: BankQuestion, q: QuizQuestion, day: string, ref: string, now: boolean): Parameters<typeof updateQuestion>[2] | null {
  const refs = quizRefs(cur);
  const fields: Record<string, string> = refs.includes(ref) ? {} : { quiz: [...refs, ref].join(", ") };
  const last = /^\d{4}-\d{2}-\d{2}$/.test(cur.fields["last-attempt"] ?? "") ? cur.fields["last-attempt"] : "";
  // An old quiz never overrules something newer that the reader or the agent wrote in the bank.
  if (!q.verdict || (!now && last && (refs.length ? last > day : last >= day))) return Object.keys(fields).length ? { fields } : null;
  const mine = answerOf(q);
  return {
    fields: { ...fields, status: statusAfter(cur.status, q.verdict === "right", last, day), "last-attempt": day },
    attempt: withEarlier(mine, cur) || undefined,
    mark: q.mark,
  };
}
export function statusAfter(was: Status, right: boolean, last: string, day: string): Status {
  if (!right) return "review";
  return was === "mastered" || (was === "solved" && last < day) ? "mastered" : "solved";
}

/** A new question for the bank. */
function written(heading: string, q: QuizQuestion, day: string, ref: string) {
  const status: Status = q.verdict ? statusAfter("unsolved", q.verdict === "right", "", day) : "unsolved";
  return [
    `### ${heading}`,
    `- status:: ${status}`,
    `- difficulty:: ${q.level ?? ""}`.trimEnd(),
    `- source:: ${q.source ?? ""}`.trimEnd(),
    `- last-attempt:: ${q.verdict ? day : ""}`.trimEnd(),
    `- quiz:: ${ref}`,
    "",
    `**Question:** ${guard(q.question)}`,
    "",
    `**Attempt:** ${q.verdict ? guard(answerOf(q)) : ""}`.trimEnd(),
    "",
    ...(q.verdict ? [`**Mark:** ${guard(q.mark)}`, ""] : []),
    "**Solution:**",
    "",
  ].join("\n");
}

const words = (s: string) => slug(s).replace(/-/g, " ");
/** "Partial fraction" and "Partial fractions" are one topic. */
const single = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/([a-z]{3,}[^s\W])s\b/g, "$1");
/** "2026-12-05-matrices-2" and "matrices retake" are both about "matrices". */
const stemOf = (rel: string) => rel.split("/").pop()!.replace(/\.md$/i, "").replace(/^\d{4}-\d\d-\d\d-/, "").replace(/-\d+$/, "").replace(/-retake$/, "");
const nameIt = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/** Under which name the questions of a quiz go into the bank: one that is there already, if there is one. */
function topicNames(known: string[], quizzes: Quiz[], banks: Bank[]) {
  // The quizzes on one topic have the same file name, whatever the agent called them.
  const used = new Map<string, string>();
  for (const b of banks) for (const q of realQuestions(b)) for (const r of quizRefs(q)) used.set(stemOf(/\[\[([^\]]+)/.exec(r)![1]), topicOf(b));
  const nearest = (name: string) => {
    const n = single(name);
    return known.find((k) => single(k) === n) ?? known.filter((k) => sameTopic(single(k), n)).sort((a, b) => Math.abs(a.length - name.length) - Math.abs(b.length - name.length))[0];
  };
  const add = (name: string) => {
    known.push(name);
    return name;
  };
  return (z: Quiz, q: QuizQuestion): string => {
    const stem = stemOf(z.rel);
    const title = quizTopic(z.title);
    if (isMock(z.title) || stem === "mixed" || !title || /^(mixed|topic)\b/i.test(title)) return q.topic ? (nearest(q.topic) ?? add(nameIt(q.topic))) : "Mixed questions";
    const before = used.get(stem) ?? known.find((k) => slug(k) === stem);
    if (before) return before;
    const titles = quizzes.filter((x) => stemOf(x.rel) === stem).map((x) => quizTopic(x.title)).filter(Boolean);
    const said = titles.find((t) => sameTopic(t, stem.replace(/-/g, " "))) ?? title;
    const name = nearest(said) ?? add(nameIt(said));
    used.set(stem, name);
    return name;
  };
}

/* ---------- a quiz from the bank ---------- */

/** What needs work first: what is due, then what was never tried, then what was right not long ago. */
function need(q: BankQuestion, day = today()) {
  const due = questionNext(q);
  if (q.status === "unsolved") return 1;
  if (due && due <= day) return q.status === "mastered" ? 2 : 0;
  return q.status === "review" || q.status === "attempted" ? 3 : q.status === "solved" ? 4 : 5;
}
const hard = (q: BankQuestion) => LEVELS.indexOf(levelOf(q) ?? "medium");

/** The banks of one topic together, whichever file its questions are in. */
export interface Topic {
  name: string;
  block: number | null;
  banks: Bank[];
  questions: BankQuestion[];
}
export function byTopic(banks: Bank[]): Topic[] {
  const out = new Map<string, Topic>();
  for (const b of banks) {
    const key = words(topicOf(b));
    const t = out.get(key) ?? { name: topicOf(b), block: b.block, banks: [], questions: [] };
    t.banks.push(b);
    t.questions.push(...realQuestions(b));
    t.block ??= b.block;
    out.set(key, t);
  }
  return [...out.values()].filter((t) => t.questions.length);
}

/** A handful for one sitting: spread over the topics, easy ones first. */
export function handful(topics: Topic[], n: number, random = Math.random): BankQuestion[] {
  const picked = shuffle(topics.map((t) => ({ rel: t.name, title: t.name, block: t.block, questions: t.questions })), n, random, need);
  return picked.map((q, i) => ({ q, i })).sort((a, b) => hard(a.q) - hard(b.q) || a.i - b.i).map((x) => x.q);
}

/** Write a quiz with questions from the bank. It can be answered at once. */
export async function quizFromBank(t: Track, title: string, qs: BankQuestion[], topicName: (q: BankQuestion) => string): Promise<Quiz> {
  const base = `${t.rel ? `${t.rel}/` : ""}${practiceDirs(t).quizzes}/${today()}-${slug(title)}`;
  let rel = `${base}.md`;
  for (let i = 2; (await api.readText(rel).catch(() => null)) !== null; i++) rel = `${base}-${i}.md`;
  const text = [
    `# Quiz: ${title}`,
    ...qs.map((q, i) =>
      [
        ...[`### Q${i + 1}`, levelOf(q) && `level:: ${levelOf(q)}`, `topic:: ${topicName(q)}`, q.fields.source && `source:: ${q.fields.source}`, `bank:: ${bankRef(q)}`].filter(Boolean),
        guard(q.parts.Question),
        "",
        "**My answer:**",
      ].join("\n"),
    ),
  ].join("\n\n");
  await api.writeText(rel, `${text}\n`);
  return parseQuiz(rel, text);
}
