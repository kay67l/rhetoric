import { useSyncExternalStore } from "react";
import { api, type Track } from "./api";
import { buddySay } from "./buddy";
import { loadPlan } from "./reviewPlan";
import { addDays, daysUntil, loadSchedule, newId, SCHEDULE, toDay, today, type ScheduleItem } from "./study";

/** A plan is always a draft first: the agent (or Rhetoric itself) suggests study
 *  blocks, the reader changes them on screen, and only then are they saved. */

export const DRAFT_FILE = ".rhetoric/schedule-draft.json";

export interface DraftItem extends ScheduleItem {
  on: boolean; // ticked to be added
  why?: string;
}
export type Problem = "date" | "past" | "clash" | "time";
export interface Draft {
  stage: "writing" | "ready";
  since: number;
  items: DraftItem[];
  /** One day, from "Plan my day". */
  day?: string;
  prompt?: string;
}

const KEY = "rhetoric.scheduleDraft";
let draft: Draft | null = null;
try {
  draft = JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft | null;
} catch {
  draft = null;
}
const subs = new Set<() => void>();
export function setDraft(d: Draft | null) {
  draft = d;
  if (d) localStorage.setItem(KEY, JSON.stringify(d));
  else localStorage.removeItem(KEY);
  subs.forEach((f) => f());
}
export const useDraft = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => draft,
  );
export const editDraft = (id: string, p: Partial<DraftItem>) => draft && setDraft({ ...draft, items: draft.items.map((x) => (x.id === id ? { ...x, ...p } : x)) });

/* ---------- reading what an agent wrote ---------- */

const p2 = (n: number) => String(n).padStart(2, "0");

/** "9am", "9", "09:00", "9.30 pm", "14h" to "HH:MM". */
export function readTime(v: unknown): string | undefined {
  if (typeof v === "number") return v >= 0 && v < 24 ? `${p2(v)}:00` : undefined;
  if (typeof v !== "string") return undefined;
  const m = /(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?(?::\d{2})?\s*([ap])?\.?\s*(?:m\b)?/i.exec(v.replace(/^.*T(?=\d)/, ""));
  if (!m) return undefined;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${p2(h)}:${p2(min)}` : undefined;
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Dates as agents write them: 2026-12-24, 24/12/2026, "Thu 24 Dec", "Dec 24", "Thursday", "tomorrow". */
export function readDate(v: unknown, from = today()): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  let m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  const real = (y: number, mo: number, d: number) => {
    const t = new Date(y, mo - 1, d, 12);
    return t.getMonth() === mo - 1 && t.getDate() === d ? toDay(t) : null;
  };
  if (m) return real(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
  if (m) return real(Number(m[3]), Number(m[2]), Number(m[1])) ?? real(Number(m[3]), Number(m[1]), Number(m[2]));
  const mon = MONTHS.findIndex((x) => new RegExp(`\\b${x}`).test(s));
  const dd = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s);
  if (mon >= 0 && dd) {
    const y = Number(/\b(20\d\d)\b/.exec(s)?.[1] ?? from.slice(0, 4));
    const d = real(y, mon + 1, Number(dd[1]));
    return d && d < addDays(from, -60) && !/20\d\d/.test(s) ? real(y + 1, mon + 1, Number(dd[1])) : d;
  }
  if (/^today/.test(s)) return from;
  if (/^tomorrow/.test(s)) return addDays(from, 1);
  const wd = DAYS.findIndex((x) => s.startsWith(x) || s.startsWith(`next ${x}`));
  if (wd < 0) return null;
  const now = new Date(`${from}T12:00:00`).getDay();
  return addDays(from, (wd - now + 7) % 7);
}

type Loose = Record<string, unknown>;
const pick = (o: Loose, ...keys: string[]) => {
  for (const [k, v] of Object.entries(o)) if (keys.includes(k.toLowerCase().replace(/[^a-z]/g, "")) && v !== null && v !== "") return v;
  return undefined;
};
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function readTrack(v: unknown, tracks: Track[]): string | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined;
  const w = words(v);
  const named = (t: Track) => [t.id, t.rel, t.name, t.rel.split("/").pop() ?? ""].map(words);
  const code = (t: Track) => /^[a-z]+ \d+/.exec(words(t.rel.split("/").pop() ?? ""))?.[0];
  return (tracks.find((t) => named(t).includes(w)) ?? tracks.find((t) => code(t) && w.startsWith(code(t)!)) ?? tracks.find((t) => named(t).some((n) => n && (n.includes(w) || w.includes(n)))))?.id;
}

/** The plan inside whatever the agent saved, or null if there is none in it yet. */
export function parseDraft(text: string, tracks: Track[], from = today()): DraftItem[] | null {
  const body = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1] ?? text;
  let data: unknown;
  // Whichever bracket opens first holds everything: {"Monday": [...]} or [{...}].
  const pairs = [["[", "]"], ["{", "}"]].sort((x, y) => (body.indexOf(x[0]) + 1 || 1e9) - (body.indexOf(y[0]) + 1 || 1e9));
  for (const [a, b] of pairs) {
    const i = body.indexOf(a);
    const j = body.lastIndexOf(b);
    if (i < 0 || j <= i) continue;
    try {
      data = JSON.parse(body.slice(i, j + 1).replace(/,\s*([\]}])/g, "$1"));
      if (a === "{" || (Array.isArray(data) && data.some((x) => x && typeof x === "object"))) break;
      data = undefined;
    } catch {
      /* not whole yet, or the brackets belong to something else */
    }
  }
  if (!data || typeof data !== "object") return null;
  const rows: Loose[] = [];
  const walk = (v: unknown, day?: string) => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, day));
    if (!v || typeof v !== "object") return;
    const o = v as Loose;
    const d = pick(o, "date", "day");
    const list = Object.values(o).filter(Array.isArray) as unknown[][];
    if (pick(o, "title", "name", "task", "topic", "activity", "start", "starttime", "time")) rows.push(d === undefined && day ? { ...o, date: day } : o);
    else if (list.length) for (const [k, x] of Object.entries(o)) Array.isArray(x) && walk(x, typeof d === "string" ? d : readDate(k, from) ? k : day);
  };
  walk(data);
  if (!rows.length) return null;
  return rows.map((o) => {
    const span = String(pick(o, "time", "times", "slot") ?? "").split(/\s*(?:-|–|—|to|until)\s*/i);
    const start = readTime(pick(o, "start", "starttime", "from", "begin", "begins")) ?? readTime(span[0]);
    const mins = Number(pick(o, "minutes", "duration", "durationminutes", "length", "mins"));
    let end = readTime(pick(o, "end", "endtime", "to", "until", "ends")) ?? readTime(span[1]);
    if (!end && start) end = plus(start, mins > 0 && mins < 600 ? mins : 60);
    const kind = String(pick(o, "kind", "type") ?? "study").toLowerCase();
    const track = readTrack(pick(o, "track", "course", "subject", "trackid"), tracks);
    const title = String(pick(o, "title", "name", "task", "topic", "activity") ?? "").trim();
    const why = pick(o, "why", "note", "notes", "reason", "description");
    return {
      id: newId(),
      title: title || tracks.find((t) => t.id === track)?.name || "Study",
      kind: (["study", "exam", "class", "other"].includes(kind) ? kind : "study") as ScheduleItem["kind"],
      track: track ?? readTrack(title, tracks.filter((t) => words(title).includes(words(t.name)))),
      date: readDate(pick(o, "date", "day"), from) ?? "",
      start,
      end,
      on: true,
      why: typeof why === "string" ? why.trim() : undefined,
    };
  });
}

export const plus = (time: string, mins: number) => {
  const [h, m] = time.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${p2(Math.floor(t / 60))}:${p2(t % 60)}`;
};

const overlap = (a: ScheduleItem, b: ScheduleItem) => !!a.start && !!b.start && a.date === b.date && a.start < (b.end ?? plus(b.start, 60)) && b.start < (a.end ?? plus(a.start, 60));

/** Add sessions to the draft the reader checks, beside what is already in it. */
export const suggest = (items: DraftItem[], saved: ScheduleItem[]) => setDraft({ stage: "ready", since: Date.now(), items: tidy([...(draft?.stage === "ready" ? draft.items : []), ...items], saved) });

/** An hour that is still free on a day: from five in the afternoon if it can be, or earlier. */
export function freeTime(date: string, taken: ScheduleItem[], mins = 60, now = new Date()): { start: string; end: string } {
  const soon = date === toDay(now) ? now.getHours() * 60 + Math.ceil((now.getMinutes() + 10) / 15) * 15 : 0;
  const at = (n: number) => `${p2(Math.floor(n / 60))}:${p2(n % 60)}`;
  for (const [from, to] of [[17 * 60, 22 * 60], [8 * 60, 17 * 60]])
    for (let t = Math.max(from, soon); t + mins <= to; t += 15) {
      const slot = { start: at(t), end: at(t + mins) };
      if (!taken.some((x) => overlap({ id: "", title: "", kind: "study", date, ...slot }, x))) return slot;
    }
  return { start: "17:00", end: plus("17:00", mins) };
}

/** What is wrong with a row, and what it is in the way of. */
export function problemOf(it: DraftItem, saved: ScheduleItem[], items: DraftItem[], now = new Date()): { kind: Problem; text: string } | null {
  if (!it.date) return { kind: "date", text: "Pick a day" };
  if (it.start && it.end && it.end <= it.start) return { kind: "time", text: "Ends before it starts" };
  const day = toDay(now);
  if (it.date < day || (it.date === day && it.end && it.end <= `${p2(now.getHours())}:${p2(now.getMinutes())}`)) return { kind: "past", text: "Already past" };
  const hit = saved.find((s) => overlap(it, s)) ?? items.find((s) => s.id !== it.id && s.on && overlap(it, s));
  return hit ? { kind: "clash", text: `Same time as ${hit.title || "another entry"}` } : null;
}

const same = (a: ScheduleItem, b: ScheduleItem) => a.date === b.date && a.start === b.start && a.title.trim().toLowerCase() === b.title.trim().toLowerCase();

/** Leave out what is already on the schedule, and untick rows that can't be added. */
export function tidy(items: DraftItem[], saved: ScheduleItem[]): DraftItem[] {
  const out: DraftItem[] = [];
  for (const it of [...items].sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || (a.start ?? "99").localeCompare(b.start ?? "99"))) {
    if (saved.some((s) => same(s, it)) || out.some((s) => same(s, it))) continue;
    const p = problemOf(it, saved, []);
    out.push({ ...it, on: !p || p.kind === "clash" ? it.on : false });
  }
  return out;
}

/* ---------- asking the agent ---------- */

export interface Wish {
  days: number;
  hours: number; // a day
  when: "any" | "morning" | "afternoon" | "evening";
  rest: string[]; // weekday names to keep free
  note?: string;
}

const name = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long" });
const PART = { any: "any time from 08:00 to 21:00", morning: "in the morning, 06:00 to 12:00", afternoon: "in the afternoon, 12:00 to 17:00", evening: "in the evening, 17:00 to 22:00" };

const FORMAT = `[
  {"title": "Matrices: past questions", "track": "<one of the Tracks>", "date": "YYYY-MM-DD", "start": "17:00", "end": "18:00", "kind": "study", "why": "exam in 9 days"}
]`;

export async function planPrompt(vault: string, tracks: Track[], w: Wish): Promise<string> {
  const saved = (await loadSchedule()).filter((i) => i.date >= today() && i.date <= addDays(today(), Math.max(w.days, 60)));
  const root = vault.replace(/[\\/]$/, "");
  const days = Array.from({ length: w.days }, (_, i) => addDays(today(), i)).filter((d) => !w.rest.includes(name(d)));
  const nameOf = (id?: string) => tracks.find((t) => t.id === id)?.name;
  return (
    `Draft a study schedule for me. Plan about ${w.hours} ${w.hours === 1 ? "hour" : "hours"} of study on each of these days, ${PART[w.when]}: ${days.map((d) => `${name(d)} ${d}`).join(", ")}. ` +
    `Today is ${name(today())} ${today()}, and it is ${new Date().toTimeString().slice(0, 5)}. My Tracks: ${tracks.map((t) => t.name).join("; ")}. ` +
    (saved.length ? `Already on my schedule, so don't put anything at the same time: ${saved.slice(0, 40).map((i) => `${i.date} ${i.start ? `${i.start}-${i.end ?? ""}` : "all day"} ${i.kind} "${i.title || nameOf(i.track) || ""}"`).join("; ")}. ` : "There is nothing on my schedule yet. ") +
    `First look in each course folder for its roadmap or outline, its questions/ folder and any timetable, so that every session names a real topic. Give more time to exams that are close and to topics I get wrong. Sessions are 30 to 90 minutes. ` +
    (w.note?.trim() ? `I also said: "${w.note.trim()}". ` : "") +
    `Save the draft with your file-writing tool as ${root}/${DRAFT_FILE}, as a JSON list and nothing else, like this:\n\n${FORMAT}\n\n` +
    `Don't touch ${SCHEDULE}: I check the draft on screen in Rhetoric and add it myself. When the file is saved, just say "Your draft is ready".`
  );
}

/** Standing rule, for when the reader asks for a plan in the chat. */
export const planRules = (vault: string) =>
  `When the user asks you to plan their week or make a study schedule, never edit ${SCHEDULE} yourself: save the plan as a JSON list in ${vault.replace(/[\\/]$/, "")}/${DRAFT_FILE}, each item {"title", "track", "date": "YYYY-MM-DD", "start": "HH:MM", "end": "HH:MM", "kind": "study"|"exam"|"class"|"other", "why"}. Rhetoric shows it to them to check and add.`;

export function changePrompt(vault: string, items: DraftItem[], ask: string) {
  const list = items.filter((i) => i.on).map(({ title, track, date, start, end, kind }) => ({ title, track, date, start, end, kind }));
  return (
    `Change the draft of my study schedule: "${ask.trim()}". This is the draft now: ${JSON.stringify(list)}. ` +
    `Save the whole new draft with your file-writing tool as ${vault.replace(/[\\/]$/, "")}/${DRAFT_FILE}, as a JSON list in the same format and nothing else. Keep the sessions I didn't mention. Don't touch ${SCHEDULE}. Then just say "Your draft is ready".`
  );
}

export async function askForDraft(prompt: string, day?: string) {
  // An old draft must not look like the new one, and agents may not overwrite a file they haven't read.
  seen = await api.clearDraft().then(
    () => "",
    () => api.readText(DRAFT_FILE).catch(() => ""),
  );
  setDraft({ stage: "writing", since: Date.now(), items: draft?.items ?? [], prompt, day });
}

/* ---------- "Plan my day", made on the spot ---------- */

export type Energy = "low" | "steady" | "good";
const DAY: Record<Energy, { blocks: number; mins: number; gap: number }> = {
  low: { blocks: 2, mins: 25, gap: 15 },
  steady: { blocks: 3, mins: 40, gap: 15 },
  good: { blocks: 4, mins: 50, gap: 10 },
};

/** Today's sessions from what is due, what is coming up and how much energy there is. */
export async function planDay(tracks: Track[], energy: Energy, now = new Date()): Promise<DraftItem[]> {
  const day = toDay(now);
  const [saved, due] = await Promise.all([loadSchedule(), loadPlan(tracks)]);
  const { blocks, mins, gap } = DAY[energy];
  const dueNow = due.filter((d) => d.due <= day);
  const nameOf = (id?: string) => tracks.find((t) => t.id === id)?.name ?? "";
  const ideas: { title: string; track?: string; why: string; mins: number }[] = [];

  const count = (k: string) => dueNow.filter((d) => d.kind === k).length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (dueNow.length) ideas.push({ title: "Review what is due", why: [count("topic") && plural(count("topic"), "short quiz").replace("quizs", "quizzes"), count("card") && plural(count("card"), "flashcard"), count("question") && plural(count("question"), "question"), count("mistake") && plural(count("mistake"), "mistake")].filter(Boolean).join(", "), mins: Math.min(mins, 25) });
  const exams = saved.filter((i) => i.kind === "exam" && daysUntil(i.date) >= 0 && daysUntil(i.date) <= 21).sort((a, b) => a.date.localeCompare(b.date));
  for (const e of exams.slice(0, 2)) {
    const n = daysUntil(e.date);
    ideas.push({ title: `${nameOf(e.track) || e.title}: ${energy === "low" ? "go over your notes" : "past questions"}`, track: e.track, why: `${e.title || "Exam"} ${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}`, mins });
  }
  // Then the Tracks with the most waiting, and the ones not opened for longest.
  const waiting = (t: Track) => due.filter((d) => d.track?.id === t.id && !d.fresh).length;
  const recent = await api.recent("", 200).catch(() => []);
  const last = (t: Track) => recent.find((r) => t.rel && r.rel.startsWith(`${t.rel}/`))?.mtime ?? 0;
  const rest = tracks.filter((t) => t.rel && !ideas.some((i) => i.track === t.id)).sort((a, b) => waiting(b) - waiting(a) || last(a) - last(b));
  const kinds = energy === "low" ? ["read one section"] : energy === "steady" ? ["practise questions", "read the next section"] : ["practise questions", "read the next section", "write a summary"];
  rest.forEach((t, i) => ideas.push({ title: `${t.name}: ${waiting(t) ? "redo what you missed" : kinds[i % kinds.length]}`, track: t.id, why: waiting(t) ? `${plural(waiting(t), "thing")} to go over` : last(t) ? "not opened for a while" : "nothing started yet", mins }));

  // Free time from the next quarter hour on, around what is already planned.
  const busy = saved.filter((i) => i.date === day && i.start).map((i) => [i.start!, i.end ?? plus(i.start!, 60)] as const);
  let t = now.getHours() * 60 + Math.ceil((now.getMinutes() + 5) / 15) * 15;
  t = Math.max(t, 6 * 60);
  const out: DraftItem[] = [];
  const at = (n: number) => `${p2(Math.floor(n / 60))}:${p2(n % 60)}`;
  for (const idea of ideas.slice(0, blocks)) {
    for (let moved = true; moved; ) {
      moved = false;
      for (const [a, b] of busy)
        if (t < 24 * 60 && at(t) < b && a < at(Math.min(t + idea.mins, 24 * 60 - 1))) {
          const [h, m] = b.split(":").map(Number);
          if (h * 60 + m + 5 > t) (t = Math.ceil((h * 60 + m + 5) / 5) * 5), (moved = true);
        }
    }
    if (t + idea.mins > 23 * 60 + 30) break;
    out.push({ id: newId(), title: idea.title, kind: "study", track: idea.track, date: day, start: at(t), end: at(t + idea.mins), on: true, why: idea.why });
    t = Math.ceil((t + idea.mins + gap) / 5) * 5;
  }
  return out;
}

/* ---------- watching the draft file ---------- */

/** Is the draft on screen? Then Bit doesn't need to announce it. */
let shown = false;
export const draftOnScreen = (on: boolean) => void (shown = on);

let seen: string | null = null;
let pending = "";

export function watchDraft(getTracks: () => Track[], onShow: (today: boolean) => void) {
  const look = async () => {
    const text = await api.readText(DRAFT_FILE).catch(() => "");
    if (seen === null && draft?.stage !== "writing") seen = text; // what was there when the app opened is old
    if (text === seen || !text.trim()) return;
    if (text !== pending) return void (pending = text); // wait until it stops changing
    const found = parseDraft(text, getTracks());
    if (!found) return;
    seen = text;
    const items = tidy(found, await loadSchedule());
    setDraft({ stage: "ready", since: Date.now(), items, prompt: draft?.prompt, day: items.every((i) => i.date === draft?.day) ? draft?.day : undefined });
    if (!shown) buddySay(items.length ? `Your schedule draft is ready: ${items.length} session${items.length === 1 ? "" : "s"} to check.` : "The draft has nothing new in it.", "wow", 20_000, items.length ? [{ label: "Check it", run: () => onShow(!!draft?.day) }] : undefined);
  };
  const id = window.setInterval(() => void look(), 1500);
  return () => window.clearInterval(id);
}
