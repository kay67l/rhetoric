import { api, readJson, writeJson, type Card, type Track } from "./api";
import { filedIn, loadBanks, newest, realQuestions, type BankQuestion } from "./banks";
import { practiceDirs } from "./practiceFiles";
import { addDays, loadReviews, today, type Reviews, type ReviewState } from "./study";

/** Everything the reader got wrong, from the places it is recorded:
 *   - flashcards answered "Again" (the app keeps these itself)
 *   - question-bank answers marked wrong (status "review", or an error type);
 *     what was wrong in a quiz goes back into the bank, so it is counted here
 *   - quiz answers marked wrong that aren't in a bank yet (questions/quizzes/*.md)
 *   - rows an agent added to the vault's error log
 *  Nothing depends on an agent remembering to fill in the log. */

export const ERROR_LOG = "questions/error-log.md";

export interface Mistake {
  key: string;
  from: "log" | "quiz" | "bank";
  date: string;
  course: string;
  question: string; // "[[02-matrices]] Q1", or the question itself
  type: string;
  note: string;
  verified: boolean;
  track?: Track;
  line?: number; // row in the error log
  rel?: string; // the quiz or bank file
  mine?: string; // what the reader answered
  q?: BankQuestion;
}

/* ---------- comes back 1, 3, 7 and 21 days later ---------- */

export const MISTAKE_STEPS = [1, 3, 7, 21];
const REVIEWED = ".rhetoric/mistake-reviews.json";
export type MistakeReviews = Record<string, { step: number; last: string }>;
export const loadMistakeReviews = () => readJson<MistakeReviews>(REVIEWED, {});
export const saveMistakeReviews = (r: MistakeReviews) => writeJson(REVIEWED, r);

export function mistakeNext(m: Mistake, r: MistakeReviews): string | null {
  const step = r[m.key]?.step ?? 0;
  if (m.verified || step >= MISTAKE_STEPS.length) return null;
  return addDays(/^\d{4}-\d{2}-\d{2}$/.test(m.date) ? m.date : today(), MISTAKE_STEPS[step]);
}

/* ---------- the error log ---------- */

export function parseErrorLog(text: string): Mistake[] {
  const out: Mistake[] = [];
  let header: string[] = [];
  text.split("\n").forEach((l, i) => {
    if (!l.trim().startsWith("|")) return;
    const cells = l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) return;
    if (!header.length || cells.some((c) => /^date$/i.test(c))) {
      header = cells.map((c) => c.toLowerCase());
      return;
    }
    const get = (k: string) => cells[header.findIndex((h) => h.includes(k))] ?? "";
    const note = get("note");
    const [date, question] = [get("date"), get("question")];
    out.push({ key: `${date}|${question}`, from: "log", line: i, date, course: get("course"), question, type: get("error") || get("type"), note, verified: /verified|fixed|✓/i.test(note) });
  });
  return out.reverse();
}

const courseCode = (t: Track) => {
  const last = t.rel.split("/").pop() ?? "";
  return /^[a-z]{2,5}-\d{2,4}/i.exec(last)?.[0].toLowerCase() ?? last.toLowerCase();
};
const trackOfCourse = (tracks: Track[], course: string) => tracks.find((t) => course && courseCode(t).startsWith(course.toLowerCase().replace(/\s+/g, "-")));

/** Is this log row about this bank question? */
export const logRowIsAbout = (m: Mistake, q: BankQuestion) => {
  const bankName = /\[\[([^\]|#]+)/.exec(m.question)?.[1]?.split("/").pop();
  const qn = /\bQ\s*(\d+)/i.exec(m.question)?.[1];
  return !!bankName && q.bank.endsWith(`${bankName}.md`) && (!qn || new RegExp(`^Q${qn}\\b`, "i").test(q.heading.replace(/^#+\s*/, "")));
};

/** Is this mistake one of these questions? Then it is counted as the question. */
export const isOneOf = (m: Mistake, qs: BankQuestion[]) => m.from === "bank" || (m.from === "log" && /\bQ\s*\d+/i.test(m.question) && qs.some((q) => logRowIsAbout(m, q)));

/* ---------- quizzes ---------- */

export type Verdict = "right" | "partly" | "wrong";
export interface QuizQuestion {
  name: string; // "Q1"
  question: string;
  mine: string;
  mark: string; // the agent's words
  verdict: Verdict | null; // null = not marked
  /** In a mock exam: what it is worth, and which topic it tests. */
  marks?: number;
  topic?: string;
  /** easy, medium, hard or stretch. */
  level?: string;
  /** Where the agent found it. */
  source?: string;
  /** The question in the bank it was taken from. */
  bank?: string;
}
export interface Quiz {
  rel: string;
  title: string;
  date: string;
  score: string | null;
  /** A mock exam says how long it takes. */
  minutes?: number;
  questions: QuizQuestion[];
}

/** "partly, 6/10" or "6 out of 10": the marks it got. */
export function pointsOf(mark: string): { got: number; of: number } | null {
  const m = /(\d+(?:\.\d+)?)\s*(?:\/|out of|of)\s*(\d+(?:\.\d+)?)/i.exec(mark.split("\n")[0].slice(0, 60));
  const [got, of] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  return of > 0 && got <= of ? { got, of } : null;
}

export function verdictOf(mark: string): Verdict | null {
  const m = mark.toLowerCase().replace(/[*_`]/g, "").trim();
  if (!m) return null;
  if (/^\W*(not (right|correct|quite)|wrong|incorrect|false|no\b|0(\/|(?!\.)\b)|✗|❌|✘)/.test(m)) return /not quite/.test(m) ? "partly" : "wrong";
  if (/^\W*(part|half|almost|nearly|mostly|~|½|0?\.\d)/.test(m)) return "partly";
  if (/^\W*(right|correct|yes\b|true|good|full|✓|✔|✅|1(\/1)?\b)/.test(m)) return "right";
  return /\b(wrong|incorrect)\b/.test(m) ? "wrong" : /\bpart(ly|ial)/.test(m) ? "partly" : /\b(right|correct)\b/.test(m) ? "right" : byPoints(mark);
}
const byPoints = (mark: string): Verdict | null => {
  const p = pointsOf(mark);
  return !p ? null : p.got === p.of ? "right" : p.got ? "partly" : "wrong";
};

export function parseQuiz(rel: string, raw: string): Quiz {
  const text = raw.replace(/\r/g, "");
  const file = rel.split("/").pop()!.replace(/\.md$/i, "");
  const quiz: Quiz = {
    rel,
    title: /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? file.replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-/g, " "),
    date: /^\d{4}-\d{2}-\d{2}/.exec(file)?.[0] ?? "",
    score: /^\W*score\W*::?\W*([^\n*]+)/im.exec(text)?.[1].trim() || null,
    minutes: Number(/^\W*minutes\W*::\W*(\d+)/im.exec(text)?.[1]) || undefined,
    questions: [],
  };
  let q: QuizQuestion | null = null;
  let part: "question" | "mine" | "mark" | null = null;
  let inCode = false;
  for (const l of text.split("\n")) {
    // "# add them up" in a program is not a heading.
    const fence = /^\s*(```|~~~)/.test(l);
    if (fence || inCode) {
      if (fence) inCode = !inCode;
      if (q && part) q[part] += `\n${l}`;
      continue;
    }
    const h = /^#{2,4}\s+(Q(?:uestion)?\s*\d+)\b[.:)\s-]*(.*)$/i.exec(l);
    if (h) {
      q = { name: h[1].replace(/^question\s*/i, "Q").replace(/\s+/g, ""), question: h[2], mine: "", mark: "", verdict: null };
      quiz.questions.push(q);
      part = "question";
      continue;
    }
    if (!q || !part || /^\s*([-*_])\1{2,}\s*$/.test(l)) continue; // a line between questions
    const about = part === "question" && /^\W*(topic|marks|points|level|source|bank)\W*::\s*(.+?)\s*$/i.exec(l);
    if (about) {
      if (/level/i.test(about[1])) q.level = /easy|medium|hard|stretch/i.exec(about[2])?.[0].toLowerCase();
      else if (/bank/i.test(about[1])) q.bank = about[2];
      else if (/source/i.test(about[1])) q.source = about[2].replace(/^\*+\s*/, "");
      else if (/topic/i.test(about[1])) q.topic = about[2].replace(/^\W+|\W+$/g, "");
      else q.marks = Number(/\d+(\.\d+)?/.exec(about[2])?.[0]) || undefined;
      continue;
    }
    if (/^#{1,3}\s/.test(l) || /^\W*(score|revise)\b\W*:/i.test(l)) {
      part = null;
      continue;
    }
    const p = /^\s*(?:[-*]\s+)?\**\s*(my answer|your answer|answer given|mark|marked|verdict|result|feedback)\s*:?\**\s*:?\**\s*(.*)$/i.exec(l);
    const asked = part === "question" && /result|verdict|feedback/i.test(p?.[1] ?? "") && !/^\W*\*\*/.test(l); // "Result: which one is true?"
    if (p && !asked && /[:*]/.test(l)) {
      part = /answer/i.test(p[1]) ? "mine" : "mark";
      q[part] += `${q[part] ? "\n" : ""}${p[2]}`;
    } else q[part] += `\n${l}`;
  }
  for (const x of quiz.questions) {
    x.question = x.question.trim();
    x.marks ??= Number(/[[(]\s*(\d+)\s*(?:marks?|points?)\s*[\])]/i.exec(x.question)?.[1]) || undefined;
    x.mine = x.mine.trim();
    x.mark = x.mark.trim();
    x.verdict = verdictOf(x.mark);
  }
  return quiz;
}

export const isMock = (title: string) => /^mock exam\b/i.test(title);
/** "Matrices", from "Quiz: matrices". */
export const quizTopic = (title: string) => title.replace(/^(quiz|mock exam)\b\s*[:-]?\s*/i, "").replace(/\s+retake$/i, "").trim();

/** The quizzes saved in a Track, newest first. */
export async function loadQuizzes(t: Track): Promise<Quiz[]> {
  const dir = `${t.rel ? `${t.rel}/` : ""}${practiceDirs(t).quizzes}`;
  const files = await api.listTree(dir).catch(() => []);
  const all = await Promise.all(files.filter((e) => !e.is_dir && /\.md$/i.test(e.name)).map(async (e) => parseQuiz(e.rel, await api.readText(e.rel).catch(() => ""))));
  return all.sort((a, b) => b.rel.localeCompare(a.rel));
}

/* ---------- all of them ---------- */

const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";

export async function loadMistakes(tracks: Track[], allTracks: Track[] = tracks): Promise<Mistake[]> {
  const [log, perTrack] = await Promise.all([
    api.readText(ERROR_LOG).catch(() => ""),
    Promise.all(tracks.map(async (t) => ({ t, quizzes: await loadQuizzes(t), qs: (await loadBanks(t)).flatMap(realQuestions) }))),
  ]);
  const whole = tracks.length === allTracks.length;
  const rows = parseErrorLog(log)
    .map((m) => ({ ...m, track: trackOfCourse(allTracks, m.course) }))
    .filter((m) => whole || tracks.some((t) => t.id === m.track?.id));
  const out = [...rows];
  for (const { t, quizzes, qs } of perTrack) {
    const filed = filedIn(qs);
    for (const z of quizzes)
      for (const q of z.questions) {
        if ((q.verdict !== "wrong" && q.verdict !== "partly") || filed(z.rel, q)) continue;
        const stem = z.rel.split("/").pop()!.replace(/\.md$/i, "").toLowerCase();
        const inLog = rows.some((m) => m.date === z.date && new RegExp(`${q.name}\\b`, "i").test(m.question) && (m.question.toLowerCase().includes(stem) || /quiz/i.test(m.question)));
        if (inLog) continue;
        out.push({ key: `${z.rel}#${q.name}`, from: "quiz", date: z.date, course: "", question: firstLine(q.question) || `${z.title} ${q.name}`, type: q.verdict, note: firstLine(q.mark), mine: q.mine, verified: false, track: t, rel: z.rel });
      }
    for (const q of qs) {
      const type = q.fields["error-type"] ?? "";
      const known = !!type && !/^(none|-|n\/a)$/i.test(type);
      if (q.status !== "review" && !(q.status === "attempted" && known)) continue;
      if (rows.some((m) => logRowIsAbout(m, q))) continue;
      const mark = q.parts.Mark ?? "";
      out.push({ key: `${q.bank}#${q.heading}`, from: "bank", date: q.fields["last-attempt"] ?? "", course: "", question: firstLine(q.parts.Question ?? "") || q.heading, type: known ? type : (verdictOf(mark) ?? ""), note: firstLine(mark) || `${q.heading} in ${q.bank.split("/").pop()!.replace(/\.md$/, "")}`, mine: mark ? newest(q.parts.Attempt) : undefined, verified: false, track: t, rel: q.bank, q });
    }
  }
  return out;
}

/* ---------- flashcards ---------- */

export interface MissedCard {
  card: Card;
  times: number;
  last: string;
}

/** A card counts as missed from the first "Again" until it is right on a later day. */
export function isMissed(r?: ReviewState) {
  if (!r) return false;
  if (r.missed !== undefined) return !!r.missed;
  return r.lapses > 0 && r.reps <= 1; // answered before 0.6.0, which didn't note the day
}

export const missedCards = (cards: Card[], reviews: Reviews): MissedCard[] =>
  cards
    .filter((c) => isMissed(reviews[c.id]))
    .map((card) => ({ card, times: reviews[card.id].lapses, last: reviews[card.id].missed || reviews[card.id].last || "" }))
    .sort((a, b) => b.last.localeCompare(a.last) || b.times - a.times);

export async function loadMissedCards(tracks: Track[]) {
  const [cards, reviews] = await Promise.all([api.cards(tracks.map((t) => t.rel)).catch(() => [] as Card[]), loadReviews()]);
  return missedCards(cards, reviews);
}
