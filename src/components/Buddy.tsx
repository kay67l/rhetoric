import { greeting } from "../greet";
import { whenArrived } from "../splash";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { readTimer, writeTimer } from "./FocusTimer";

/** "Bit", a small pixel companion in the corner. It idles, blinks, falls asleep
 *  when you're away, and pops up with a line when something happens: a focus
 *  round ends, a question is mastered, the agent starts, new lab tools appear.
 *  Anything in the app can make it speak with buddySay(). */

import type { BuddyAction, BuddyLine, Mood } from "../buddy";
import { resting } from "../rest";
export { buddySay } from "../buddy";

const KEY = "rhetoric.buddy";

/* 16×16 pixel sprite. Body is drawn once; eyes and mouth change with mood. */
function Sprite({ mood, blink, frame }: { mood: Mood; blink: boolean; frame: number }) {
  const px = (x: number, y: number, c: string, w = 1, h = 1) => <rect key={`${x}-${y}-${c}-${w}`} x={x} y={y} width={w} height={h} fill={c} />;
  const body = "#3ddc97";
  const dark = "#1a7a52";
  const ink = "#0b0e14";
  const light = frame % 2 ? "#ffd166" : "#ff8fab";
  const eyesClosed = blink || mood === "sleep";
  const parts = [
    // antenna
    px(7, 0, light, 2, 1),
    px(8, 1, dark),
    // head/body
    px(4, 2, body, 8, 1),
    px(3, 3, body, 10, 1),
    px(2, 4, body, 12, 7),
    px(3, 11, body, 10, 1),
    px(4, 12, body, 8, 1),
    // shading
    px(2, 10, dark, 12, 1),
    px(3, 11, dark, 10, 1),
    // screen face
    px(4, 4, ink, 8, 5),
    // feet
    px(4, 13, dark, 2, 1),
    px(10, 13, dark, 2, 1),
    // arms
    px(1, 7, dark, 1, 2),
    px(14, mood === "happy" || mood === "wow" ? 5 : 7, dark, 1, 2),
  ];
  const eye = "#3ddc97";
  const face: ReactElement[] = [];
  if (eyesClosed) {
    face.push(px(5, 6, eye, 2, 1), px(9, 6, eye, 2, 1));
  } else if (mood === "happy") {
    face.push(px(5, 5, eye), px(6, 5, eye), px(5, 6, ink), px(9, 5, eye), px(10, 5, eye));
    face.push(px(4, 6, eye), px(7, 6, eye), px(8, 6, eye), px(11, 6, eye));
  } else if (mood === "think") {
    face.push(px(6, 5, eye, 1, 2), px(10, 5, eye, 1, 2));
  } else if (mood === "wow") {
    face.push(px(5, 5, eye, 2, 2), px(9, 5, eye, 2, 2));
  } else {
    face.push(px(5, 5, eye, 1, 2), px(10, 5, eye, 1, 2));
  }
  // mouth
  if (mood === "wow") face.push(px(7, 7, eye, 2, 1));
  else if (mood === "happy") face.push(px(6, 7, eye, 4, 1));
  else if (mood !== "sleep") face.push(px(7, 7, eye, 2, 1));
  return (
    <svg viewBox="0 0 16 14" className="bit-sprite" shapeRendering="crispEdges">
      {parts}
      {face}
    </svg>
  );
}

const IDLE_LINES = [
  "Reading counts as studying. Highlight a line and press Ask if it doesn't click.",
  "Tip: Ctrl+K finds any note. Ctrl+J opens your agent.",
  "Stuck on a question? Ask for one hint, not the answer.",
  "Write the working by hand in Ink, then Send to agent to check it.",
  "Short break? I'll keep an eye on the timer.",
  "A question is mastered after two clean solves on different days.",
];

export default function Buddy() {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) !== "off");
  const [say, setSay] = useState<{ text: string; mood: Mood; actions?: BuddyAction[] } | null>(null);
  const [mood, setMood] = useState<Mood>("idle");
  const [blink, setBlink] = useState(false);
  const [frame, setFrame] = useState(0);
  const [menu, setMenu] = useState(false);
  const [pop, setPop] = useState(0);
  const lastActive = useRef(Date.now());
  const hideTimer = useRef(0);

  const speak = (text: string, m: Mood = "happy", ms = 6000, actions?: BuddyAction[]) => {
    window.clearTimeout(hideTimer.current);
    setSay({ text, mood: m, actions });
    setMood(m);
    setPop((n) => n + 1);
    hideTimer.current = window.setTimeout(() => {
      setSay(null);
      setMood("idle");
    }, ms);
  };

  // listen to the app
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<BuddyLine>).detail;
      if (localStorage.getItem(KEY) !== "off") speak(d.text, d.mood, d.ms, d.actions);
    };
    window.addEventListener("rhetoric-buddy", f);
    return () => window.removeEventListener("rhetoric-buddy", f);
  }, []);

  // greeting
  useEffect(() => {
    if (!on) return;
    let id = 0;
    const off = whenArrived(() => {
      id = window.setTimeout(() => {
        if (!document.querySelector(".checkin")) speak(`${greeting()}. What are we working on?`, "happy", 5000); // the check-in greets already
      }, 900);
    });
    return () => {
      off();
      window.clearTimeout(id);
    };
  }, [on]);

  // blink, antenna light, sleep when idle, the odd tip
  useEffect(() => {
    const act = () => {
      lastActive.current = Date.now();
      setMood((m) => (m === "sleep" ? "wow" : m));
    };
    window.addEventListener("pointermove", act);
    window.addEventListener("keydown", act);
    const t1 = window.setInterval(() => {
      setBlink(true);
      window.setTimeout(() => setBlink(false), 140);
    }, 3800);
    const t2 = window.setInterval(() => resting() || setFrame((f) => f + 1), 900);
    const t3 = window.setInterval(() => {
      const idle = Date.now() - lastActive.current;
      if (idle > 5 * 60_000) setMood((m) => (m === "idle" ? "sleep" : m));
      else setMood((m) => (m === "sleep" ? "idle" : m));
    }, 15_000);
    const t4 = window.setInterval(() => {
      if (Date.now() - lastActive.current < 60_000 && Math.random() < 0.5) speak(IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)], "think", 7000);
    }, 25 * 60_000);
    return () => {
      window.removeEventListener("pointermove", act);
      window.removeEventListener("keydown", act);
      [t1, t2, t3, t4].forEach((t) => window.clearInterval(t));
    };
  }, []);

  if (!on)
    return (
      <button className="bit-peek" title="Bring Bit back" onClick={() => (localStorage.setItem(KEY, "on"), setOn(true))}>
        <Sprite mood="sleep" blink={false} frame={0} />
      </button>
    );

  return (
    <div className="bit" data-mood={mood}>
      {say && (
        <div key={pop} className="bit-bubble">
          {say.text}
          {say.actions && (
            <span className="bit-actions">
              {say.actions.map((a) => (
                <button key={a.label} onClick={() => (setSay(null), setMood("idle"), a.run())}>
                  {a.label}
                </button>
              ))}
            </span>
          )}
        </div>
      )}
      {menu && (
        <div className="bit-menu">
          <button
            onClick={() => {
              const s = readTimer();
              writeTimer({ ...s, float: true, endsAt: s.endsAt ?? Date.now() + s.left * 1000 });
              setMenu(false);
              speak("Focus mode. I'll tell you when it's break time.", "happy", 4000);
            }}
          >
            ▶ start a focus round
          </button>
          <button onClick={() => (setMenu(false), speak(IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)], "think", 7000))}>? give me a tip</button>
          <button onClick={() => (setMenu(false), localStorage.setItem(KEY, "off"), setOn(false))}>_ hide Bit</button>
        </div>
      )}
      <button key={`b${pop}`} className="bit-body" onClick={() => setMenu((m) => !m)} title="Bit">
        <Sprite mood={mood} blink={blink} frame={frame} />
        {mood === "sleep" && <span className="bit-z">z</span>}
      </button>
    </div>
  );
}
