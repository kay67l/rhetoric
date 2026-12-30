import { readJson, writeJson, type Card } from "./api";

/* ---------- Spaced reviews (SM-2) ---------- */

export interface ReviewState {
  due: string; // YYYY-MM-DD
  interval: number; // days
  ease: number;
  reps: number;
  lapses: number;
  last?: string;
  /** The day it was last answered "Again"; empty once it was right on a later day. */
  missed?: string;
  /** Missed this many times in a row. */
  wrong?: number;
  /** Rests: this file holds a harder question that needs it, and stands for it. */
  rest?: string;
}

export type Reviews = Record<string, ReviewState>;
export type Grade = "again" | "hard" | "good" | "easy";

const REVIEWS = ".rhetoric/reviews.json";

export const today = () => toDay(new Date());
export function toDay(d: Date) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export const loadReviews = () => readJson<Reviews>(REVIEWS, {});
export const saveReviews = (r: Reviews) => writeJson(REVIEWS, r);

/** New cards are due today; reviewed cards when their date comes. */
export const isDue = (c: Card, r: Reviews, day = today()) => !r[c.id] || (r[c.id].due <= day && !r[c.id].rest);
export const isNew = (c: Card, r: Reviews) => !r[c.id];

/** At most this many new cards in one go, over all the courses in it. */
export const NEW_AT_ONCE = 20;
/** The one count of flashcards that are due, for every page that shows it. */
export function cardsDue(cards: Card[], r: Reviews) {
  const fresh = cards.filter((c) => isNew(c, r)).length;
  const again = cards.filter((c) => !isNew(c, r) && isDue(c, r)).length;
  return { again, fresh, total: again + Math.min(fresh, NEW_AT_ONCE) };
}
/** Some new cards from each list in turn, so that every course gets its share. */
export function someNew(lists: Card[][]): Card[] {
  const out: Card[] = [];
  for (let i = 0; out.length < NEW_AT_ONCE && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && out.length < NEW_AT_ONCE) out.push(l[i]);
  return out;
}

/** A card missed twice or more comes back in small steps of days, until it was
 *  right this many times in a row. After that it is a card like any other. */
const STEPS = [1, 2, 4, 8];
export const keepsMissing = (r?: ReviewState) => !!r && r.lapses >= 2 && r.reps < STEPS.length;

export function grade(prev: ReviewState | undefined, g: Grade, day = today()): ReviewState {
  const s: ReviewState = prev ? { ...prev } : { due: day, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
  const q = { again: 1, hard: 3, good: 4, easy: 5 }[g];
  const hardOne = keepsMissing(s);
  if (q < 3) {
    s.reps = 0;
    s.lapses += 1;
    s.interval = 0; // see it again today
    s.missed = day;
    s.wrong = (s.wrong ?? 0) + 1;
  } else {
    s.reps += 1;
    s.wrong = 0;
    if (s.lapses && (s.missed ?? s.last ?? "") < day) s.missed = "";
    if (s.reps === 1) s.interval = g === "easy" ? 3 : 1;
    else if (s.reps === 2) s.interval = g === "hard" ? 3 : 6;
    else s.interval = Math.max(s.interval + 1, Math.round(s.interval * (g === "hard" ? 1.2 : g === "easy" ? s.ease * 1.3 : s.ease)));
    if (hardOne) s.interval = STEPS[g === "easy" ? Math.min(s.reps, STEPS.length - 1) : g === "hard" ? Math.max(0, s.reps - 2) : s.reps - 1];
    if (s.reps > STEPS.length) s.lapses = Math.min(s.lapses, 1); // learned after all
  }
  s.ease = Math.max(1.3, s.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  s.due = addDays(day, s.interval);
  s.last = day;
  return s;
}

/** How long until the next review, for the grade buttons. */
export function preview(prev: ReviewState | undefined, g: Grade) {
  const n = grade(prev, g).interval;
  return n === 0 ? "now" : n === 1 ? "1 day" : n < 31 ? `${n} days` : `${Math.round(n / 30)} mo`;
}

/* ---------- Schedule ---------- */

export interface ScheduleItem {
  id: string;
  title: string;
  kind: "study" | "exam" | "class" | "other";
  track?: string; // Track id
  date: string; // YYYY-MM-DD
  start?: string; // HH:MM
  end?: string; // HH:MM
  done?: boolean;
  note?: string;
}

export const SCHEDULE = ".rhetoric/schedule.json";
export const loadSchedule = () => readJson<ScheduleItem[]>(SCHEDULE, []);
export const saveSchedule = (s: ScheduleItem[]) => writeJson(SCHEDULE, s);
export const newId = () => Math.random().toString(36).slice(2, 10);

export function daysUntil(day: string) {
  const a = new Date(`${today()}T12:00:00`).getTime();
  const b = new Date(`${day}T12:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

/* ---------- Skills (a Markdown checklist per Track) ---------- */

export type SkillState = "todo" | "learning" | "done";
export interface Skill {
  line: number;
  text: string;
  state: SkillState;
  heading: string;
}

const MARK: Record<string, SkillState> = { " ": "todo", "/": "learning", x: "done", X: "done" };
const BACK: Record<SkillState, string> = { todo: " ", learning: "/", done: "x" };

export function parseSkills(text: string): Skill[] {
  const out: Skill[] = [];
  let heading = "";
  text.split("\n").forEach((l, i) => {
    const h = /^#{1,6}\s+(.*)/.exec(l);
    if (h) heading = h[1].trim();
    const m = /^\s*[-*]\s+\[([ xX/])\]\s+(.*)$/.exec(l);
    if (m) out.push({ line: i, text: m[2], state: MARK[m[1]], heading });
  });
  return out;
}

export function setSkillState(text: string, line: number, state: SkillState) {
  const lines = text.split("\n");
  lines[line] = lines[line].replace(/\[([ xX/])\]/, `[${BACK[state]}]`);
  return lines.join("\n");
}

export const nextState = (s: SkillState): SkillState => (s === "todo" ? "learning" : s === "learning" ? "done" : "todo");

export const SKILLS_TEMPLATE = `# Skills

Tick off each topic as you master it. [ ] not started, [/] learning, [x] mastered.

## Topics
- [ ] First topic
- [ ] Second topic
`;
