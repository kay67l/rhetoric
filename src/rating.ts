import type { BankQuestion, Status } from "./banks";
import type { Verdict } from "./mistakes";

/** How well a topic is known. The path and the exam page both use this, so a
 *  topic never has two ratings. */

export type Level = "new" | "weak" | "coming" | "strong";
export const LEVEL: Record<Level, string> = { new: "Not started", weak: "Needs work", coming: "Getting there", strong: "Strong" };
export const LEVEL_WHY: Record<Level, string> = {
  new: "Nothing tried yet",
  strong: "Most of its questions are solved, counting the ones you haven't tried",
  coming: "A good part of its questions is solved, or there are not enough answers yet to be sure",
  weak: "Many of its questions are still wrong or not tried yet",
};

export const WORTH: Record<Status, number> = { mastered: 1, solved: 0.75, attempted: 0.35, review: 0.25, unsolved: 0 };
export const POINTS: Record<Verdict, number> = { right: 1, partly: 0.5, wrong: 0 };

export const wasTried = (q: BankQuestion) => q.status !== "unsolved" || !!q.parts.Attempt?.trim();

interface Evidence {
  /** Every question about it in the bank, tried or not. */
  qs: BankQuestion[];
  /** Points (0 to 1) of quiz answers that aren't in the bank. */
  answers: number[];
  /** Guesses in the tutorial, right or not. They count half. */
  guesses?: boolean[];
  /** What was left out, or wrong, when it was explained. */
  left?: number;
  wrong?: number;
}
export function rate({ qs, answers, guesses = [], left = 0, wrong = 0 }: Evidence): { strength: number; level: Level } {
  const weight = qs.filter(wasTried).length + answers.length + guesses.length / 2;
  const of = qs.length + answers.length + guesses.length / 2;
  const got = qs.reduce((n, q) => n + WORTH[q.status], 0) + answers.reduce((n, a) => n + a, 0) + guesses.filter(Boolean).length / 2;
  const strength = of ? got / of : 0;
  const gaps = left + wrong;
  return { strength, level: !weight && !gaps ? "new" : weight && strength < 0.4 ? "weak" : strength < 0.75 || weight < 3 || gaps > 2 || wrong ? "coming" : "strong" };
}

const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
export const sameWords = (a: string, b: string) => words(a) === words(b);
/** "02-matrices", "Matrices" and "Quiz: matrices" are about the same thing. */
export const sameTopic = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)];
  return x.trim().length > 2 && y.trim().length > 2 && (x.includes(y) || y.includes(x));
};
