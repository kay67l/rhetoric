import { readJson, writeJson } from "./api";
import { addDays, today } from "./study";

/** How long the reader took in theory, and how long they did something with it.
 *  Counted from what is on screen while they are really there. It stays in the
 *  vault (.rhetoric/time.json) and only ever becomes two bars on a page. */

/** Hours of practice for one hour of theory: a guide for learning to do something. */
export const GUIDE = 5;

/** Minutes of theory and of practice, by day and Track folder. */
export type Times = Record<string, Record<string, [number, number]>>;
const FILE = ".rhetoric/time.json";
const KEEP = 120; // days
const EVERY = 10; // seconds
const QUIET = { theory: 180, practice: 120 }; // without touching anything: a page takes longer to read than a card

const PRACTICE = ".flashcard, .repair, .quiz, .mock, .qb-session, .map-editor, .ink:not(.beside) .ink-canvas, .explain-dialog, .dialog.harder";
const THEORY = ".pdf-pages, .page-main:not([data-mode=edit]), .tutorial, .video, .prose.office";

let on = true;
let track = "";
/** The Track on screen, and whether time is counted at all. */
export function countFor(rel: string, counting: boolean) {
  if (rel !== track || counting !== on) void flush();
  track = rel;
  on = counting;
}

let touched = 0;
let inInk = false;
let fresh: [number, number] = [0, 0]; // seconds not written yet

export function whatIsOn(): "theory" | "practice" | null {
  if (document.querySelector(".calm")) return null;
  if (document.querySelector(PRACTICE) || (inInk && document.querySelector(".ink.beside"))) return "practice";
  return document.querySelector(THEORY) ? "theory" : null;
}

function tick() {
  if (!on || document.hidden || !document.hasFocus()) return;
  const what = whatIsOn();
  if (!what || Date.now() - touched > QUIET[what] * 1000) return;
  fresh[what === "theory" ? 0 : 1] += EVERY;
  if (fresh[0] + fresh[1] >= 60) void flush();
}

let writing: Promise<unknown> = Promise.resolve();
export function flush() {
  const add = fresh;
  const rel = track || "*";
  if (add[0] + add[1] < 1) return writing;
  fresh = [0, 0];
  writing = writing
    .then(async () => {
      const all = await loadTimes();
      const day = today();
      const was = all[day]?.[rel] ?? [0, 0];
      const round = (n: number) => Math.round(n * 100) / 100;
      all[day] = { ...all[day], [rel]: [round(was[0] + add[0] / 60), round(was[1] + add[1] / 60)] };
      const first = addDays(day, -KEEP);
      await writeJson(FILE, Object.fromEntries(Object.entries(all).filter(([d]) => d >= first)));
    })
    .catch(() => undefined);
  return writing;
}
export const loadTimes = () => readJson<Times>(FILE, {});

export function watchBalance() {
  const touch = (e: Event) => {
    touched = Date.now();
    if (e.type === "pointerdown") inInk = !!(e.target as Element | null)?.closest?.(".ink.beside");
  };
  const kinds = ["pointerdown", "pointermove", "keydown", "wheel"];
  for (const k of kinds) window.addEventListener(k, touch, { capture: true, passive: true });
  const leave = () => void flush();
  window.addEventListener("blur", leave);
  const t = window.setInterval(tick, EVERY * 1000);
  return () => {
    for (const k of kinds) window.removeEventListener(k, touch, { capture: true });
    window.removeEventListener("blur", leave);
    window.clearInterval(t);
    leave();
  };
}

/** The last seven days: minutes of theory and of practice, in one Track or in all. */
export function lastWeek(all: Times, rel?: string, day = today()): [number, number] {
  const from = addDays(day, -6);
  const out: [number, number] = [0, 0];
  for (const [d, byTrack] of Object.entries(all)) {
    if (d < from || d > day) continue;
    for (const [r, [a, b]] of Object.entries(byTrack)) {
      if (rel !== undefined && r !== rel) continue;
      out[0] += a;
      out[1] += b;
    }
  }
  return out;
}

export const inWords = (min: number) => {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

/** What the two numbers say. Nothing until there is something to say. */
export function verdict([theory, practice]: [number, number]): { text: string; more: boolean } | null {
  if (theory + practice < 15) return null;
  if (practice >= theory * GUIDE) return { text: theory < 1 ? "All practice. When you get stuck, a little theory pays off quickly." : "You do far more than you read. That is how skills are learned.", more: false };
  if (practice >= theory) return { text: `More doing than reading, which is the right way round. For a skill, about ${GUIDE} hours of practice for each hour of theory is a good guide.`, more: false };
  return { text: `You read more than you practise. To learn how to do something, about ${GUIDE} hours of practice for each hour of theory is a good guide. A course with little to do needs less.`, more: true };
}
