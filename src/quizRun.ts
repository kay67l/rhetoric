import { useSyncExternalStore } from "react";
import { api, type Track } from "./api";
import { buddySay } from "./buddy";
import { syncBank } from "./bankStore";
import { isMock, parseQuiz, pointsOf, quizTopic, verdictOf, type Quiz, type Verdict } from "./mistakes";
import { practiceDirs, slug, today } from "./practiceFiles";
import { quizFrom } from "./questions";
import { dropPhotos, photosOf, snapId } from "./snap";
import { ON_PAPER, stepRules } from "./steps";
import { kindsFor } from "./tutorial";

/** A quiz answered on screen.
 *   1. writing:   the agent saves the questions in questions/quizzes/<date>-<topic>.md
 *      (a mock exam waits at "ready" until the reader starts the clock)
 *   2. answering: the reader answers here, one question at a time
 *   3. marking:   the answers go into that file and the agent adds a mark to each
 *   4. done:      the marks are shown, and wrong answers are in Mistakes
 *  The file is the only thing the app and the agent share, so any agent can do it. */

export type QuizStage = "writing" | "ready" | "answering" | "marking" | "done";
/** A mock exam: the clock runs from the moment it starts, and nothing else opens until it is handed in. */
export interface Mock {
  /** What the reader wants from it, asked before it starts. */
  aim?: string;
  /** The exam on the schedule it is for. */
  exam?: string;
  /** Seconds it took, once handed in. */
  took?: number;
}
export interface QuizRun {
  rel: string;
  trackId: string;
  title: string;
  want: number; // how many questions were asked for; 0 = a quiz that already existed
  minutes?: number;
  stage: QuizStage;
  since: number; // when this stage began
  /** The questions as they were asked, kept in case the agent rewrites the file. */
  asked: { name: string; question: string; marks?: number; topic?: string; level?: string; source?: string; bank?: string }[];
  mock?: Mock;
  answers: Record<string, string>;
  hand: Record<string, string>; // handwritten answers: question name to picture
  at: number; // question on screen
  prompt?: string; // to ask again
}

const KEY = "rhetoric.quiz";
let run: QuizRun | null = read();
let file: Quiz | null = null;
const subs = new Set<() => void>();

function read(): QuizRun | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as QuizRun | null;
  } catch {
    return null;
  }
}
function put(next: QuizRun | null, quiz: Quiz | null = file) {
  if (run && next?.rel !== run.rel) {
    if (run.stage === "answering" && !run.mock) void keepAnswers(run); // it can be finished later
    else dropPhotos(snapId("quiz", run.rel, "")); // that quiz is over
  }
  run = next;
  file = next ? quiz : null;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  subs.forEach((f) => f());
}
/** Leaving a quiz half answered: what was answered goes into its file. */
async function keepAnswers(r: QuizRun) {
  const answers: Record<string, string> = {};
  for (const { name } of r.asked) {
    const text = `${r.answers[name]?.trim() ?? ""}${r.hand[name] ? `\n![[${r.hand[name].split("/").pop()}]]` : ""}`.trim();
    if (text) answers[name] = text;
  }
  const text = await api.readText(r.rel).catch(() => "");
  if (text && Object.keys(answers).length) await api.writeText(r.rel, withAnswers(text, r.asked.filter((q) => answers[q.name]), answers));
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useQuizRun = () => useSyncExternalStore(subscribe, () => run);
export const currentQuiz = () => run;
/** The quiz file as it is on disk now, with any marks. */
export const useQuizFile = () => useSyncExternalStore(subscribe, () => file);
export const patchRun = (p: Partial<QuizRun>) => run && put({ ...run, ...p });
export const closeQuiz = () => put(null);
/** Typed, written on the pad, or on paper with a photo. */
export const hasAnswer = (r: QuizRun, name: string) => !!r.answers[name]?.trim() || !!r.hand[name] || photosOf(snapId("quiz", r.rel, name)).length > 0;

/* ---------- asking for one ---------- */

export interface QuizWish {
  track?: Track;
  n: number;
  /** What it should cover, for the file name: "matrices". */
  topic?: string | null;
  /** What to make it from, in words. */
  from?: string;
  minutes?: number;
  /** The kinds of question it should ask, when they are known: from the tutorial on this topic. */
  kinds?: string[];
  /** Something else the agent should make at the same time. */
  also?: string;
  mock?: Mock;
}
export const startQuiz = (w: QuizWish) => window.dispatchEvent(new CustomEvent<QuizWish>("rhetoric-quiz", { detail: w }));

const absolute = (vault: string, rel: string) => `${vault.replace(/[\\/]$/, "")}/${rel}`;

export const QUIZ_FORMAT = `# Quiz: topic

### Q1
level:: easy
topic:: the topic it tests
source:: where it is from, with the link if it is on the internet
the question

**My answer:**

### Q2
level:: medium
topic:: the topic it tests
source:: where it is from
the next question

**My answer:**`;

const MOCK_FORMAT = (title: string, minutes: number) => `# ${title}

minutes:: ${minutes}

### Q1
topic:: the topic it tests
marks:: 10
the question

**My answer:**

### Q2
topic:: the topic it tests
marks:: 15
the next question

**My answer:**`;

const RULES =
  `Leave every "**My answer:**" empty and don't put answers, hints or solutions anywhere in the file. ` +
  `For a multiple-choice question put each choice on its own line: "A) ...", "B) ...", "C) ...", "D) ...". Write maths as LaTeX between dollar signs, like $x^2$.`;

/** Begin a quiz and return the request for the agent. */
export async function beginQuiz(vault: string, w: QuizWish): Promise<string> {
  const topic = w.topic?.trim() || "mixed";
  const dir = `${w.track?.rel ? `${w.track.rel}/` : ""}${practiceDirs(w.track).quizzes}`;
  const base = `${dir}/${today()}-${slug(topic)}`;
  let rel = `${base}.md`;
  for (let i = 2; await exists(rel); i++) rel = `${base}-${i}.md`;
  const title = w.track ? `Mock exam: ${w.track.name}` : "Mock exam";
  const kinds = w.kinds ?? (w.track && w.topic?.trim() && !w.from && !w.mock ? await kindsFor(w.track, w.topic.trim()).catch(() => []) : []);
  const prompt = w.mock
    ? `Write me a mock exam with ${w.n} questions, to sit on screen in ${w.minutes} minutes. ${w.from} ` +
      `I sit it in Rhetoric with my notes closed, so don't show me the questions here. Save it with your file-writing tool as ${absolute(vault, rel)} in exactly this format:\n\n${MOCK_FORMAT(title, w.minutes ?? 60)}\n\n` +
      `Number the questions Q1 to Q${w.n}. The "topic::" line is hidden from me until it is marked, so don't name the topic in the question. ${RULES} When the file is saved, just say "Your paper is ready".`
    : `Write me a quiz with ${w.n} questions ${w.from ? `${w.from.replace(/\.\s*$/, "")}. ` : `${(await quizFrom(vault, w.track, w.topic?.trim(), kinds)).trim()} `}` +
    `I answer it on screen in Rhetoric, so don't ask me the questions here. Save it with your file-writing tool as ${absolute(vault, rel)} in exactly this format:\n\n${w.topic?.trim() ? QUIZ_FORMAT.replace("topic", () => topic) : QUIZ_FORMAT}\n\n` +
    `Number the questions Q1 to Q${w.n}. The level is easy, medium, hard or stretch. The "topic::" and "source::" lines are hidden from me until the quiz is marked, so don't name the method in the question. ${RULES} When the file is saved, just say "Your quiz is ready".` +
    (w.also ? `\n\nWhen the quiz is saved, do one more thing: ${w.also}` : "");
  put({ rel, trackId: w.track?.id ?? "", title: topic, want: w.n, minutes: w.minutes, mock: w.mock, stage: "writing", since: Date.now(), asked: [], answers: {}, hand: {}, at: 0, prompt }, null);
  return prompt;
}

const exists = (rel: string) =>
  api.readText(rel).then(
    () => true,
    () => false,
  );

const ask = ({ name, question, marks, topic, level, source, bank }: Quiz["questions"][number]) => ({ name, question, marks, topic, level, source, bank });

/** Answer a quiz whose questions are already in a file. */
export function openQuiz(q: Quiz, trackId: string) {
  const answers = Object.fromEntries(q.questions.filter((x) => x.mine && x.mine !== NO_ANSWER).map((x) => [x.name, x.mine]));
  const next = q.questions.findIndex((x) => !answers[x.name]);
  const mock = isMock(q.title) && !!q.minutes;
  put(
    {
      rel: q.rel,
      trackId,
      title: mock ? q.title : quizTopic(q.title) || q.title,
      want: 0,
      stage: q.questions.some((x) => x.verdict) ? "done" : mock && !Object.keys(answers).length ? "ready" : "answering",
      minutes: mock ? q.minutes : undefined,
      mock: mock ? {} : undefined,
      since: Date.now(),
      asked: q.questions.map(ask),
      answers,
      hand: {},
      at: Math.max(0, next),
    },
    q,
  );
}

/* ---------- answers and marks in the file ---------- */

export const NO_ANSWER = "(no answer)";
const ANSWER = /^\s*(?:[-*]\s+)?\**\s*(?:my|your) answer\s*:?\**\s*:?\**/i;
const MARK = /^\s*(?:[-*]\s+)?\**\s*(?:mark|marked|verdict|result|feedback)\s*:?\**\s*:/i;
const HEADING = /^#{2,4}\s+Q(?:uestion)?\s*(\d+)\b/i;
const END = /^(#{1,3}\s|\W*(score|revise)\b\W*:)/i;

/** Lines of one question: from its heading up to the next one. */
function block(lines: string[], name: string): [number, number] | null {
  const n = name.replace(/\D/g, "");
  const from = lines.findIndex((l) => HEADING.exec(l)?.[1] === n);
  if (from < 0) return null;
  let to = from + 1;
  for (let inCode = false; to < lines.length; to++) {
    if (/^\s*(```|~~~)/.test(lines[to])) inCode = !inCode;
    else if (!inCode && (HEADING.test(lines[to]) || END.test(lines[to]))) break;
  }
  return [from, to];
}

/** An answer must not look like a new question or a mark when the file is read back. */
const safe = (s: string) => s.trim().replace(/^(\s*)(#{1,6}\s|\**\s*(?:mark|score|revise)\b)/gim, "$1\\$2");

export function withAnswers(text: string, asked: QuizRun["asked"], answers: Record<string, string>): string {
  const lines = text.replace(/\r/g, "").split("\n");
  for (const q of asked) {
    const at = block(lines, q.name);
    const mine = `**My answer:** ${safe(answers[q.name] ?? "") || NO_ANSWER}`;
    if (!at) {
      lines.push("", `### ${q.name}`, q.question, "", mine);
      continue;
    }
    const [from, to] = at;
    const found = lines.slice(from, to).findIndex((l) => ANSWER.test(l));
    let a = found >= 0 ? from + found : to;
    if (found < 0) while (a > from + 1 && !lines[a - 1].trim()) a--;
    lines.splice(a, to - a, ...(found >= 0 ? [] : [""]), mine, "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function withMark(text: string, name: string, mark: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const at = block(lines, name);
  if (!at) return text;
  const [from, to] = at;
  const old = lines.slice(from, to).findIndex((l) => MARK.test(l));
  let i = old >= 0 ? from + old : to;
  if (old < 0) while (i > from + 1 && !lines[i - 1].trim()) i--;
  lines.splice(i, old >= 0 ? to - i : 0, `**Mark:** ${mark}`, ...(old >= 0 ? [""] : []));
  return lines.join("\n");
}

const POINTS: Record<Verdict, number> = { right: 1, partly: 0.5, wrong: 0 };
export function scoreOf(verdicts: (Verdict | null | undefined)[]) {
  const got = verdicts.reduce((n, v) => n + (v ? POINTS[v] : 0), 0);
  return `${got}/${verdicts.length}`;
}
/** What one answer got, in marks: what the agent wrote, or worked out from right, partly and wrong. */
export function marksOf(q: { marks?: number }, mark: string): { got: number; of: number } {
  const of = q.marks ?? 1;
  const p = pointsOf(mark);
  if (p && p.of === of) return p;
  const v = verdictOf(mark);
  return { got: v ? POINTS[v] * of : 0, of };
}
export function mockScore(rows: { marks?: number; mark: string }[]) {
  const all = rows.map((r) => marksOf(r, r.mark));
  return { got: Math.round(all.reduce((n, r) => n + r.got, 0) * 10) / 10, of: all.reduce((n, r) => n + r.of, 0) };
}

/** Put the score at the end of the file if the agent left it out. */
const withScore = (text: string, score: string) => (/^\W*score\W*::?\W*\d/im.test(text) ? text : `${text.trimEnd()}\n\nscore:: ${score}\n`);

/** Save the answers and return the request for the marks. */
export async function handIn(vault: string): Promise<string | null> {
  if (!run) return null;
  const answers = { ...run.answers };
  const pictures: Pictures[] = [];
  for (const { name } of run.asked) {
    const [png, photos] = [run.hand[name], photosOf(snapId("quiz", run.rel, name))];
    if (png) answers[name] = `${answers[name]?.trim() ?? ""}\n![[${png.split("/").pop()}]]`.trim();
    if (photos.length) answers[name] = `${answers[name]?.trim() ?? ""}\n${ON_PAPER}`.trim();
    if (png || photos.length) pictures.push({ name, files: [...(png ? [png] : []), ...photos] });
  }
  const text = await api.readText(run.rel).catch(() => `# Quiz: ${run!.title}\n`);
  await api.writeText(run.rel, withAnswers(text, run.asked, answers));
  file = parseQuiz(run.rel, await api.readText(run.rel));
  const prompt = markPrompt(vault, run.rel, run.asked.map((q) => q.name), pictures, !!run.mock);
  const took = run.mock && Math.round(Math.min(Date.now() - run.since, (run.minutes ?? 1e6) * 60_000) / 1000);
  put({ ...run, stage: "marking", since: Date.now(), prompt, mock: run.mock && { ...run.mock, took: run.mock.took ?? took } });
  return prompt;
}

/** An answer worked out by hand: the pages it is on. */
export interface Pictures {
  name: string;
  files: string[];
}
export function markPrompt(vault: string, rel: string, names: string[], pictures: Pictures[] = [], mock = false) {
  return (
    `Mark my ${mock ? "mock exam" : "quiz"}. I answered it on screen${mock ? ", without notes and against the clock" : ""}, and my answers are in ${absolute(vault, rel)}. Read that file. For ${names.join(", ")}: work out the right answer yourself, check it against my notes and sources in this Track, and compare it with what I wrote after "**My answer:**". ` +
    `Then edit the same file with your edit tool: on a new line under each of my answers write "**Mark:** " followed by the word right, partly or wrong, then one line saying why, with the correct answer if I was wrong. For example: ${mock ? `"**Mark:** partly, 6/10. The method is right, but the last sign is wrong". The marks a question is worth are on its "marks::" line; give marks for method as a real examiner would, and be as strict` : `"**Mark:** wrong, the determinant is 0 so there is no inverse"`}. ` +
    `"${NO_ANSWER}" counts as wrong: tell me the answer. ` +
    (pictures.length
      ? `I worked ${pictures.map((p) => p.name).join(", ")} out by hand. The pictures of my work: ${pictures.map((p) => `${p.name}: ${p.files.map((f) => absolute(vault, f)).join(" and ")}`).join("; ")}. Open them first. For each of these questions ${stepRules(`"**My answer:**", below what is there already,`)}Then add the "**Mark:**" line as for the others, and give credit for the steps that are right. `
      : "") +
    `If a typed answer has several lines of working, say which line is the first wrong one. ` +
    `Mark every question, don't change the questions${pictures.length ? "" : " or my answers"}, and add a last line "revise:: " with the topics I should look at again. Leave my question banks as they are: Rhetoric puts the answers and marks in there itself. Rhetoric shows me the marks, so just say "Marked" here.`
  );
}

/** Mark a question yourself, for when an agent won't write in the file. */
export async function markMyself(name: string, v: Verdict) {
  if (!run) return;
  await api.writeText(run.rel, withMark(await api.readText(run.rel), name, `${v}, marked by me`));
  await look();
}

/* ---------- watching the file ---------- */

/** Is the quiz on screen? Then Bit doesn't need to announce it. */
let shown = false;
export const quizOnScreen = (on: boolean) => void (shown = on);
const announce: typeof buddySay = (...line) => {
  if (!shown) buddySay(...line);
};

/** The questions go into the question bank as soon as they are written, and the marks when they are there. */
let courses: () => Track[] = () => [];
function toBank(r: QuizRun, marked: boolean) {
  const t = courses().find((x) => x.id === r.trackId);
  if (t) void syncBank(t, marked ? { live: r.rel } : {}).catch(() => undefined);
}

let last = "";
let still = 0; // checks in a row without a change

async function look() {
  if (!run || (run.stage !== "writing" && run.stage !== "marking" && file)) return;
  const text = await api.readText(run.rel).catch(() => null);
  if (!run || text === null) return;
  still = text === last ? still + 1 : 0;
  last = text;
  const quiz = parseQuiz(run.rel, text);
  if (run.stage === "writing") {
    const n = quiz.questions.filter((q) => q.question).length;
    const asked = quiz.questions.map(ask);
    // All of them are there and the agent has stopped writing, or it stopped short.
    if (n && ((n >= run.want && still >= 1) || still >= 8)) {
      put({ ...run, title: quiz.title.replace(/^quiz\s*[:-]\s*/i, "") || run.title, stage: run.mock ? "ready" : "answering", since: Date.now(), asked, at: 0 }, quiz);
      if (!run.mock) toBank(run, false);
      if (run.mock) announce("Your mock exam is ready. Start it when you have the time.", "wow", 12000);
      else announce(`Your quiz is ready: ${asked.length} question${asked.length > 1 ? "s" : ""}. Answer it on screen.`, "wow", 9000);
    } else if (asked.length !== run.asked.length) put({ ...run, asked }, quiz);
    return;
  }
  const marks = run.asked.map((q) => quiz.questions.find((x) => x.name === q.name)?.verdict ?? null);
  const before = JSON.stringify(file?.questions);
  file = quiz;
  if (run.stage === "marking" && marks.length && marks.every(Boolean) && still >= 1) {
    const sum = run.mock && mockScore(run.asked.map((q) => ({ ...q, mark: quiz.questions.find((x) => x.name === q.name)?.mark ?? "" })));
    const score = sum ? `${sum.got}/${sum.of}` : quiz.score && /\d/.test(quiz.score) ? quiz.score : scoreOf(marks);
    await api.writeText(run.rel, withScore(text, score)).catch(() => undefined);
    const wrong = marks.filter((m) => m !== "right").length;
    put({ ...run, stage: "done", since: Date.now() }, { ...quiz, score });
    toBank(run, true);
    announce(wrong ? `Marked: ${score}. ${wrong === 1 ? "The one" : `The ${wrong}`} you missed ${wrong === 1 ? "comes" : "come"} back.` : `Marked: ${score}. All right!`, wrong ? "happy" : "wow", 10000);
  } else if (JSON.stringify(quiz.questions) !== before) put(run, quiz);
}

/** Keep an eye on the quiz file wherever the reader is in the app. */
export function watchQuiz(tracks: () => Track[]) {
  courses = tracks;
  const id = window.setInterval(() => void look(), 1200);
  void look();
  return () => window.clearInterval(id);
}

/* ---------- multiple choice ---------- */

export interface Choices {
  stem: string;
  options: { letter: string; text: string }[];
}
export function choicesOf(question: string): Choices | null {
  const lines = question.split("\n");
  const options: Choices["options"] = [];
  const stem: string[] = [];
  for (const l of lines) {
    const m = /^\s*(?:[-*+]\s+)?(?:\[ \]\s*)?\**\(?([A-Ha-h])\**[).:]\**\s*(\S.*)$/.exec(l);
    if (m && m[1].toUpperCase() === String.fromCharCode(65 + options.length)) options.push({ letter: m[1].toUpperCase(), text: m[2].trim() });
    else if (options.length && l.trim()) options[options.length - 1].text += ` ${l.trim()}`;
    else stem.push(l);
  }
  return options.length >= 2 && stem.join("").trim() ? { stem: stem.join("\n").trim(), options } : null;
}
