import type { Track } from "./api";
import { goesOutside } from "./outside";
import { loadSteps } from "./path";
import { practiceDirs, slug } from "./practiceFiles";
import { skillGuide } from "./skillGuide";
import { FIND_QUESTIONS } from "./skillTemplates";

/** Where quiz questions come from, and how hard they get. The rules are a skill the reader can
 *  change: "find-questions" in the library, or the one that comes with Rhetoric. */

/** Every quiz goes from easy to hard and doesn't ask one form ten times. */
export const RANGE =
  `Go from easy to hard: the first question tests the basic idea, the last one is as hard as a tough exam question. ` +
  `Before you write, list for yourself every form that questions on this topic take, with every notation they are written in, and give each question a different form. ` +
  `For induction, for example: sums with Σ, products with Π, series, divisibility, inequalities, recurrences. ` +
  `Let them grow in size too, up to the biggest ones in my past papers, sources or a good textbook, and the last one a step past that: higher powers, more terms, more unknowns, more steps. Equations, for example, don't stop at power 2 or 3: ask 4, 5 and 6 as well. `;

/** The last ones say how hard it gets, so they always stay in. */
const some = (kinds: string[]) => (kinds.length > 24 ? [...kinds.slice(0, 20), ...kinds.slice(-4)] : kinds).map((k) => k.slice(0, 160)).join("; ");
const absolute = (vault: string, rel: string) => `${vault.replace(/[\\/]$/, "")}/${rel}`;

export const questionGuide = (vault: string, t?: Track) => skillGuide(vault, t, FIND_QUESTIONS);

/* ---------- the reader's choice ---------- */

const KEY = "rhetoric.quizFrom";
/** Do quizzes look further than the reader's own sources? */
export async function quizGoesWide(): Promise<boolean> {
  const said = localStorage.getItem(KEY);
  return said ? said === "wide" : goesOutside();
}
export const setQuizWide = (wide: boolean) => localStorage.setItem(KEY, wide ? "wide" : "mine");

/** What a quiz is made from, in words for the agent. */
export async function quizFrom(vault: string, t: Track | undefined, topic: string | null | undefined, kinds: string[] = []): Promise<string> {
  const taught = kinds.length
    ? ` My tutorial on it worked out these kinds of question, so spread the quiz over them, each with new numbers and another wording: ${some(kinds)}. The hard ones may join two of them, or ask one in a way I haven't seen.`
    : "";
  const about = topic ? `on "${topic}"` : "on the topics of this Track that I have studied so far";
  if (!(await quizGoesWide())) return `${about}, made only from my notes, sources and past questions in this Track.${taught} ${RANGE}About a quarter of them multiple choice.`;
  return (
    `${about}.${taught} Don't stop at my own sources: they often have only the easy kind of question. Read ${await questionGuide(vault, t)} first. ` +
    `It says how to list the forms a topic's questions take, where to look on the internet and in free textbooks, which levels to mix, and how to check every question. Follow it, but the number, the file and the format are the ones I give here, so don't ask me about them. ` +
    `My notes, sources and past papers in this Track count too. Start with the forms I have never been asked. ${RANGE}`
  );
}

/* ---------- more questions for the bank ---------- */

export interface Wanted {
  topic: string;
  n: number;
  hard: boolean;
}
export async function findPrompt(vault: string, t: Track, w: Wanted): Promise<string> {
  const rel = `${t.rel ? `${t.rel}/` : ""}${practiceDirs(t).questions}/more-${slug(w.topic)}.md`;
  return (
    `Find ${w.n} practice questions on "${w.topic}" for my question bank. Read ${await questionGuide(vault, t)} first and follow it. ` +
    `I have chosen already, so don't ask me again: they are for my bank, not a quiz, and ${w.hard ? "I only want hard ones and stretch ones: skip the easy and medium levels" : "they go from easy to hard"}. ` +
    `Look at the banks and quizzes in this Track first, and start with the forms that are missing there. ` +
    `Save them in ${absolute(vault, rel)}: that is the file for this topic. Leave every Attempt and Solution empty, and don't show me the solutions here.`
  );
}

/** Topics to choose from: what is on the Path. */
export const topicsOnPath = async (t: Track) => (await loadSteps(t).catch(() => [])).map((s) => s.title);
