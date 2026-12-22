import { useEffect, useRef, useState } from "react";
import { ExternalLink, Maximize2, Minimize2, Pause, Pin, PinOff, Play, RotateCcw, SkipForward, Timer, X } from "lucide-react";
import { api } from "../api";
import { buddySay } from "../buddy";

/** Focus timer state lives in localStorage so the Toolkit card, the floating
 *  timer on every screen and the pop-out window all show the same clock. */

const KEY = "rhetoric.timer";
const EVT = "rhetoric-timer";

export interface TimerState {
  phase: "focus" | "break";
  endsAt: number | null; // set while running
  left: number; // seconds left while paused
  rounds: number;
  focusMin: number;
  breakMin: number;
  float: boolean; // show on every screen
  compact: boolean;
  pos: { x: number; y: number } | null; // floating position (px from right / bottom)
  sound: boolean;
}

const DEFAULT: TimerState = { phase: "focus", endsAt: null, left: 25 * 60, rounds: 0, focusMin: 25, breakMin: 5, float: false, compact: false, pos: null, sound: true };

export function readTimer(): TimerState {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT;
  }
}

export function writeTimer(s: TimerState) {
  localStorage.setItem(KEY, JSON.stringify(s));
  window.dispatchEvent(new Event(EVT));
}

const len = (s: TimerState, phase = s.phase) => (phase === "focus" ? s.focusMin : s.breakMin) * 60;
export const secondsLeft = (s: TimerState) => (s.endsAt ? Math.max(0, Math.round((s.endsAt - Date.now()) / 1000)) : s.left);

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = [660, 880, 990][i];
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.32);
    });
  } catch {
    /* no audio */
  }
}

/** Shared timer hook. Every copy ticks, but only one performs the phase change. */
export function useTimer() {
  const [s, setS] = useState<TimerState>(readTimer);
  const [, tick] = useState(0);
  useEffect(() => {
    const sync = () => setS(readTimer());
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", (e) => e.key === KEY && sync());
    return () => window.removeEventListener(EVT, sync);
  }, []);
  useEffect(() => {
    if (!s.endsAt) return;
    const id = window.setInterval(() => {
      // re-read too: storage events between windows aren't reliable in every webview
      const n = readTimer();
      setS((prev) => (JSON.stringify(prev) === JSON.stringify(n) ? prev : n));
      tick((x) => x + 1);
    }, 500);
    return () => window.clearInterval(id);
  }, [s.endsAt]);

  const left = secondsLeft(s);
  useEffect(() => {
    if (!s.endsAt || left > 0) return;
    const now = readTimer();
    if (now.endsAt !== s.endsAt) return; // another view already moved on
    const phase = s.phase === "focus" ? "break" : "focus";
    if (s.sound) chime();
    try {
      new Notification(phase === "break" ? `Focus done. Take a ${s.breakMin} minute break.` : "Break over. Back to it.");
    } catch {
      /* notifications unavailable */
    }
    buddySay(phase === "break" ? `Round done. ${s.breakMin} minutes off, stretch a bit.` : "Break's over. Back to it?", phase === "break" ? "happy" : "wow");
    writeTimer({ ...now, phase, endsAt: null, left: len(now, phase), rounds: now.rounds + (s.phase === "focus" ? 1 : 0) });
  });

  const set = (p: Partial<TimerState>) => writeTimer({ ...readTimer(), ...p });
  const actions = {
    start: () => set({ endsAt: Date.now() + secondsLeft(readTimer()) * 1000 }),
    pause: () => set({ endsAt: null, left: secondsLeft(readTimer()) }),
    reset: () => set({ endsAt: null, phase: "focus", left: len(readTimer(), "focus") }),
    skip: () => {
      const cur = readTimer();
      const phase = cur.phase === "focus" ? "break" : "focus";
      set({ endsAt: null, phase, left: len(cur, phase) });
    },
    set,
  };
  return { s, left, pct: 1 - left / Math.max(1, len(s)), ...actions };
}

const mmss = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/** The Toolkit card: full controls and settings. */
export function FocusTimerCard() {
  const t = useTimer();
  const { s } = t;
  return (
    <div className="card static tool">
      <h3>
        <Timer size={16} color="var(--accent)" /> Focus timer
      </h3>
      <p>
        {s.focusMin} minutes of focus, then a {s.breakMin} minute break. {s.rounds} rounds done.
      </p>
      <div className="timer" style={{ ["--p" as string]: `${t.pct * 360}deg`, ["--c" as string]: s.phase === "focus" ? "var(--accent)" : "var(--good)" }}>
        <div>
          <b>{mmss(t.left)}</b>
          <small>{s.phase === "focus" ? "Focus" : "Break"}</small>
        </div>
      </div>
      <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
        {s.endsAt ? (
          <button className="btn" onClick={t.pause}>
            <Pause size={14} /> Pause
          </button>
        ) : (
          <button className="btn primary" onClick={t.start}>
            <Play size={14} /> Start
          </button>
        )}
        <button className="btn" onClick={t.skip} title="Skip to the next phase">
          <SkipForward size={14} />
        </button>
        <button className="btn" onClick={t.reset}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <div className="timer-opts">
        <label>
          Focus
          <input type="number" min={1} max={180} value={s.focusMin} onChange={(e) => t.set({ focusMin: Math.max(1, +e.target.value || 25), ...(s.endsAt || s.phase !== "focus" ? {} : { left: Math.max(1, +e.target.value || 25) * 60 }) })} /> min
        </label>
        <label>
          Break
          <input type="number" min={1} max={60} value={s.breakMin} onChange={(e) => t.set({ breakMin: Math.max(1, +e.target.value || 5), ...(s.endsAt || s.phase !== "break" ? {} : { left: Math.max(1, +e.target.value || 5) * 60 }) })} /> min
        </label>
        <label>
          <input type="checkbox" checked={s.sound} onChange={(e) => t.set({ sound: e.target.checked })} /> Sound
        </label>
      </div>
      <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
        <button className={`btn small ${s.float ? "primary" : ""}`} onClick={() => t.set({ float: !s.float })}>
          {s.float ? <PinOff size={13} /> : <Pin size={13} />} {s.float ? "Stop floating" : "Float on every screen"}
        </button>
        <button className="btn small" onClick={() => api.openTimerWindow().catch(() => t.set({ float: true }))} title="A small window that stays on top of other apps, like your PDF reader">
          <ExternalLink size={13} /> Pop out on top
        </button>
      </div>
    </div>
  );
}

/** Small draggable timer shown over every screen while float is on. */
export function FloatingTimer() {
  const t = useTimer();
  const { s } = t;
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const pos = s.pos ?? { x: 20, y: 20 };
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);
  if (!s.float) return null;
  const p = live ?? pos;

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setLive({
      x: Math.min(window.innerWidth - 80, Math.max(0, d.px - (e.clientX - d.x))),
      y: Math.min(window.innerHeight - 40, Math.max(0, d.py - (e.clientY - d.y))),
    });
  };
  const onUp = () => {
    if (drag.current && live) t.set({ pos: live });
    drag.current = null;
    setLive(null);
  };

  const colour = s.phase === "focus" ? "var(--accent)" : "var(--good)";
  return (
    <div
      className={`float-timer ${s.compact ? "compact" : ""} ${s.endsAt ? "running" : ""}`}
      style={{ right: p.x, bottom: p.y, ["--c" as string]: colour, ["--p" as string]: `${t.pct * 360}deg` }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      title="Drag to move"
    >
      <div className="ft-ring">
        <div />
      </div>
      <div className="ft-text">
        <b>{mmss(t.left)}</b>
        {!s.compact && <small>{s.phase === "focus" ? `Focus · round ${s.rounds + 1}` : "Break"}</small>}
      </div>
      {s.endsAt ? (
        <button className="icon-btn" onClick={t.pause} title="Pause">
          <Pause size={14} />
        </button>
      ) : (
        <button className="icon-btn" onClick={t.start} title="Start">
          <Play size={14} />
        </button>
      )}
      {!s.compact && (
        <>
          <button className="icon-btn" onClick={t.skip} title="Skip">
            <SkipForward size={14} />
          </button>
          <button className="icon-btn" onClick={t.reset} title="Reset">
            <RotateCcw size={14} />
          </button>
        </>
      )}
      <button className="icon-btn" onClick={() => t.set({ compact: !s.compact })} title={s.compact ? "Bigger" : "Smaller"}>
        {s.compact ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
      </button>
      {!s.compact && (
        <button className="icon-btn" onClick={() => t.set({ float: false })} title="Hide (turn back on in Toolkit or the sidebar)">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/** Content of the pop-out always-on-top window. */
export function TimerWindow() {
  const t = useTimer();
  const { s } = t;
  useEffect(() => {
    document.title = `${mmss(t.left)} ${s.phase === "focus" ? "Focus" : "Break"}`;
  });
  return (
    <div className="timer-window" style={{ ["--c" as string]: s.phase === "focus" ? "var(--accent)" : "var(--good)", ["--p" as string]: `${t.pct * 360}deg` }}>
      <div className="ft-ring big">
        <div />
      </div>
      <div className="ft-text">
        <b>{mmss(t.left)}</b>
        <small>{s.phase === "focus" ? `Focus · round ${s.rounds + 1}` : "Break"}</small>
      </div>
      <div className="tw-btns">
        {s.endsAt ? (
          <button className="icon-btn" onClick={t.pause} title="Pause">
            <Pause size={16} />
          </button>
        ) : (
          <button className="icon-btn" onClick={t.start} title="Start">
            <Play size={16} />
          </button>
        )}
        <button className="icon-btn" onClick={t.skip} title="Skip">
          <SkipForward size={16} />
        </button>
        <button className="icon-btn" onClick={t.reset} title="Reset">
          <RotateCcw size={16} />
        </button>
      </div>
    </div>
  );
}

/** Sidebar entry: shows the clock while running and toggles the floating timer. */
export function TimerNavButton() {
  const t = useTimer();
  const { s } = t;
  return (
    <button className={`nav-item ${s.float ? "active" : ""}`} onClick={() => t.set({ float: !s.float })} title="Show the focus timer on every screen">
      <Timer size={16} /> Focus timer {(s.endsAt || t.left < (s.phase === "focus" ? s.focusMin : s.breakMin) * 60) && <span className="kbd">{mmss(t.left)}</span>}
    </button>
  );
}
