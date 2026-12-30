import { api, type Track } from "./api";
import { loadBanks, realQuestions, type BankQuestion } from "./banks";
import { addDays, isNew, loadReviews, someNew, today } from "./study";
import { isOneOf, loadMistakeReviews, loadMistakes, mistakeNext } from "./mistakes";
import { topicsDue, type TopicDue } from "./topics";

/** When things come back for review.
 *  - flashcards: their spaced-repetition date
 *  - questions: attempted/review → the day after the last attempt; solved → the next day
 *    (second clean solve); mastered → a refresher 30 days later
 *  - mistakes: 1, 3, 7 and 21 days after they were made (see mistakes.ts)
 *  - finished topics on the path: a short quiz after 2, 7, 21, 60 and 120 days (see topics.ts) */

export function questionNext(q: BankQuestion): string | null {
  const last = q.fields["last-attempt"];
  const ok = last && /^\d{4}-\d{2}-\d{2}$/.test(last);
  switch (q.status) {
    case "attempted":
    case "review":
      return ok ? addDays(last, 1) : today();
    case "solved":
      return ok ? addDays(last, 1) : today();
    case "mastered":
      return ok ? addDays(last, 30) : null;
    default:
      return null;
  }
}

export interface PlanItem {
  kind: "card" | "question" | "mistake" | "topic";
  due: string;
  label: string;
  track?: Track;
  topic?: TopicDue;
  /** A flashcard that was never answered. */
  fresh?: boolean;
}

/** What comes back when. `all` are all courses: a mistake of another one isn't shown here. */
export async function loadPlan(tracks: Track[], all: Track[] = tracks): Promise<PlanItem[]> {
  const items: PlanItem[] = [];
  const trackFor = (rel: string) => [...tracks].sort((a, b) => b.rel.length - a.rel.length).find((t) => t.rel === "" || rel.startsWith(`${t.rel}/`));
  const [cards, reviews, banks, mistakes, mr, topics] = await Promise.all([
    api.cards(tracks.map((t) => t.rel)).catch(() => []),
    loadReviews(),
    Promise.all(tracks.map(async (t) => ({ t, qs: (await loadBanks(t)).flatMap(realQuestions) }))),
    loadMistakes(tracks, all),
    loadMistakeReviews(),
    Promise.all(tracks.map((t) => topicsDue(t).catch(() => []))),
  ]);
  for (const c of cards) {
    const r = reviews[c.id];
    if (r && !r.rest) items.push({ kind: "card", due: r.due, label: c.question.slice(0, 80), track: trackFor(c.rel) });
  }
  const now = today();
  const fresh = cards.filter((c) => isNew(c, reviews));
  for (const c of someNew(tracks.map((t) => fresh.filter((x) => trackFor(x.rel) === t)))) items.push({ kind: "card", due: now, label: c.question.slice(0, 80), track: trackFor(c.rel), fresh: true });
  const back = banks.flatMap(({ qs }) => qs.filter(questionNext));
  for (const { t, qs } of banks)
    for (const q of qs) {
      const d = questionNext(q);
      if (d) items.push({ kind: "question", due: d, label: `${q.heading} · ${q.bank.split("/").pop()!.replace(/\.md$/, "")}`, track: t });
    }
  for (const m of mistakes) {
    if (isOneOf(m, back)) continue; // already here as a question
    const d = mistakeNext(m, mr);
    if (d) items.push({ kind: "mistake", due: d, label: m.question.replace(/\[\[|\]\]/g, ""), track: m.track });
  }
  for (const d of topics.flat()) items.push({ kind: "topic", due: d.due, label: d.step.title, track: d.track, topic: d });
  return items;
}

export function dueSummary(items: PlanItem[], day = today()) {
  const due = items.filter((i) => i.due <= day);
  const n = (k: PlanItem["kind"]) => due.filter((i) => i.kind === k).length;
  return { total: due.length, fresh: due.filter((i) => i.fresh).length, cards: n("card"), questions: n("question"), mistakes: n("mistake"), topics: n("topic") };
}
