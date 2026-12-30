import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bot, Check, CircleHelp, Loader2, PenLine, Presentation, Sparkles, X } from "lucide-react";
import type { Track } from "../api";
import { SOLVE_ON_BOARD, openBoard } from "../board";
import { verdictOf, type Verdict } from "../mistakes";
import { choicesOf, closeQuiz, handIn, hasAnswer, markMyself, marksOf, mockScore, NO_ANSWER, patchRun, quizOnScreen, scoreOf, useQuizFile, useQuizRun, type QuizRun } from "../quizRun";
import { snapId, usePhotos } from "../snap";
import { stepsOf, typedPart } from "../steps";
import { setViewing } from "../viewing";
import Ink from "./Ink";
import Debrief from "./Debrief";
import Md from "./Md";
import { MockReady } from "./MockExam";
import { SnapButton, Snaps } from "./Snap";
import Steps from "./Steps";

interface Props {
  track?: Track;
  vaultPath: string;
  onAsk: (p: string, t?: Track) => void;
  onLeave: () => void;
  onMistakes: () => void;
  onOpen: (rel: string) => void;
}

/** A clock that ticks once a second while it is on screen. */
export function useSeconds(from: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, Math.floor((now - from) / 1000));
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** The quiz on screen: answer it here, the agent marks it, the marks appear here. */
export default function QuizRunner(props: Props) {
  const run = useQuizRun();
  useEffect(() => {
    quizOnScreen(true);
    return () => quizOnScreen(false);
  }, []);
  if (!run) return null;
  return (
    <div className="quiz" style={{ ["--track" as string]: props.track?.colour }}>
      {run.stage === "writing" ? <Writing run={run} {...props} /> : run.stage === "ready" ? <MockReady run={run} track={props.track} /> : run.stage === "answering" && run.mock ? null : run.stage === "answering" ? <Answering run={run} {...props} /> : <Marks run={run} {...props} />}
    </div>
  );
}

function Writing({ run, track, onAsk, onLeave }: Props & { run: QuizRun }) {
  const s = useSeconds(run.since);
  const n = run.asked.length;
  return (
    <div className="flashcard quiz-wait">
      <div className="quiz-dots big" aria-hidden>
        {Array.from({ length: run.want }, (_, i) => (
          <i key={i} className={i < n ? "full" : "wait"} style={{ animationDelay: `${i * 0.14}s` }} />
        ))}
      </div>
      <h3>The agent is writing your {run.mock ? "mock exam" : "quiz"}</h3>
      <p className="saved">
        {n ? `${n} of ${run.want} questions so far.` : `${run.want} questions ${run.mock ? "from your past papers" : `on ${run.title === "mixed" ? "this Track" : run.title}`}.`} {run.mock ? "The clock starts when you do." : "You answer them here, on screen."} {clock(s)}
      </p>
      {s > 60 && (
        <p className="saved">
          Taking a while? Look at the agent on the right. It may be asking you to allow saving the file.{" "}
          <button className="linkish" onClick={() => (patchRun({ since: Date.now() }), onAsk(run.prompt!, track))}>
            Ask again
          </button>
        </p>
      )}
      <div className="quiz-row">
        <button className="btn small" onClick={onLeave}>
          Do something else meanwhile
        </button>
        <button className="btn small ghost" onClick={closeQuiz}>
          Cancel {run.mock ? "it" : "the quiz"}
        </button>
      </div>
    </div>
  );
}

function Answering({ run, track, vaultPath, onAsk, onLeave }: Props & { run: QuizRun }) {
  const s = useSeconds(run.since);
  const [sure, setSure] = useState(false);
  const at = Math.min(run.at, run.asked.length - 1);
  const q = run.asked[at];
  const mc = choicesOf(q.question);
  usePhotos(); // a photo can arrive for any question
  const answered = (name: string) => hasAnswer(run, name);
  const left = run.asked.filter((x) => !answered(x.name)).length;
  const isLast = at === run.asked.length - 1;
  const go = (i: number) => {
    setSure(false);
    patchRun({ at: Math.max(0, Math.min(run.asked.length - 1, i)) });
  };
  const set = (text: string) => patchRun({ answers: { ...run.answers, [q.name]: text } });
  const submit = async () => {
    if (left && !sure) return setSure(true);
    const prompt = await handIn(vaultPath);
    if (prompt) onAsk(prompt, track);
  };

  useEffect(() => {
    setViewing({ question: `Quiz question ${q.name}: ${q.question}` });
  }, [q.name, q.question]);
  useEffect(() => () => setViewing({ question: undefined }), []);

  const keys = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (isLast) void submit();
      else go(at + 1);
      return;
    }
    if (el.closest("input, textarea, select, .agent, .cm-editor, .hand-pad") || e.ctrlKey || e.altKey || e.metaKey) return;
    const opt = mc?.options.find((o) => o.letter === e.key.toUpperCase());
    if (opt) set(`${opt.letter}) ${opt.text}`);
    else if (e.key === "Enter" && !el.closest("button") && answered(q.name) && !isLast) go(at + 1);
  };
  const onKey = useRef(keys);
  onKey.current = keys;
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  const limit = run.minutes ? run.minutes * 60 : 0;
  return (
    <>
      <div className="review-top">
        <b>{run.title}</b>
        <span className="spacer" />
        <span className={`saved ${limit && s > limit ? "late" : ""}`}>{limit ? (s > limit ? `${clock(s - limit)} over time` : `${clock(limit - s)} left`) : clock(s)}</span>
        <button className="btn small ghost" onClick={onLeave} title="Your answers are kept. Come back from Practice, Question bank.">
          Pause
        </button>
      </div>
      <div className="quiz-dots" role="tablist">
        {run.asked.map((x, i) => (
          <button key={x.name} className={`${answered(x.name) ? "full" : ""} ${i === at ? "on" : ""}`} onClick={() => go(i)} title={`Question ${i + 1}${answered(x.name) ? ", answered" : ""}`} />
        ))}
      </div>
      <div key={q.name} className="flashcard quiz-card">
        <div className="fc-label">
          Question {at + 1} of {run.asked.length}
          {q.level && <span className={`chip level ${q.level}`}>{q.level}</span>}
        </div>
        <Md text={mc ? mc.stem : q.question} />
        <AnswerBox key={q.name} q={q} run={run} track={track} onAsk={onAsk} />
      </div>
      <div className="quiz-row">
        <button className="btn" disabled={at === 0} onClick={() => go(at - 1)}>
          <ArrowLeft size={14} /> Back
        </button>
        <button className="btn ghost" onClick={() => onAsk(`I'm answering a quiz on screen and I'm stuck on this question: "${q.question.slice(0, 1500)}". Give me one short hint, not the answer, and don't change any file.`, track)}>
          <CircleHelp size={14} /> Hint
        </button>
        <span className="spacer" />
        {sure && left > 0 && (
          <span className="saved">
            {left} {left === 1 ? "question is" : "questions are"} empty. Press again to hand in anyway.
          </span>
        )}
        {(isLast || left === 0) && (
          <button className="btn primary" onClick={() => void submit()} title="The agent marks every question (Ctrl+Enter)">
            <Bot size={14} /> Mark my quiz
          </button>
        )}
        {!isLast && (
          <button className={`btn ${left === 0 ? "" : "primary"}`} onClick={() => go(at + 1)} title="Ctrl+Enter">
            Next <ArrowRight size={14} />
          </button>
        )}
      </div>
    </>
  );
}

/** Where one question is answered: choices, typing or handwriting. */
export function AnswerBox({ q, run, track, onAsk, locked }: { q: QuizRun["asked"][number]; run: QuizRun; track?: Track; onAsk: Props["onAsk"]; locked?: boolean }) {
  const [hand, setHand] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const mc = choicesOf(q.question);
  const paper = snapId("quiz", run.rel, q.name);
  const answer = run.answers[q.name] ?? "";
  const set = (text: string) => patchRun({ answers: { ...run.answers, [q.name]: text } });
  useEffect(() => {
    if (!choicesOf(q.question)) box.current?.focus();
  }, [q.question]);
  return (
    <>
      {mc ? (
        <div className="quiz-choices">
          {mc.options.map((o) => {
            const v = `${o.letter}) ${o.text}`;
            return (
              <button key={o.letter} disabled={locked} className={answer === v ? "on" : ""} onClick={() => set(answer === v ? "" : v)}>
                <b>{o.letter}</b>
                <Md text={o.text} />
                {answer === v && <Check size={16} />}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="fc-sep" />
          <textarea ref={box} className="attempt" rows={4} readOnly={locked} value={answer} onChange={(e) => set(e.target.value)} placeholder="Type your answer, or work it out on paper and snap it. Maths like $x^2$ works." />
          {/\$[^$]+\$/.test(answer) && (
            <div className="quiz-preview">
              <Md text={answer} />
            </div>
          )}
        </>
      )}
      <Snaps id={paper} hint />
      {!mc && (
        <div className="hand-row">
          <SnapButton id={paper} label={`Question ${run.asked.findIndex((x) => x.name === q.name) + 1} of ${run.asked.length}`} question={q.question} />
          <button className={`btn small ${hand ? "primary" : ""}`} disabled={locked && !hand} onClick={() => setHand((h) => !h)}>
            <PenLine size={13} /> {hand ? "Hide the writing pad" : "Write it by hand"}
          </button>
          {run.hand[q.name] && (
            <span className="chip">
              Handwriting added{" "}
              <button
                className="linkish"
                title="Leave the handwriting out"
                onClick={() => {
                  const { [q.name]: _, ...rest } = run.hand;
                  patchRun({ hand: rest });
                }}
              >
                <X size={11} />
              </button>
            </span>
          )}
        </div>
      )}
      {hand && (
        <div className="hand-pad">
          <Ink
            track={track}
            refreshKey={0}
            onAsk={onAsk}
            page={`${track?.rel ? `${track.rel}/` : ""}ink/quiz-${run.rel.split("/").pop()!.replace(/\.md$/i, "")}-${q.name.toLowerCase()}.ink.svg`}
            onPng={(png) => (patchRun({ hand: { ...run.hand, [q.name]: track?.rel ? `${track.rel}/${png}` : png } }), setHand(false))}
            sendLabel="Use as my answer"
          />
        </div>
      )}
    </>
  );
}

const WORD: Record<Verdict, string> = { right: "Right", partly: "Partly right", wrong: "Wrong" };

/** "wrong, the determinant is 0" without the first word: the colour already says it. */
const reason = (mark: string) => mark.replace(/^\W*(right|correct|partly|partially|wrong|incorrect)\W*\d+(\.\d+)?\s*\/\s*\d+/i, "$1").replace(/^[\s*_`]*(right|correct|partly( right| correct)?|partially( right| correct)?|wrong|incorrect)\b[\s*_`]*[,.:;–-]*\s*/i, "").replace(/^./, (c) => c.toUpperCase());

function Marks({ run, track, vaultPath, onAsk, onLeave, onMistakes, onOpen }: Props & { run: QuizRun }) {
  const file = useQuizFile();
  const s = useSeconds(run.since);
  const marking = run.stage === "marking";
  const rows = run.asked.map((q) => {
    const m = file?.questions.find((x) => x.name === q.name);
    return { ...q, mark: m?.mark ?? "", verdict: m ? verdictOf(m.mark) : null, steps: m ? stepsOf(m.mine) : null };
  });
  const photos = usePhotos();
  const onPaper = rows.some((r) => photos[snapId("quiz", run.rel, r.name)]);
  const marked = rows.filter((r) => r.verdict).length;
  const count = (v: Verdict) => rows.filter((r) => r.verdict === v).length;
  const sum = run.mock ? mockScore(rows) : null;
  const share = sum ? sum.got / Math.max(1, sum.of) : rows.length ? rows.reduce((n, r) => n + (r.verdict === "right" ? 1 : r.verdict === "partly" ? 0.5 : 0), 0) / rows.length : 0;
  const missed = count("wrong") + count("partly");

  return (
    <>
      <div className={`flashcard quiz-score ${marking ? "marking" : ""}`}>
        <div className="quiz-ring" style={{ ["--p" as string]: marking ? marked / Math.max(1, rows.length) : share }}>
          <svg viewBox="0 0 80 80">
            <circle cx="40" cy="40" r="34" />
            <circle className="p" cx="40" cy="40" r="34" pathLength={1} />
          </svg>
          <b>{marking ? <Loader2 size={20} className="spin" /> : sum ? `${Math.round(share * 100)}%` : scoreOf(rows.map((r) => r.verdict))}</b>
        </div>
        <div>
          <h3>{marking ? `The agent is marking your ${sum ? "mock exam" : "quiz"}` : share === 1 ? "All of them right" : share >= 0.7 ? "Good work" : "Now you know what to work on"}</h3>
          <p className="saved">
            {marking
              ? `${marked} of ${rows.length} marked. ${clock(s)}`
              : (sum ? `${sum.got} of ${sum.of} marks${run.mock?.took ? ` in ${Math.max(1, Math.round(run.mock.took / 60))} of ${run.minutes} minutes` : ""}. ` : "") + [count("right") && `${count("right")} right`, count("partly") && `${count("partly")} partly right`, count("wrong") && `${count("wrong")} wrong`].filter(Boolean).join(", ") + (missed ? `. The ${missed === 1 ? "one" : missed} you missed ${missed === 1 ? "goes" : "go"} back into your question bank, to try again.` : ".")}
          </p>
          {marking && s > 45 && (
            <p className="saved">
              Waiting too long? Check the agent on the right: it may be asking to edit the file.{" "}
              <button className="linkish" onClick={() => (patchRun({ since: Date.now() }), onAsk(run.prompt!, track))}>
                Ask again
              </button>
              , or mark the questions yourself below.
            </p>
          )}
        </div>
      </div>
      {!marking && <Debrief run={run} track={track} sum={sum} rows={rows} onOpen={onOpen} />}
      {rows.map((r, i) => {
        const mc = choicesOf(r.question);
        const mine = run.answers[r.name]?.trim();
        return (
          <div key={r.name} className={`quiz-result ${r.verdict ?? "wait"}`} style={{ animationDelay: `${i * 0.05}s` }}>
            <div className="qr-head">
              <span className="qr-n">{i + 1}</span>
              <Md text={mc ? mc.stem : r.question} />
              {r.verdict && <span className={`qr-verdict ${r.verdict}`}>{sum ? `${marksOf(r, r.mark).got} of ${marksOf(r, r.mark).of}` : WORD[r.verdict]}</span>}
            </div>
            {(r.level || r.source || (r.verdict && r.topic)) && (
              <div className="qr-from">
                {r.verdict && r.topic && <span className="chip">{r.topic}</span>}
                {r.level && <span className={`chip level ${r.level}`}>{r.level}</span>}
                {r.verdict && r.source && <Md text={r.source} />}
              </div>
            )}
            <div className="qr-mine">
              <span className="fc-label">You</span>
              <div className="qr-work">
                {mine && typedPart(mine) && <Md text={typedPart(mine)} />}
                <Snaps id={snapId("quiz", run.rel, r.name)} locked />
                {r.steps ? <Steps steps={r.steps} /> : !mine && !photos[snapId("quiz", run.rel, r.name)] && <span className="saved">{run.hand[r.name] ? "Written by hand" : NO_ANSWER}</span>}
              </div>
            </div>
            {r.verdict ? (
              reason(r.mark) && (
                <div className="qr-mark">
                  <span className="fc-label">Agent</span>
                  <Md text={reason(r.mark)} />
                </div>
              )
            ) : s > 45 || !marking ? (
              <div className="quiz-row tight">
                <span className="saved">Not marked yet. Mark it yourself:</span>
                {(["right", "partly", "wrong"] as Verdict[]).map((v) => (
                  <button key={v} className="btn small" onClick={() => void markMyself(r.name, v)}>
                    {WORD[v]}
                  </button>
                ))}
              </div>
            ) : (
              <div className="shimmer" />
            )}
            {r.verdict && r.verdict !== "right" && (
              <button
                className="btn small"
                onClick={() => {
                  openBoard();
                  onAsk(`I got this quiz question ${r.verdict === "partly" ? "only partly right" : "wrong"}: "${r.question.slice(0, 1500)}". I answered: "${(mine || NO_ANSWER).slice(0, 600)}". Show me how to do it step by step, and where my thinking went wrong.${SOLVE_ON_BOARD}`, track);
                }}
              >
                <Presentation size={13} /> Explain on the board
              </button>
            )}
          </div>
        );
      })}
      {!marking && onPaper && <p className="saved">Your photos are thrown away when you leave this quiz. What you wrote stays in the file, as text.</p>}
      <div className="quiz-row">
        {!marking && missed > 0 && (
          <button className="btn primary" onClick={() => (closeQuiz(), onMistakes())}>
            <Sparkles size={14} /> Go to my mistakes
          </button>
        )}
        <button className={`btn ${!marking && !missed ? "primary" : ""}`} onClick={() => (marking ? onLeave() : closeQuiz())}>
          {marking ? "Do something else meanwhile" : "Finish"}
        </button>
        {marking && !run.mock && (
          <button className="btn ghost" onClick={() => patchRun({ stage: "answering", since: Date.now() })}>
            Change my answers
          </button>
        )}
        <span className="spacer" />
        <button className="btn ghost" onClick={() => onOpen(run.rel)} title={`${vaultPath}/${run.rel}`}>
          Open the file
        </button>
      </div>
    </>
  );
}
