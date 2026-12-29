import { api, readJson, writeJson, type Track } from "./api";
import { loadBanks, realQuestions, type Bank } from "./banks";
import { POINTS, WORTH, sameTopic, type Level } from "./exams";
import { loadMistakes, loadQuizzes, type Quiz } from "./mistakes";
import { loadSteps, type Step } from "./path";
import { practiceDirs, slug, today } from "./practiceFiles";
import { startQuiz } from "./quizRun";
import { topicOf } from "./shuffle";
import { addDays } from "./study";
import { loadProgress, progressKey } from "./tutorial";

/** What is known about each topic on a path: how strong it is, what was left out
 *  when it was explained, and when a finished one comes back. Everything is counted
 *  from the files; no agent guesses it. */

/* ---------- which quizzes are about which topic ---------- */

const nameOf = (z: Quiz) => z.rel.split("/").pop()!.replace(/\.md$/i, "").replace(/^\d{4}-\d\d-\d\d-/, "");
/** A quiz started from the path carries the topic's name in its file name. */
const named = (z: Quiz, s: Step) => [nameOf(z), nameOf(z).replace(/-\d+$/, "")].includes(slug(s.title));

/** The marks a topic got in each quiz, the oldest first. */
function marksOf(s: Step, steps: Step[], quizzes: Quiz[]) {
  return quizzes
    .map((z) => {
      const others = steps.some((x) => x !== s && named(z, x));
      const whole = named(z, s) || (!others && sameTopic(z.title.replace(/^quiz\s*[:-]\s*/i, ""), s.title));
      const qs = z.questions.filter((q) => q.verdict && (q.topic ? sameTopic(q.topic, s.title) : whole));
      return { date: z.date, marks: qs.map((q) => POINTS[q.verdict!]), missed: qs.filter((q) => q.verdict !== "right").map((q) => q.question), rel: z.rel };
    })
    .filter((x) => x.marks.length)
    .sort((a, b) => a.date.localeCompare(b.date) || a.rel.localeCompare(b.rel));
}
type Marks = ReturnType<typeof marksOf>;
const share = (m: number[]) => m.reduce((a, b) => a + b, 0) / Math.max(1, m.length);

/* ---------- a finished topic comes back ---------- */

/** Days until the next short quiz. A good one moves it along, a bad one moves it back. */
export const TOPIC_STEPS = [2, 7, 21, 60, 120];
const GOOD = 0.7;
const A_DAY = 2; // for each Track: a path with twenty finished topics mustn't ask for twenty quizzes

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400_000);

/** The day a topic is due, from the day it was finished and the quizzes since then. */
export function comesBack(done: string | undefined, quizzes: { date: string; marks: number[] }[], now = today()): string {
  let last = done ?? quizzes[0]?.date;
  if (!last) return now; // finished before Rhetoric wrote down the day
  let step = 0;
  for (const q of quizzes) {
    if (!q.date || q.date <= last) continue;
    if (share(q.marks) < GOOD) {
      step = Math.max(0, step - 1);
      last = q.date;
    } else if (days(last, q.date) >= TOPIC_STEPS[step] / 2) {
      step = Math.min(TOPIC_STEPS.length - 1, step + 1);
      last = q.date;
    } // a good quiz straight after the last one says little about what will stay
  }
  return addDays(last, TOPIC_STEPS[step]);
}

const FILE = ".rhetoric/topic-reviews.json";
type Finished = Record<string, { done: string }>;
/** Write down when a topic was finished; false = it isn't finished after all. */
export async function markFinishedTopic(t: Track, s: Step, done: boolean) {
  const all = await readJson<Finished>(FILE, {});
  const key = progressKey(t, s);
  if (done) all[key] ??= { done: today() };
  else delete all[key];
  await writeJson(FILE, all);
}

export interface TopicDue {
  track: Track;
  step: Step;
  due: string;
  missed: string[];
}

function dueFrom(t: Track, steps: Step[], quizzes: Quiz[], finished: Finished): TopicDue[] {
  const now = today();
  let taken = 0;
  const list = steps
    .filter((s) => s.status === "done")
    .map((s) => {
      const marks = marksOf(s, steps, quizzes);
      if (marks.some((m) => m.date === now)) taken++;
      return { track: t, step: s, due: comesBack(finished[progressKey(t, s)]?.done, marks, now), missed: lastMissed(marks) };
    })
    .sort((a, b) => a.due.localeCompare(b.due));
  let i = Math.min(taken, A_DAY);
  return list.map((x) => (x.due <= now ? { ...x, due: addDays(now, Math.floor(i++ / A_DAY)) } : x));
}
const lastMissed = (m: Marks) => m.slice(-1).flatMap((x) => x.missed).map((q) => q.split("\n")[0].slice(0, 160)).filter(Boolean).slice(0, 3);

/** When the finished topics of a Track come back. */
export async function topicsDue(t: Track): Promise<TopicDue[]> {
  const steps = await loadSteps(t);
  if (!steps.some((s) => s.status === "done")) return [];
  const [quizzes, finished] = await Promise.all([loadQuizzes(t).catch(() => []), readJson<Finished>(FILE, {})]);
  return dueFrom(t, steps, quizzes, finished);
}

/** Four questions on a topic that was finished a while ago. The reader pressed a button for it. */
export function quizAgain(d: Pick<TopicDue, "track" | "step" | "missed">) {
  const notes = d.step.notes?.length ? ` Start from ${d.step.notes.join(", ").replace(/\[\[|\]\]/g, "")}.` : "";
  startQuiz({
    track: d.track,
    n: 4,
    topic: d.step.title,
    from:
      `on "${d.step.title}", a topic I finished a while ago, to see what I still know. Cover its main ideas, not one corner of it, from easy to hard, made only from my notes, sources and past questions in this Track.${notes}` +
      (d.missed.length ? ` Last time I missed these, so ask about the same ideas again with other numbers and words: ${d.missed.map((m) => `"${m}"`).join("; ")}` : ""),
  });
}

/* ---------- what was left out when it was explained ---------- */

export interface Gaps {
  rel: string;
  date: string;
  left: string[];
  wrong: string[];
}
const under = (text: string, heading: RegExp) => {
  const lines = text.split("\n");
  const from = lines.findIndex((l) => heading.test(l));
  if (from < 0) return [];
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => /^#{1,4}\s/.test(l));
  return (to < 0 ? rest : rest.slice(0, to))
    .map((l) => /^\s*(?:[-*]|\d+[.)])\s+(.+)$/.exec(l)?.[1].trim() ?? "")
    .filter((l) => l && !/^\W*(none|nothing|n\/a)\b/i.test(l));
};
async function loadGaps(t: Track, steps: Step[]): Promise<Map<string, Gaps>> {
  const dir = `${t.rel ? `${t.rel}/` : ""}${practiceDirs(t).questions}/explained`;
  const files = (await api.listTree(dir).catch(() => [])).filter((e) => !e.is_dir && /\.md$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name));
  const out = new Map<string, Gaps>();
  for (const s of steps) {
    const f = files.filter((e) => e.name.replace(/^\d{4}-\d\d-\d\d-/, "").replace(/(-\d+)?\.md$/i, "") === slug(s.title).replace(/-\d+$/, "")).pop();
    if (!f) continue;
    const text = await api.readText(f.rel).catch(() => "");
    out.set(s.id, { rel: f.rel, date: f.name.slice(0, 10), left: under(text, /^#{2,4}\s+Left out/i), wrong: under(text, /^#{2,4}\s+Not right/i) });
  }
  return out;
}

/* ---------- strong, getting there or shaky ---------- */

export interface TopicView {
  level: Level;
  /** What it was counted from, in words. */
  facts: string[];
  gaps?: Gaps;
  mistakes: number;
  /** Set when the topic is finished: the day it comes back. */
  due?: TopicDue;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export async function topicViews(t: Track, all: Track[], steps: Step[]): Promise<Map<string, TopicView>> {
  const [banks, quizzes, mistakes, progress, finished, gaps] = await Promise.all([
    loadBanks(t).catch(() => [] as Bank[]),
    loadQuizzes(t).catch(() => [] as Quiz[]),
    loadMistakes([t], all).catch(() => []),
    loadProgress(),
    readJson<Finished>(FILE, {}),
    loadGaps(t, steps),
  ]);
  const due = new Map(dueFrom(t, steps, quizzes, finished).map((d) => [d.step.id, d]));
  const out = new Map<string, TopicView>();
  for (const s of steps) {
    const file = s.questions?.replace(/\[\[|\]\]/g, "").replace(/\.md$/i, "").split("/").pop();
    const bank = banks.find((b) => file && b.rel.replace(/\.md$/i, "").endsWith(`/${file}`)) ?? banks.find((b) => sameTopic(topicOf(b), s.title));
    const marks = marksOf(s, steps, quizzes);
    const recent = marks.slice(-2).flatMap((m) => m.marks); // an old bad quiz doesn't count for ever
    const judged = bank ? realQuestions(bank).filter((q) => q.status !== "unsolved") : [];
    const tries = Object.values(progress[progressKey(t, s)]?.tries ?? {}).filter((x) => x.right !== undefined);
    const weight = recent.length + judged.length + tries.length / 2;
    const sum = recent.reduce((a, b) => a + b, 0) + judged.reduce((a, q) => a + WORTH[q.status], 0) + tries.filter((x) => x.right).length / 2;
    const strength = weight ? sum / weight : 0;
    const g = gaps.get(s.id);
    const open = (g?.left.length ?? 0) + (g?.wrong.length ?? 0);
    const about = new Set(marks.map((m) => m.rel));
    const wrong = mistakes.filter((m) => !m.verified && (m.q ? !!bank && m.q.bank === bank.rel : !!m.rel && about.has(m.rel))).length;
    const solved = judged.filter((q) => q.status === "solved" || q.status === "mastered").length;
    out.set(s.id, {
      level: !weight && !open ? "new" : weight && strength < 0.5 ? "weak" : strength < 0.8 || weight < 3 || open > 2 || g?.wrong.length ? "coming" : "strong",
      facts: [
        recent.length ? `${recent.filter((m) => m === 1).length} of ${plural(recent.length, "answer")} right in your last ${marks.length > 1 ? "two quizzes" : "quiz"}` : "",
        judged.length && bank ? `${solved} of ${plural(realQuestions(bank).length, "question")} solved` : "",
        tries.length ? `${tries.filter((x) => x.right).length} of ${tries.length} ${tries.length === 1 ? "guess" : "guesses"} right in the tutorial` : "",
        wrong ? `${plural(wrong, "mistake")} still open` : "",
      ].filter(Boolean),
      gaps: g,
      mistakes: wrong,
      due: due.get(s.id),
    });
  }
  return out;
}
/** The words on the path. */
export const TOPIC_LEVEL: Record<Level, string> = { new: "", weak: "Shaky", coming: "Getting there", strong: "Strong" };
