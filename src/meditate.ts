import { readJson, writeJson } from "./api";
import type { Settings } from "./settings";
import { today } from "./study";

/** A few quiet minutes before studying. When Rhetoric opens it can ask for them
 *  first: the app stays shut until the time that was chosen is over. */

export type When = "always" | "daily" | "never";
export const WHENS: { id: When; label: string }[] = [
  { id: "always", label: "Every time" },
  { id: "daily", label: "Once a day" },
  { id: "never", label: "Never" },
];
export const MINUTES = [2, 5, 10, 15, 20];
export const LONGEST = 120;

/* ---------- how it is done ---------- */

export interface How {
  minutes: number;
  bell: boolean;
  /** A circle to breathe with. */
  circle: boolean;
}
const KEY = "rhetoric.meditate";
export function howNow(): How {
  try {
    const h = { minutes: 5, bell: true, circle: true, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<How>) };
    return { ...h, minutes: fair(h.minutes) };
  } catch {
    return { minutes: 5, bell: true, circle: true };
  }
}
export const setHow = (h: How) => localStorage.setItem(KEY, JSON.stringify(h));
export const fair = (n: number) => Math.min(LONGEST, Math.max(1, Math.round(n) || 5));

/** Does Rhetoric ask for it now, as it opens? */
export function asksNow(s: Settings): boolean {
  if ((window as unknown as { __rhetoricDemo?: boolean }).__rhetoricDemo && !new URLSearchParams(location.search).has("meditate")) return false; // the preview opens at once
  if (s.meditate === "never") return false;
  return s.meditate !== "daily" || localStorage.getItem(DAY) !== today();
}

/** Start one from a button. */
export const startMeditation = (minutes: number) => window.dispatchEvent(new CustomEvent<number>("rhetoric-meditate", { detail: minutes }));

/* ---------- what was done ---------- */

const DAY = "rhetoric.meditated";
const FILE = ".rhetoric/meditation.json";
export interface Sat {
  day: string;
  minutes: number;
}
export const sessions = () => readJson<Sat[]>(FILE, []).then((l) => (Array.isArray(l) ? l.filter((x) => x?.day && x.minutes > 0) : []));
export async function finished(minutes: number) {
  localStorage.setItem(DAY, today());
  await writeJson(FILE, [...(await sessions()), { day: today(), minutes }].slice(-2000)).catch(() => undefined);
  window.dispatchEvent(new Event("rhetoric-meditated"));
}

/* ---------- sound ---------- */

let sound: AudioContext | null = null;
/** A soft bell. The first one has to come from a click; after that it may ring by itself. */
export function bell(loud = 0.16) {
  try {
    sound ??= new AudioContext();
    const ctx = sound;
    void ctx.resume();
    const t = ctx.currentTime + 0.05;
    // the uneven overtones of a singing bowl, each fading at its own pace
    for (const [ratio, part, secs] of [[1, 1, 6], [1.004, 0.6, 5.5], [2.74, 0.34, 3.6], [5.18, 0.13, 1.8]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 262 * ratio;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(loud * part, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + secs + 0.1);
    }
    window.setTimeout(() => void ctx.suspend().catch(() => undefined), 6500); // an open one keeps the sound card awake
  } catch {
    /* no sound here */
  }
}
