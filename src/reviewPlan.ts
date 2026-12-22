import { api, readJson, writeJson, type Track } from "./api";
import { loadBanks, realQuestions, type BankQuestion } from "./banks";
import { addDays, loadReviews, today } from "./study";
import { ERROR_LOG, parseErrorLog, type Mistake } from "./components/PracticeTabs";

/** When things come back for review.
 *  - flashcards: their spaced-repetition date
 *  - questions: attempted/review → the day after the last attempt; solved → the next day
 *    (second clean solve); mastered → a refresher 30 days later
 *  - mistakes: 1, 3, 7 and 21 days after they were logged, until verified */

export const MISTAKE_STEPS = [1, 3, 7, 21];
const MK = ".rhetoric/mistake-reviews.json";
export type MistakeReviews = Record<string, { step: number; last: string }>;
export const mistakeKey = (m: Mistake) => `${m.date}|${m.question}`;
export const loadMistakeReviews = () => readJson<MistakeReviews>(MK, {});
export const saveMistakeReviews = (r: MistakeReviews) => writeJson(MK, r);

export function mistakeNext(m: Mistake, r: MistakeReviews): string | null {
  if (m.verified) return null;
  const step = r[mistakeKey(m)]?.step ?? 0;
  if (step >= MISTAKE_STEPS.length) return null;
  const base = /^\d{4}-\d{2}-\d{2}$/.test(m.date) ? m.date : today();
  return addDays(base, MISTAKE_STEPS[step]);
}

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
  kind: "card" | "question" | "mistake";
  due: string;
  label: string;
  track?: Track;
}

export async function loadPlan(tracks: Track[]): Promise<PlanItem[]> {
  const items: PlanItem[] = [];
  const trackFor = (rel: string) => [...tracks].sort((a, b) => b.rel.length - a.rel.length).find((t) => t.rel === "" || rel.startsWith(`${t.rel}/`));
  const [cards, reviews, banks, log, mr] = await Promise.all([
    api.cards(tracks.map((t) => t.rel)).catch(() => []),
    loadReviews(),
    Promise.all(tracks.map(async (t) => ({ t, qs: (await loadBanks(t)).flatMap(realQuestions) }))),
    api.readText(ERROR_LOG).catch(() => ""),
    loadMistakeReviews(),
  ]);
  for (const c of cards) {
    const r = reviews[c.id];
    if (r) items.push({ kind: "card", due: r.due, label: c.question.slice(0, 80), track: trackFor(c.rel) });
  }
  for (const { t, qs } of banks)
    for (const q of qs) {
      const d = questionNext(q);
      if (d) items.push({ kind: "question", due: d, label: `${q.heading} · ${q.bank.split("/").pop()!.replace(/\.md$/, "")}`, track: t });
    }
  for (const m of parseErrorLog(log)) {
    const d = mistakeNext(m, mr);
    const t = tracks.find((x) => x.rel.toLowerCase().includes(m.course.toLowerCase().replace(/\s+/g, "-")) || x.name.toLowerCase().includes(m.course.toLowerCase()));
    if (d) items.push({ kind: "mistake", due: d, label: m.question.replace(/\[\[|\]\]/g, ""), track: t });
  }
  return items;
}

export function dueSummary(items: PlanItem[], day = today()) {
  const due = items.filter((i) => i.due <= day);
  const n = (k: PlanItem["kind"]) => due.filter((i) => i.kind === k).length;
  return { total: due.length, cards: n("card"), questions: n("question"), mistakes: n("mistake") };
}
