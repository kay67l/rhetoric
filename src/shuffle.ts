import type { Bank, BankQuestion, Status } from "./banks";
import { realQuestions } from "./banks";

/** Questions from several topics in one quiz, without saying which topic each one
 *  belongs to. Working out which method a question needs is half of an exam, and
 *  practising one topic at a time never asks it. */

export const keyOf = (q: BankQuestion) => `${q.bank}#${q.heading}`;
const MORE = /^more questions on\s+/i;
/** "Matrices", from "MATH 140: Matrices", "02-matrices" or "More questions on matrices". */
export const topicOf = (b: Pick<Bank, "title">) => (MORE.test(b.title) ? b.title.replace(MORE, "").replace(/^./, (c) => c.toUpperCase()) : b.title.replace(/^[^:]+:\s*/, "").replace(/^\d+[-_. ]+(?=\D)/, "")).trim();

// What needs work comes first; what was mastered still turns up when a topic has nothing else left.
const RANK: Record<Status, number> = { review: 0, attempted: 1, unsolved: 2, solved: 3, mastered: 4 };

function mixed<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Pick n questions, as evenly over the topics as they allow, and never two from one topic in a row while there is another. */
export function shuffle(banks: Bank[], n: number, random = Math.random, rank = (q: BankQuestion) => RANK[q.status]): BankQuestion[] {
  const waiting = mixed(banks, random)
    .map((b) => mixed(realQuestions(b), random).sort((x, y) => rank(x) - rank(y)))
    .filter((l) => l.length);
  const total = Math.min(n, waiting.reduce((s, l) => s + l.length, 0));
  const chosen: BankQuestion[][] = waiting.map(() => []);
  for (let got = 0; got < total; )
    for (let i = 0; i < waiting.length && got < total; i++) {
      const q = waiting[i].shift();
      if (q) chosen[i].push(q), got++;
    }
  const piles = chosen.filter((l) => l.length).map((l) => mixed(l, random));
  const out: BankQuestion[] = [];
  let last: BankQuestion[] | null = null;
  while (out.length < total) {
    const free = piles.filter((p) => p.length && p !== last);
    const from = free.length ? free : piles.filter((p) => p.length);
    const most = Math.max(...from.map((p) => p.length));
    // The longest pile has to go first once it could no longer be spread out.
    const left = total - out.length;
    const pile = mixed(most * 2 > left ? from.filter((p) => p.length === most) : from, random)[0];
    out.push(pile.pop()!);
    last = pile;
  }
  return out;
}
