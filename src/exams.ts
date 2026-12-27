import { api, readJson, writeJson, type Entry, type Track } from "./api";
import { loadBanks, realQuestions, type Bank, type Status } from "./banks";
import { loadMistakes, loadQuizzes, type Quiz, type QuizQuestion, type Verdict } from "./mistakes";
import { practiceDirs, slug, today } from "./practiceFiles";
import { topicOf } from "./shuffle";
import { addDays, type ScheduleItem } from "./study";

/** Everything Rhetoric knows about one exam: how ready each topic is, and the
 *  reader's own plan for it. Readiness is counted from the files, never guessed
 *  by an agent; the agent only sorts the past papers by topic, when asked. */

/* ---------- the plan ---------- */

export interface PlanUse {
  what: string;
  why: string;
  date?: string;
}
export interface ExamPlan {
  expect: string[];
  use: PlanUse[];
  /** Topics that aren't in this exam. */
  skip: string[];
  /** When the plan was last saved. */
  made?: string;
}
export const EXAMS = ".rhetoric/exams.json";
export const emptyPlan = (): ExamPlan => ({ expect: [], use: [], skip: [] });
export const loadPlans = () => readJson<Record<string, ExamPlan>>(EXAMS, {});
export async function savePlan(id: string, p: ExamPlan) {
  await writeJson(EXAMS, { ...(await loadPlans()), [id]: p });
}
/** Close enough to an exam to plan it, and not planned yet. */
export const wantsPlan = (days: number, p?: ExamPlan) => days >= 0 && days <= 8 && !p?.made;

export const examDir = (t?: Track) => `${t?.rel ? `${t.rel}/` : ""}exams`;
/** The plan as a note, for the agent, Obsidian and later. */
export async function writePlanNote(e: ScheduleItem, t: Track | undefined, p: ExamPlan): Promise<string> {
  const title = e.title || t?.name || "Exam";
  const rel = `${examDir(t)}/${e.date}-${slug(title)}-plan.md`;
  const line = (s: string) => s.replace(/\s+/g, " ").trim();
  await api.writeText(
    rel,
    `# Plan for ${title}\n\nExam on ${e.date}. Planned on ${today()}.\n\n## What I think will come\n\n${p.expect.filter((x) => x.trim()).map((x) => `- ${line(x)}`).join("\n") || "- "}\n\n## What I study with\n\n${p.use.map((u) => `- **${line(u.what)}**${u.date ? `, ${u.date}` : ""}${u.why.trim() ? `: ${line(u.why)}` : ""}`).join("\n") || "- "}\n${p.skip.length ? `\n## Not in this exam\n\n${p.skip.map((s) => `- ${s}`).join("\n")}\n` : ""}`,
  );
  return rel;
}

/* ---------- past papers ---------- */

export const pastFile = (t: Track) => `${t.rel ? `${t.rel}/` : ""}${practiceDirs(t).questions}/past-papers.md`;

export interface PastRow {
  topic: string;
  paper: string;
  questions: number;
  marks: number;
}

/** The table the agent writes: | Topic | Paper | Questions | Marks |, its columns in any order. */
export function parsePast(text: string): PastRow[] {
  const out: PastRow[] = [];
  let cols: { topic: number; paper: number; questions: number; marks: number } | null = null;
  for (const l of text.replace(/\r/g, "").split("\n")) {
    if (!/^\s*\|/.test(l)) {
      if (l.trim()) cols = null;
      continue;
    }
    const cells = l.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").trim().replace(/^\||\|$/g, "").split("|").map((c) => c.replace(/\[\[|\]\]|[*_`]/g, "").trim());
    if (cells.every((c) => /^:?-*:?$/.test(c))) continue;
    if (!cols) {
      const at = (re: RegExp) => cells.findIndex((c) => re.test(c));
      cols = { topic: at(/topic|chapter/i), paper: at(/paper|year|exam/i), questions: at(/question/i), marks: at(/mark|point/i) };
      if (cols.topic < 0) cols = null;
      continue;
    }
    const topic = cells[cols.topic]?.trim();
    if (!topic) continue;
    const q = cols.questions >= 0 ? cells[cols.questions] ?? "" : "";
    const m = cols.marks >= 0 ? /\d+(?:\.\d+)?/.exec(cells[cols.marks] ?? "") : null;
    out.push({ topic, paper: cols.paper >= 0 ? cells[cols.paper] ?? "" : "", questions: Math.max(1, q.split(/[,;&]|\band\b/).filter((x) => x.trim()).length), marks: m ? Number(m[0]) : 0 });
  }
  return out;
}

const flat = (e: Entry[]): Entry[] => e.flatMap((x) => (x.is_dir ? flat(x.children) : [x]));

export async function sortPapersPrompt(vault: string, t: Track, papers: string[], topics: string[]): Promise<string> {
  const root = vault.replace(/[\\/]$/, "");
  return (
    `Sort my past papers by topic, so I can see what comes up most. Read ${papers.length === 1 ? "this paper" : `these ${papers.length} papers`}: ${papers.map((p) => `${root}/${p}`).join(", ")}. ` +
    `If one is a scan you can't read, leave it out and tell me which. For every question, decide which topic it tests. ` +
    (topics.length ? `Use these topic names when they fit: ${topics.join("; ")}. Add a new name only for a topic that isn't in that list. ` : "") +
    `Then save ${root}/${pastFile(t)} with one table and nothing else but a title, one row for each topic in each paper:\n\n# Past papers by topic\n\n| Topic | Paper | Questions | Marks |\n|---|---|---|---|\n| Matrices | 2023 | 2, 5b | 25 |\n\n` +
    `Leave Marks empty if the paper doesn't give them. Don't count anything you haven't read, don't solve the questions, and don't change the papers. When it is saved, just say "Sorted".`
  );
}

/* ---------- how ready each topic is ---------- */

export type Level = "new" | "weak" | "coming" | "strong";
export const LEVEL: Record<Level, string> = { new: "Not started", weak: "Weak", coming: "Getting there", strong: "Strong" };

export interface TopicState {
  topic: string;
  bank?: Bank;
  /** Past papers it was in, and its share of all marks (or questions) in them. */
  papers: number;
  share: number;
  questions: number;
  tried: number;
  /** Questions marked in quizzes about it, in the last 60 days. */
  quiz: number;
  mistakes: number;
  /** 0 to 1, counting questions that were never tried as 0. */
  strength: number;
  level: Level;
  /** What to do first: how much it is worth times how much is missing. */
  need: number;
}
export interface Readiness {
  topics: TopicState[];
  /** Files in past-questions/. */
  files: string[];
  /** How many papers the table covers; 0 = not sorted yet. */
  sorted: number;
  /** Is a topic's share one of marks, or of questions? */
  byMarks: boolean;
}

export const WORTH: Record<Status, number> = { mastered: 1, solved: 0.75, attempted: 0.35, review: 0.25, unsolved: 0 };
export const POINTS: Record<Verdict, number> = { right: 1, partly: 0.5, wrong: 0 };
const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
/** "02-matrices", "Matrices" and "Quiz: matrices" are about the same thing. */
export const sameTopic = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return x.trim().length > 2 && y.trim().length > 2 && (x.includes(y) || y.includes(x));
};

export async function readiness(t: Track, all: Track[]): Promise<Readiness> {
  const [banks, quizzes, mistakes, table, tree] = await Promise.all([
    loadBanks(t),
    loadQuizzes(t).catch(() => []),
    loadMistakes([t], all).catch(() => []),
    api.readText(pastFile(t)).catch(() => ""),
    api.listTree(`${t.rel ? `${t.rel}/` : ""}past-questions`).catch(() => [] as Entry[]),
  ]);
  const past = parsePast(table);
  const names = new Map<string, Bank | undefined>();
  for (const b of banks) names.set(topicOf(b), b);
  const nameFor = (topic: string) => [...names.keys()].find((n) => words(n) === words(topic)) ?? [...names.keys()].find((n) => sameTopic(n, topic));
  for (const r of past) if (!nameFor(r.topic)) names.set(r.topic, undefined);

  for (const z of quizzes) for (const q of z.questions) if (q.topic && q.verdict && !nameFor(q.topic)) names.set(q.topic, undefined);

  const byMarks = past.length > 0 && past.filter((r) => r.marks).length >= past.length * 0.7;
  const size = (r: PastRow) => (byMarks ? r.marks : r.questions);
  const total = past.reduce((n, r) => n + size(r), 0);
  const since = addDays(today(), -60);

  const isAbout = (z: Quiz, q: QuizQuestion, topic: string) => sameTopic(q.topic ?? z.title.replace(/^quiz\s*[:-]\s*/i, ""), topic);
  const quizMistake = (key: string, topic: string) => quizzes.some((z) => key.startsWith(`${z.rel}#`) && z.questions.some((q) => key === `${z.rel}#${q.name}` && isAbout(z, q, topic)));

  const topics = [...names].map(([topic, bank]): TopicState => {
    const qs = bank ? realQuestions(bank) : [];
    const rows = past.filter((r) => nameFor(r.topic) === topic);
    const marks = quizzes
      .filter((z) => !z.date || z.date >= since)
      .flatMap((z) => z.questions.filter((q) => isAbout(z, q, topic)).map((q) => q.verdict))
      .filter((v): v is Verdict => !!v);
    const tried = qs.filter((q) => q.status !== "unsolved" || q.parts.Attempt?.trim()).length;
    const n = qs.length + marks.length;
    const strength = n ? (qs.reduce((s, q) => s + WORTH[q.status], 0) + marks.reduce((s, v) => s + POINTS[v], 0)) / n : 0;
    const wrong = mistakes.filter((m) => !m.verified && (m.q ? m.q.bank === bank?.rel : m.from === "quiz" ? quizMistake(m.key, topic) : sameTopic(/\[\[([^\]|#]+)/.exec(m.question)?.[1]?.split("/").pop() ?? "", topic))).length;
    // Before the papers are sorted, a bank's own "source:: past-question" still says something.
    const share = total ? rows.reduce((s, r) => s + size(r), 0) / total : 0;
    return {
      topic,
      bank,
      papers: new Set(rows.map((r) => r.paper)).size,
      share,
      questions: qs.length,
      tried,
      quiz: marks.length,
      mistakes: wrong,
      strength,
      level: !tried && !marks.length ? "new" : strength < 0.4 ? "weak" : strength < 0.75 ? "coming" : "strong",
      need: 0,
    };
  });
  const hint = (x: TopicState) => (x.bank ? realQuestions(x.bank).filter((q) => /past/i.test(q.fields.source ?? "")).length : 0);
  const hints = topics.reduce((s, x) => s + hint(x), 0);
  for (const x of topics) {
    // A topic that never came still counts a little: papers change.
    const worth = total ? x.share + 0.15 / topics.length : (hints ? hint(x) / hints : 0) + 1 / topics.length;
    x.need = worth * (1 - x.strength);
  }
  topics.sort((a, b) => b.need - a.need || (a.bank?.block ?? 99) - (b.bank?.block ?? 99));
  return {
    topics,
    files: flat(tree).filter((e) => !/^\./.test(e.name) && !/^(readme|index)\.md$/i.test(e.name)).map((e) => e.rel),
    sorted: new Set(past.map((r) => r.paper)).size,
    byMarks,
  };
}

/** What to say first: the one or two topics worth starting with. */
export function startWith(topics: TopicState[]): TopicState[] {
  return topics.filter((x) => x.level !== "strong").slice(0, 2);
}
