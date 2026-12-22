import type { Track } from "./api";
import { bankDir } from "./banks";

/** Where practice material lives inside a Track (paths relative to the Track folder). */
export function practiceDirs(t?: Track) {
  const q = t ? local(t, bankDir(t)) : "questions";
  return { questions: q, flashcards: `${q}/flashcards`, quizzes: `${q}/quizzes` };
}

function local(t: Track, rel: string) {
  return t.rel && rel.startsWith(`${t.rel}/`) ? rel.slice(t.rel.length + 1) : rel;
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "mixed";

export const today = () => new Date().toISOString().slice(0, 10);

/** Appended to quiz prompts so every quiz ends up as a file. */
export function saveQuiz(t: Track | undefined, topic: string | null | undefined) {
  const d = practiceDirs(t);
  return ` When we finish, save the quiz to ${d.quizzes}/${today()}-${slug(topic ?? "mixed")}.md (make the folder if needed): a title, then for each question "### Qn", the question, "**My answer:**" exactly as I gave it, "**Mark:**" right/partly/wrong with one line why; end with a line "score:: X/Y" and "revise:: topics". Add each mistake as a row in the vault's questions/error-log.md.`;
}

/** Rules every Track agent gets, so practice files always land in the same places. */
export const PRACTICE_RULES = `Practice files in each Track live under its questions/ folder: question banks are questions/NN-topic.md (the user's; add questions only, never fill in Attempt or Solution), flashcards go in questions/flashcards/<topic>.md as "Q: ..." then "A: ..." lines with a blank line between cards and the source cited, and every quiz you give is saved to questions/quizzes/YYYY-MM-DD-<topic>.md with each question, the user's answer, your mark and a final "score:: X/Y" line. Mistakes go in the vault's root questions/error-log.md table (Date | Course | Question | Error type | Note). When you mark a bank question, update its status, last-attempt (YYYY-MM-DD) and error-type fields.`;
