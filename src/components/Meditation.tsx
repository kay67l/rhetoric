import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Bell, BellOff, CircleDot, Flower2, Play } from "lucide-react";
import { api } from "../api";
import { LONGEST, MINUTES, WHENS, bell, fair, finished, howNow, sessions, setHow, startMeditation, type How, type Sat, type When } from "../meditate";
import { still } from "../motion";
import type { Settings } from "../settings";
import { addDays, today } from "../study";
import Logo from "./Logo";

const IN = 4000;
const CYCLE = 10_000; // four seconds in, six out
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const mins = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;

/** How long, and with what. */
function Choose({ how, onHow, onStart, label }: { how: How; onHow: (h: How) => void; onStart: () => void; label: string }) {
  const own = !MINUTES.includes(how.minutes);
  const [typed, setTyped] = useState(own ? String(how.minutes) : "");
  const go = useRef<HTMLButtonElement>(null);
  return (
    <form
      className="calm-choose"
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <div className="calm-minutes" role="radiogroup" aria-label="How many minutes">
        {MINUTES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={!typed && how.minutes === m}
            className={!typed && how.minutes === m ? "on" : ""}
            onClick={() => {
              setTyped("");
              onHow({ ...how, minutes: m });
              go.current?.focus();
            }}
          >
            <b>{m}</b> min
          </button>
        ))}
        <label className={typed ? "on" : ""}>
          <input
            type="number"
            min={1}
            max={LONGEST}
            value={typed}
            placeholder="Other"
            aria-label="Another number of minutes"
            onChange={(e) => {
              setTyped(e.target.value);
              if (e.target.value) onHow({ ...how, minutes: fair(+e.target.value) });
            }}
          />
          min
        </label>
      </div>
      <div className="calm-with">
        <button type="button" className={how.circle ? "on" : ""} aria-pressed={how.circle} onClick={() => onHow({ ...how, circle: !how.circle })}>
          <CircleDot size={15} /> Circle to breathe with
        </button>
        <button
          type="button"
          className={how.bell ? "on" : ""}
          aria-pressed={how.bell}
          onClick={() => {
            if (!how.bell) bell(0.08);
            onHow({ ...how, bell: !how.bell });
          }}
        >
          {how.bell ? <Bell size={15} /> : <BellOff size={15} />} Bell at the start and the end
        </button>
      </div>
      <button ref={go} className="btn primary calm-go" autoFocus>
        <Play size={16} /> {label}
      </button>
    </form>
  );
}

function useHow() {
  const [how, set] = useState(howNow);
  return [how, (h: How) => (setHow(h), set(h))] as const;
}

const WORDS: [from: number, to: number, say: string][] = [
  [0, 9, "Sit comfortably and let your shoulders drop."],
  [10, 20, "You only have to breathe."],
];
/** What is said, if anything. Mostly nothing. */
function saying(gone: number, left: number, circle: boolean) {
  if (left <= 20) return "Almost there. Notice how you feel now.";
  const first = WORDS.find(([a, b]) => gone >= a && gone < b);
  if (first) return first[2];
  if (gone % 90 >= 60 && gone % 90 < 70) return circle ? "If your mind wandered, come back to the circle." : "If your mind wandered, come back to your breath.";
  return "";
}

/** The whole window, quiet. `locked`: the app opens only when it is over. */
export default function Meditation({ locked, minutes, firstTime, onNever, onDone }: { locked: boolean; minutes?: number; firstTime?: boolean; onNever?: () => void; onDone: () => void }) {
  const [how, onHow] = useHow();
  const [run, setRun] = useState<{ from: number; to: number; minutes: number } | null>(null);
  const [over, setOver] = useState(0); // the minutes that were done
  const [now, setNow] = useState(Date.now);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const start = (m: number) => {
    if (how.bell) bell();
    const from = Date.now();
    setNow(from);
    setRun({ from, to: from + m * 60_000, minutes: m });
  };
  const begun = useRef(false);
  useEffect(() => {
    if (!minutes || begun.current) return;
    begun.current = true;
    start(minutes);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const left = run ? Math.max(0, Math.ceil((run.to - now) / 1000)) : 0;
  useEffect(() => {
    if (!run) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t < run.to) return;
      if (how.bell) bell();
      setOver(run.minutes);
      setRun(null);
      void finished(run.minutes);
    };
    const id = window.setInterval(tick, 250);
    // the screen stays on, where the system allows it
    const awake = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null);
    return () => {
      window.clearInterval(id);
      void awake?.then((w) => w?.release()).catch(() => undefined);
    };
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = (then: () => void) => {
    setLeaving(true);
    window.setTimeout(then, 380);
  };

  // Nothing of the app behind it can be reached: no shortcuts, no Tab, no Gemini page on top.
  const end = useRef<() => void>(() => undefined);
  end.current = () => !locked && leave(onDone);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") end.current();
      if (e.key === "Escape" || e.altKey || ((e.ctrlKey || e.metaKey) && !["a", "c", "v", "x"].includes(e.key.toLowerCase()))) e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", keys, true);
    void api.embedHide().catch(() => undefined);
    return () => {
      window.removeEventListener("keydown", keys, true);
      window.setTimeout(() => window.dispatchEvent(new Event("rhetoric-uncovered")), 50);
    };
  }, []);
  useLayoutEffect(() => {
    box.current?.querySelector<HTMLElement>(".calm-go")?.focus();
  }, [run, over]);

  const gone = run ? Math.max(0, now - run.from) : 0;
  const inhale = gone % CYCLE < IN;
  const say = run ? saying(Math.floor(gone / 1000), left, how.circle) : "";

  return (
    <div className={`calm ${leaving ? "leaving" : ""}`} role="dialog" aria-modal="true" aria-label="Meditation" ref={box}>
      {run ? (
        <div className="calm-sit">
          <div className={`calm-ring ${how.circle ? "" : "plain"}`} style={{ ["--p" as string]: `${(1 - left / (run.minutes * 60)) * 360}deg` }}>
            {how.circle && (
              <>
                <Breath from={run.from} />
                <span key={String(inhale)}>{inhale ? "Breathe in" : "Breathe out"}</span>
              </>
            )}
          </div>
          <p className="calm-say" key={say}>
            {say}
          </p>
          <div className="calm-left">
            <b role="timer">{clock(left)}</b>
            <button className="linkish" onClick={() => (locked ? setRun(null) : leave(onDone))}>
              {locked ? "Change the time" : "End now"}
            </button>
          </div>
        </div>
      ) : over ? (
        <div className="calm-card">
          <Flower2 size={42} strokeWidth={1.3} className="calm-flower" />
          <h2>That was {mins(over)}</h2>
          <p>Take the quiet with you.</p>
          <button className="btn primary calm-go" autoFocus onClick={() => leave(onDone)}>
            {locked ? "Open Rhetoric" : "Back to Rhetoric"} <ArrowRight size={16} />
          </button>
        </div>
      ) : (
        <div className="calm-card">
          <Logo size={46} />
          <h2>First, be still for a moment</h2>
          <p>{firstTime ? "Rhetoric now opens with a short meditation. Choose how long. The app opens when the time is up." : "How long do you want to meditate? Rhetoric opens when the time is up."}</p>
          <Choose how={how} onHow={onHow} onStart={() => start(how.minutes)} label="Start" />
          {firstTime && (
            <button className="linkish calm-never" onClick={() => leave(() => onNever?.())}>
              Not for me, open Rhetoric without it
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** When Rhetoric asks for it. */
export function AskWhen({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const at: When = settings.meditate ?? "always";
  return (
    <div className="segmented" role="radiogroup" aria-label="Meditate before Rhetoric opens">
      {WHENS.map((w) => (
        <button key={w.id} role="radio" aria-checked={at === w.id} className={at === w.id ? "on" : ""} onClick={() => onChange({ ...settings, meditate: w.id })}>
          {w.label}
        </button>
      ))}
    </div>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The Meditate tab. */
export function MeditatePage({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [how, onHow] = useHow();
  const [all, setAll] = useState<Sat[]>([]);
  useEffect(() => {
    const load = () => void sessions().then(setAll);
    load();
    window.addEventListener("rhetoric-meditated", load);
    return () => window.removeEventListener("rhetoric-meditated", load);
  }, []);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map((day) => ({ day, minutes: all.filter((s) => s.day === day).reduce((n, s) => n + s.minutes, 0) }));
  const total = week.reduce((n, d) => n + d.minutes, 0);
  const most = Math.max(10, ...week.map((d) => d.minutes));
  return (
    <div className="page-wrap calm-page">
      <div className="hero">
        <div>
          <h1>Meditate</h1>
          <p>A few quiet minutes, so that you start with a clear head.</p>
        </div>
      </div>
      <div className="card static">
        <Choose how={how} onHow={onHow} onStart={() => startMeditation(how.minutes)} label={`Start ${mins(how.minutes)}`} />
      </div>
      <div className="section-title">Before Rhetoric opens</div>
      <AskWhen settings={settings} onChange={onChange} />
      <p className="saved calm-note">
        {settings.meditate === "never" ? "Rhetoric opens at once. You can still meditate here." : `You choose how long, and the app stays shut until the time is up${settings.meditate === "daily" ? ". After that it opens at once for the rest of the day" : ""}.`}
      </p>
      <div className="section-title">Last seven days</div>
      <div className="calm-week">
        {week.map((d) => (
          <div key={d.day} title={d.minutes ? mins(d.minutes) : "None"}>
            <span>{d.minutes || ""}</span>
            <i style={{ height: d.minutes ? Math.max(6, (d.minutes / most) * 64) : 2 }} className={d.minutes ? "on" : ""} />
            <small>{d.day === today() ? "Today" : DAYS[new Date(`${d.day}T12:00:00`).getDay()]}</small>
          </div>
        ))}
      </div>
      <p className="saved calm-note">{total ? `${mins(total)} in the last seven days.` : "Nothing yet. Two minutes is a good start."}</p>
    </div>
  );
}

/** The circles that grow and shrink. Twenty-five small steps a second look
 *  smooth at this pace, and keep the laptop quiet: a CSS animation draws sixty. */
function Breath({ from }: { from: number }) {
  const rings = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    if (still()) return;
    const step = () => {
      const t = (Date.now() - from) % CYCLE;
      const p = t < IN ? t / IN : 1 - (t - IN) / (CYCLE - IN);
      const size = 0.75 - Math.cos(Math.PI * Math.max(0, p)) / 4;
      for (const el of rings.current) if (el) el.style.transform = `scale(${size.toFixed(4)})`;
    };
    step();
    const timer = window.setInterval(step, 40);
    return () => window.clearInterval(timer);
  }, [from]);
  return (
    <>
      {[0, 1, 2].map((n) => (
        <i key={n} ref={(el) => void (rings.current[n] = el)} />
      ))}
    </>
  );
}
