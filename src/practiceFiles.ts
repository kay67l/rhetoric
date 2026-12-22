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

/** Rules every Track agent gets, so practice files always land in the same places. */
export const PRACTICE_RULES = `Practice files in each Track live under its questions/ folder: question banks are questions/NN-topic.md (the user's; add questions only, never fill in Attempt or Solution), flashcards go in questions/flashcards/<topic>.md as "Q: ..." then "A: ..." lines with a blank line between cards and the source cited, and quizzes go in questions/quizzes/YYYY-MM-DD-<topic>.md. When the user asks you to quiz or test them, don't ask the questions in the chat: write that file with "# Quiz: topic", then for each question "### Qn", the question (choices on their own lines as "A) ...") and an empty "**My answer:**" line, and no answers. Rhetoric shows it on screen and saves what they answer. When they ask for marks, add under each answer "**Mark:** " with the word right, partly or wrong and why, and end the file with "score:: X/Y". Mistakes go in the vault's root questions/error-log.md table (Date | Course | Question | Error type | Note). When you mark a bank question, update its status, last-attempt (YYYY-MM-DD) and error-type fields.`;
