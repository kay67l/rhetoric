import { useEffect, useRef, useState } from "react";
import { BatteryFull, BatteryLow, BatteryMedium, CalendarCheck, Loader2 } from "lucide-react";
import type { Track } from "../api";
import { buddySay } from "../buddy";
import { greeting } from "../greet";
import { planDay, setDraft, type Energy } from "../planner";
import { dueSummary, loadPlan } from "../reviewPlan";
import { addDays, daysUntil, loadSchedule, today } from "../study";
import { whenArrived } from "../splash";
import Logo from "./Logo";

/** The first thing of the day: how much energy is there, and is a plan wanted?
 *  The plan is made on the spot from what is due and which exams are close. */

const KEY = "rhetoric.checkin";
export interface CheckedIn {
  day: string;
  energy?: Energy;
}
export const lastCheckIn = (): CheckedIn | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as CheckedIn | null;
  } catch {
    return null;
  }
};
/** Ask now, from a button. */
export const openCheckIn = () => window.dispatchEvent(new Event("rhetoric-checkin"));

const LEVELS: { id: Energy; label: string; icon: typeof BatteryLow; plan: string; line: string }[] = [
  { id: "low", label: "Low", icon: BatteryLow, plan: "Two short sessions of 25 minutes.", line: "Low energy is fine. Two short ones and you're done." },
  { id: "steady", label: "Steady", icon: BatteryMedium, plan: "Three sessions of 40 minutes, with breaks.", line: "Three sessions today. Start with the first one." },
  { id: "good", label: "Good", icon: BatteryFull, plan: "Four sessions of 50 minutes, the hard ones first.", line: "Strong day. The hard ones first." },
];

interface Props {
  tracks: Track[];
  name?: string;
  /** Ask by itself when the app opens on a new day. */
  daily: boolean;
  /** A mock exam is on screen. */
  exam: boolean;
  onName: (name: string) => void;
  onPlanned: () => void;
}

export default function CheckIn({ tracks, name, daily, exam, onName, onPlanned }: Props) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [typed, setTyped] = useState("");
  const [facts, setFacts] = useState("");
  const [busy, setBusy] = useState(false);
  const askName = useRef(false); // decided when it opens, so the box doesn't vanish while typing

  const show = () => {
    askName.current = !name?.trim();
    setEnergy(null);
    setBusy(false);
    setLeaving(false);
    setOpen(true);
    void Promise.all([loadPlan(tracks), loadSchedule()]).then(([plan, items]) => {
      const due = dueSummary(plan);
      const exam = items.filter((i) => i.kind === "exam" && daysUntil(i.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
      const n = exam ? daysUntil(exam.date) : 0;
      const t = tracks.find((x) => x.id === exam?.track);
      setFacts(
        [due.total > 0 && `${due.total} ${due.total === 1 ? "thing" : "things"} to review`, exam && `${exam.title || t?.name || "Exam"} ${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}`].filter(Boolean).join(" · "),
      );
    });
  };
  const showRef = useRef(show);
  showRef.current = show;

  useEffect(() => {
    const f = () => showRef.current();
    window.addEventListener("rhetoric-checkin", f);
    return () => window.removeEventListener("rhetoric-checkin", f);
  }, []);
  const has = tracks.length > 0;
  const examRef = useRef(exam);
  examRef.current = exam;
  useEffect(() => {
    if (!daily || !has || lastCheckIn()?.day === today()) return;
    return whenArrived(() => !examRef.current && showRef.current()); // it would take the keys of a mock exam that is still going
  }, [daily, has]);

  const close = (then?: () => void) => {
    localStorage.setItem(KEY, JSON.stringify({ day: today(), energy: energy ?? undefined }));
    localStorage.setItem("rhetoric.reminded", today()); // what is due was just said
    if (askName.current && typed.trim()) onName(typed.trim());
    setLeaving(true);
    window.setTimeout(() => {
      setOpen(false);
      then?.();
    }, 200);
  };
  const plan = async () => {
    const level = LEVELS.find((l) => l.id === energy);
    if (!level || busy) return;
    setBusy(true);
    let now = new Date();
    let items = await planDay(tracks, level.id, now).catch(() => []);
    if (!items.length) {
      // Too late for anything today: tomorrow morning instead.
      now = new Date(`${addDays(today(), 1)}T08:00:00`);
      items = await planDay(tracks, level.id, now).catch(() => []);
    }
    setDraft({ stage: "ready", since: Date.now(), day: items[0]?.date ?? today(), items });
    close(() => {
      onPlanned();
      buddySay(items[0] && items[0].date !== today() ? "It's late, so this is for tomorrow. Get some sleep." : level.line, "happy", 9000);
    });
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
    if (e.key === "Escape") close();
    else if (e.key === "Enter" && energy && !(e.target as HTMLElement).closest("button")) void plan();
    else if (!typing && ["1", "2", "3"].includes(e.key)) setEnergy(LEVELS[Number(e.key) - 1].id);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [open]);

  if (!open) return null;
  const level = LEVELS.find((l) => l.id === energy);
  return (
    <div className={`overlay checkin-over ${leaving ? "leaving" : ""}`}>
      <div className="checkin" role="dialog" aria-label="Daily check-in">
        <Logo size={46} />
        <h2>{askName.current && typed.trim() ? `${greeting().split(",")[0]}, ${typed.trim()}` : greeting()}</h2>
        {askName.current && <input className="checkin-name" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="What should I call you?" maxLength={40} />}
        <p>How much energy do you have today?</p>
        <div className="checkin-levels">
          {LEVELS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`lv-${id} ${energy === id ? "on" : ""}`} onClick={() => setEnergy(id)}>
              <Icon size={30} strokeWidth={1.6} />
              {label}
            </button>
          ))}
        </div>
        <p className="checkin-plan" key={energy ?? "none"}>
          {level?.plan ?? (facts || "Pick one and I'll fit the day to it.")}
        </p>
        <div className="checkin-row">
          <button className="btn primary" disabled={!energy || busy} onClick={() => void plan()}>
            {busy ? <Loader2 size={15} className="spin" /> : <CalendarCheck size={15} />} Plan my day
          </button>
          <button className="btn" onClick={() => close()}>
            Not today
          </button>
        </div>
        {level && facts && <small>{facts}</small>}
      </div>
    </div>
  );
}
