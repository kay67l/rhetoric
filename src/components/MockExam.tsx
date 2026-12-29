import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Bot, Calculator, Play, Timer, X } from "lucide-react";
import type { Track } from "../api";
import { loadPlans, readiness, type Readiness } from "../exams";
import { choicesOf, closeQuiz, handIn, hasAnswer, patchRun, startQuiz, type QuizRun } from "../quizRun";
import { dropPhotos, snapId, usePhotos } from "../snap";
import type { ScheduleItem } from "../study";
import { setViewing } from "../viewing";
import Md from "./Md";
import { AnswerBox, clock, useSeconds } from "./QuizRunner";
import SciCalc from "./SciCalc";

/** A mock exam: a paper made from the reader's own past papers, sat against the
 *  clock with everything else closed, marked by the agent afterwards. */

export interface MockWish {
  track: Track;
  exam?: ScheduleItem;
}
export const offerMock = (w: MockWish) => window.dispatchEvent(new CustomEvent<MockWish>("rhetoric-mock", { detail: w }));

const LENGTHS = [30, 60, 90, 120, 180];
const inMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const usual = (minutes: number) => Math.max(3, Math.min(10, Math.round(minutes / 15) + 1));

/** How long, and how many questions. */
export function MockDialog({ track, exam, tracks, vaultPath, onClose }: MockWish & { tracks: Track[]; vaultPath: string; onClose: () => void }) {
  const real = exam?.start && exam.end ? inMinutes(exam.end) - inMinutes(exam.start) : 0;
  const lengths = real >= 20 && real <= 300 && !LENGTHS.includes(real) ? [...LENGTHS, real].sort((a, b) => a - b) : LENGTHS;
  const [minutes, setMinutes] = useState(real >= 20 && real <= 300 ? real : 60);
  const [n, setN] = useState(usual(minutes));
  const [state, setState] = useState<{ r: Readiness; skip: string[] } | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([readiness(track, tracks), loadPlans()]).then(([r, p]) => alive && setState({ r, skip: exam ? (p[exam.id]?.skip ?? []) : [] }));
    return () => {
      alive = false;
    };
  }, [track, tracks, exam]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const make = async () => {
    if (!state) return;
    const root = vaultPath.replace(/[\\/]$/, "");
    const { r, skip } = state;
    const topics = r.topics.map((x) => x.topic).filter((x) => !skip.includes(x));
    const from =
      (r.files.length
        ? `Make it from my past papers: ${r.files.map((f) => `${root}/${f}`).join(", ")}. Use the kinds of questions that come up there, at the same level and with their parts, but change the numbers or the wording, so that I can't answer from memory. If a paper is a scan you can't read, leave it out and tell me. Topics should come up about as often as they do in those papers. `
        : `I have no past papers in this Track, so make it from my question banks, notes and course outline here, in the style of a real exam paper. `) +
      `Mix the topics, and never put two questions on the same topic next to each other. ` +
      (topics.length ? `Use these topic names where they fit: ${topics.join("; ")}. ` : "") +
      (skip.length ? `Leave these topics out: ${skip.join("; ")}. ` : "") +
      `The marks add up to 100, and the whole paper can be done in the time by a student who knows the work. `;
    startQuiz({ track, n, minutes, topic: "mock exam", from, mock: { exam: exam?.id } });
    onClose();
  };

  const files = state?.r.files.length ?? 0;
  return createPortal(
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog chapter-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
      >
        <div className="history-head">
          <h2>Mock exam</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>
        <p>
          {!state
            ? "Looking at your past papers…"
            : files
              ? `Your agent makes a paper from ${files === 1 ? "your past paper" : `your ${files} past papers`}, with the topics mixed and the numbers changed.`
              : "There are no past papers in this Track, so your agent uses your question banks, notes and outline. Put past papers in the past-questions folder for a more realistic one."}{" "}
          You sit it against the clock, with your notes and the agent closed.
        </p>
        <div className="field">
          <span className="fc-label">Time</span>
          <div className="segmented">
            {lengths.map((x) => (
              <button type="button" key={x} className={minutes === x ? "on" : ""} onClick={() => (setMinutes(x), setN(usual(x)))}>
                {x < 60 || x % 30 ? `${x} min` : `${x / 60} h`}
              </button>
            ))}
          </div>
        </div>
        <div className="chapter-pages">
          Questions
          <input type="number" aria-label="Questions" min={2} max={20} value={n} onChange={(e) => setN(Number(e.target.value))} />
        </div>
        <div className="row-end">
          <button key={state ? "ready" : "wait"} className="btn primary" autoFocus disabled={!state || !(n >= 2 && n <= 20)}>
            <Bot size={15} /> Write my paper
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** The paper is there; the clock hasn't started. */
export function MockReady({ run, track }: { run: QuizRun; track?: Track }) {
  const [aim, setAim] = useState(run.mock?.aim ?? "");
  const marks = run.asked.reduce((n, q) => n + (q.marks ?? 0), 0);
  return (
    <div className="flashcard quiz-wait mock-ready" style={{ ["--track" as string]: track?.colour }}>
      <Timer size={30} />
      <h3>Your paper is ready</h3>
      <p>
        {run.asked.length} questions, {run.minutes} minutes{marks ? `, ${marks} marks` : ""}. Once you start, your notes, your files and the agent stay closed until you hand in or time is up. Keep paper and a pen near you.
      </p>
      <div className="field">
        <label htmlFor="mock-aim">What are you aiming for?</label>
        <input id="mock-aim" value={aim} onChange={(e) => setAim(e.target.value)} placeholder="For example: 65%, and time left to check" />
      </div>
      <div className="quiz-row">
        <button className="btn ghost" onClick={closeQuiz} title="It stays in your saved quizzes">
          Not now
        </button>
        <button className="btn primary" onClick={() => patchRun({ stage: "answering", since: Date.now(), at: 0, mock: { ...run.mock, aim: aim.trim() || undefined } })}>
          <Play size={14} /> Start the clock
        </button>
      </div>
    </div>
  );
}

const ALLOWED = /^(a|c|v|x|z|y|enter|backspace|delete|arrow\w+|home|end|\+|-|=|0)$/i;

/** The exam itself, over the whole window. */
export default function MockExam({ run, track, vaultPath, onAsk, onDone }: { run: QuizRun; track?: Track; vaultPath: string; onAsk: (p: string, t?: Track) => void; onDone: () => void }) {
  const s = useSeconds(run.since);
  const limit = (run.minutes ?? 60) * 60;
  const left = limit - s;
  const over = left <= 0;
  const [ask, setAsk] = useState<"hand" | "stop" | null>(null);
  const [calc, setCalc] = useState(false);
  const [sending, setSending] = useState(false);
  const at = Math.min(run.at, run.asked.length - 1);
  const q = run.asked[at];
  const mc = choicesOf(q.question);
  usePhotos();
  const answered = (name: string) => hasAnswer(run, name);
  const empty = run.asked.filter((x) => !answered(x.name)).length;
  const isLast = at === run.asked.length - 1;
  const go = (i: number) => patchRun({ at: Math.max(0, Math.min(run.asked.length - 1, i)) });
  const paper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    paper.current?.scrollTo(0, 0);
  }, [at]);

  // Nothing else opens, and the agent isn't told what is on screen.
  useEffect(() => {
    setViewing({ rel: null, question: undefined, selection: undefined });
    const block = (e: KeyboardEvent) => {
      const combo = e.ctrlKey || e.metaKey || e.altKey;
      if ((combo && !ALLOWED.test(e.key)) || (e.altKey && /^Arrow/.test(e.key)) || /^F\d+$/.test(e.key)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, []);

  const submit = async () => {
    setSending(true);
    const prompt = await handIn(vaultPath);
    onDone();
    if (prompt) onAsk(prompt, track);
  };

  return createPortal(
    <div className="mock" style={{ ["--track" as string]: track?.colour }}>
      <header className="mock-bar">
        <b>{run.title}</b>
        <span className="spacer" />
        <button className={`btn small ${calc ? "primary" : "ghost"}`} onClick={() => setCalc((c) => !c)}>
          <Calculator size={14} /> <span>Calculator</span>
        </button>
        <span className={`mock-clock ${over ? "over" : left <= 300 ? "late" : ""}`} role="timer">
          <Timer size={16} /> {over ? "0:00" : left >= 3600 ? `${Math.floor(left / 3600)}:${String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}` : clock(left)}
        </span>
        <button className="btn small" onClick={() => setAsk("hand")} disabled={sending}>
          Hand in
        </button>
      </header>
      <div className="mock-body">
        <main ref={paper}>
          <div className="quiz">
            {over && (
              <div className="card static mock-over">
                <div>
                  <b>Time is up. Pens down.</b>
                  <p>{empty ? `${empty} of ${run.asked.length} questions are empty.` : "You answered every question."} If you wrote on the pad, press "Use as my answer" first. You can still snap what is on paper.</p>
                </div>
                <button className="btn primary" disabled={sending} onClick={() => void submit()}>
                  <Bot size={14} /> Hand in for marking
                </button>
              </div>
            )}
            <div className="quiz-dots" role="tablist">
              {run.asked.map((x, i) => (
                <button key={x.name} className={`${answered(x.name) ? "full" : ""} ${i === at ? "on" : ""}`} onClick={() => go(i)} title={`Question ${i + 1}${answered(x.name) ? ", answered" : ""}`} />
              ))}
            </div>
            <div className="flashcard quiz-card">
              <div className="fc-label">
                Question {at + 1} of {run.asked.length}
                {q.marks ? `, ${q.marks} marks` : ""}
              </div>
              <Md text={mc ? mc.stem : q.question} />
              <AnswerBox key={q.name} q={q} run={run} track={track} onAsk={onAsk} locked={over} />
            </div>
            <div className="quiz-row">
              <button className="btn" disabled={at === 0} onClick={() => go(at - 1)}>
                <ArrowLeft size={14} /> Back
              </button>
              <button className="btn ghost small" onClick={() => setAsk("stop")}>
                Stop the exam
              </button>
              <span className="spacer" />
              {!isLast && (
                <button className="btn primary" onClick={() => go(at + 1)}>
                  Next <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
        </main>
        {calc && (
          <aside className="mock-calc">
            <SciCalc />
          </aside>
        )}
      </div>
      {ask && (
        <div className="overlay" onMouseDown={() => setAsk(null)}>
          <div className="dialog chapter-dialog" onMouseDown={(e) => e.stopPropagation()}>
            <h2>{ask === "hand" ? "Hand in your paper?" : "Stop the exam?"}</h2>
            <p>
              {ask === "hand"
                ? `${empty ? `${empty === 1 ? "One question is" : `${empty} questions are`} empty. ` : "You answered every question. "}${over ? "" : `You have ${left >= 60 ? `${Math.floor(left / 60)} min` : `${left} s`} left to check your work.`}`
                : "It won't be marked, and what you wrote is thrown away. You can sit the same paper another day."}
            </p>
            <div className="row-end">
              <button className="btn" autoFocus onClick={() => setAsk(null)}>
                Keep going
              </button>
              {ask === "hand" ? (
                <button className="btn primary" disabled={sending} onClick={() => void submit()}>
                  <Bot size={14} /> Hand in for marking
                </button>
              ) : (
                <button className="btn danger" onClick={() => (dropPhotos(snapId("quiz", run.rel, "")), patchRun({ stage: "ready", answers: {}, hand: {}, at: 0, since: Date.now() }), onDone())}>
                  Stop the exam
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
