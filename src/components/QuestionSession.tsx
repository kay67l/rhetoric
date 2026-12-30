import { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronLeft, ChevronRight, Eye, FileText, Flag, PenLine, Presentation, Save } from "lucide-react";
import { api, type Track } from "../api";
import { guard, levelOf, newest, sameText, STATUS_COLOUR, STATUSES, updateQuestion, withEarlier, type BankQuestion } from "../banks";
import { ON_BOARD, SOLVE_ON_BOARD, openBoard } from "../board";
import { buddySay } from "../buddy";
import { verdictOf } from "../mistakes";
import { choicesOf } from "../quizRun";
import { photosOf, snapId, usePhotos } from "../snap";
import { ON_PAPER, stepRules, stepsOf } from "../steps";
import { today } from "../study";
import { setViewing } from "../viewing";
import Ink from "./Ink";
import Md from "./Md";
import { SnapButton, Snaps } from "./Snap";
import Steps from "./Steps";

const local = (t: Track, rel: string) => (t.rel ? rel.slice(t.rel.length + 1) : rel);
export const STATUS_WORD: Record<BankQuestion["status"], string> = { unsolved: "Not tried", attempted: "Started", review: "Missed", solved: "Solved", mastered: "Mastered" };

interface Props {
  /** The question on screen, as it is in the file now. */
  q: BankQuestion;
  at: number;
  of: number;
  /** Its topic. */
  title: string;
  track: Track;
  /** Say which course it is from. */
  course?: boolean;
  onGo: (i: number) => void;
  onClose: () => void;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string, track?: Track) => void;
  onSaved: () => Promise<unknown>;
}

/** One question from the bank: answer it here, and the agent checks it. */
export default function QuestionSession({ q, at, of, title, track, course, onGo, onClose, onOpen, onAsk: askIn, onSaved }: Props) {
  const key = `${q.bank}#${q.heading}`;
  const inFile = q.parts.Attempt ?? "";
  const judged = q.status === "review" || q.status === "solved" || q.status === "mastered";
  // A question that was marked before starts empty; what was written then is kept under the new answer.
  const [start, setStart] = useState({ key, again: judged, q });
  const [attempt, setAttempt] = useState(judged ? "" : inFile);
  const [showSolution, setShowSolution] = useState(false);
  const [saved, setSaved] = useState("");
  const [hand, setHand] = useState(false);
  if (start.key !== key) {
    setStart({ key, again: judged, q });
    setAttempt(judged ? "" : inFile);
    setShowSolution(false);
    setSaved("");
    setHand(false);
  }
  const earlier = start.again && start.q.parts.Attempt?.trim() ? start.q : null;
  const onAsk = (p: string) => askIn(p, track);

  // The agent wrote in the file (the steps of a photo, say): show that, unless something else was typed meanwhile.
  const before = useRef({ key: "", text: "" });
  useEffect(() => {
    const was = before.current;
    before.current = { key, text: inFile };
    if (was.key === key && was.text !== inFile) setAttempt((a) => (!a.trim() || sameText(a) === sameText(newest(was.text)) ? newest(inFile) : a));
  }, [key, inFile]);
  const paper = snapId("bank", q.bank, q.heading);
  const photos = usePhotos()[paper]?.rels ?? [];
  const tried = !earlier || inFile !== earlier.parts.Attempt; // in this sitting
  const steps = tried ? stepsOf(newest(inFile)) : null;
  const mark = tried && (!earlier || q.parts.Mark !== earlier.parts.Mark) ? q.parts.Mark : "";
  const mc = choicesOf(q.parts.Question);
  const where = `${q.heading} in ${local(track, q.bank)}`;

  // The agent can see which question is on screen.
  useEffect(() => {
    setViewing({ question: `${q.heading} in ${q.bank}\n\n${q.parts.Question ?? ""}` });
    return () => setViewing({ question: undefined });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const write = async (change: Parameters<typeof updateQuestion>[2]) => {
    await api.writeText(q.bank, updateQuestion(await api.readText(q.bank), q, change));
    await onSaved();
  };
  const whole = (text: string) => (earlier ? withEarlier(text, earlier) : text.trim());
  /** The new answer goes into the file; an old mark moves along with the old answer. */
  const save = async (text: string) => {
    const fields: Record<string, string> = { "last-attempt": today() };
    if (q.status === "unsolved") fields.status = "attempted";
    await write({ attempt: whole(text), fields, ...(earlier && q.parts.Mark && q.parts.Mark === earlier.parts.Mark ? { mark: "" } : {}) });
  };
  const saveAttempt = async () => {
    await save(attempt);
    setSaved("Saved in your question bank.");
  };

  const MARKING =
    `Then update the question in the bank file: "status::" is solved if my answer is right (mastered if it was solved on an earlier day), or review if it isn't, and fill in error-type and last-attempt. ` +
    `Under my attempt, write a line "**Mark:** " with the word right, partly or wrong and one line saying why. If there is a SCHEMA.md, follow it. Add a mistake to the vault's questions/error-log.md too. Do not show me the full solution unless my attempt is correct or I ask.`;

  /** Working on paper: the agent copies it into the file step by step, so the photo can go. */
  const checkPhotos = async () => {
    const files = await Promise.all(photosOf(paper).map((p) => api.absPath(p)));
    const typed = sameText(attempt) === sameText(newest(inFile)) ? "" : attempt.trim();
    await save(`${typed}\n\n${ON_PAPER}`);
    buddySay("Sent your paper to the agent.", "think");
    onAsk(
      `Practice session: I worked ${where} out on paper. The photos of my work: ${files.join(" and ")}. Open them first. In the bank file, for this question, ${stepRules(`"**Attempt:**", below "${ON_PAPER}",`)}` +
        `Then tell me here what I got right and wrong. ${MARKING}`,
    );
  };
  const check = async () => {
    if (photos.length) return checkPhotos();
    if (attempt.trim() && sameText(guard(whole(attempt))) !== sameText(inFile)) await saveAttempt();
    onAsk(`Practice session: check my attempt at ${where}. Work it out yourself first (with a tool if that helps), then tell me what I got right and wrong. ${MARKING}`);
  };
  /** Handwritten working: link the page image under Attempt, then have the agent read and mark it. */
  const checkHandwriting = async (png: string) => {
    const embed = `![[${png.split("/").pop()!}]]`;
    const text = attempt.includes(embed) ? attempt : `${attempt.trim() ? `${attempt.trim()}\n\n` : ""}${embed}`;
    setAttempt(text);
    await save(text);
    buddySay("Sent your handwriting to the agent.", "think");
    onAsk(
      `Practice session: my working for ${where} is handwritten in the image ${png} (it is also linked under Attempt). Open it first. In the bank file, for this question, ${stepRules('"**Attempt:**", below the picture,')}` +
        `Tell me what I got right and wrong. ${MARKING}`,
    );
  };

  const others = Object.entries(q.parts).filter(([k, v]) => !["Question", "Attempt", "Solution", "Mark"].includes(k) && v);
  const verdict = mark ? verdictOf(mark) : null;
  return (
    <div className="qb-session">
      <div className="review-top">
        <button className="btn small ghost" onClick={onClose}>
          <ChevronLeft size={14} /> Question bank
        </button>
        <span className="saved">{title}</span>
        <span className="spacer" />
        <span className="saved">
          {at + 1} of {of}
        </span>
        <button className="icon-btn" disabled={at === 0} title="Previous question" onClick={() => onGo(at - 1)}>
          <ChevronLeft size={16} />
        </button>
        <button className="icon-btn" disabled={at >= of - 1} title="Next question" onClick={() => onGo(at + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="flashcard" style={{ ["--track" as string]: track.colour }}>
        <div className="qb-meta">
          <b>{q.heading}</b>
          {course && <span className="chip">{track.name}</span>}
          {q.checkpoint && (
            <span className="chip">
              <Flag size={11} /> checkpoint
            </span>
          )}
          {q.fields.difficulty && <span className={`chip level ${levelOf(q) ?? ""}`}>{q.fields.difficulty}</span>}
          {q.fields.source && (
            <span className="chip qb-source">
              <Md text={q.fields.source} />
            </span>
          )}
          <span className="spacer" />
          <select
            className="status-select"
            value={q.status}
            style={{ borderColor: STATUS_COLOUR[q.status] }}
            onChange={(e) => {
              if (e.target.value === "mastered") buddySay("Mastered! That one is yours now.", "wow");
              void write({ fields: { status: e.target.value } });
            }}
            title="How it stands (saved in the file)"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_WORD[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="fc-label">Question</div>
        <Md text={mc ? mc.stem : q.parts.Question} />
        {mc && (
          <div className="quiz-choices">
            {mc.options.map((o) => {
              const v = `${o.letter}) ${o.text}`;
              const on = attempt.trim().startsWith(`${o.letter})`);
              return (
                <button key={o.letter} className={on ? "on" : ""} onClick={() => setAttempt(on ? "" : v)}>
                  <b>{o.letter}</b>
                  <Md text={o.text} />
                  {on && <Check size={16} />}
                </button>
              );
            })}
          </div>
        )}
        {!mc && (
          <>
            <div className="fc-sep" />
            <div className="fc-label">Your answer</div>
            <textarea className="attempt" value={attempt} onChange={(e) => setAttempt(e.target.value)} placeholder="Work it out here first. Maths like $V = IR$ works." rows={6} />
            {steps && <Steps steps={steps} />}
            <Snaps id={paper} hint />
            <div className="hand-row">
              <SnapButton id={paper} label={q.heading} question={q.parts.Question} />
              <button className={`btn small ${hand ? "primary" : ""}`} onClick={() => setHand((h) => !h)}>
                <PenLine size={13} /> {hand ? "Hide the writing pad" : "Write it by hand"}
              </button>
              <span className="saved">The agent reads your handwriting.</span>
            </div>
          </>
        )}
        {hand && (
          <div className="hand-pad">
            <Ink
              track={track}
              refreshKey={0}
              onAsk={onAsk}
              page={`${track.rel ? `${track.rel}/` : ""}ink/${q.bank.split("/").pop()!.replace(/\.md$/i, "")}-${q.heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.ink.svg`}
              onPng={checkHandwriting}
              sendLabel="Check my working"
            />
          </div>
        )}
        {!mc && attempt.trim() && (
          <details className="attempt-preview">
            <summary>Preview</summary>
            <Md text={attempt} />
          </details>
        )}
        {mark && (
          <div className={`qb-mark ${verdict ?? ""}`}>
            <span className="fc-label">Agent</span>
            <Md text={mark} />
          </div>
        )}
        {earlier && (
          <details className="attempt-preview">
            <summary>Your earlier answer{earlier.fields["last-attempt"] ? `, ${earlier.fields["last-attempt"]}` : ""}. Try it without looking first</summary>
            <Md text={earlier.parts.Attempt} />
            {earlier.parts.Mark && <Md text={`**Marked:** ${earlier.parts.Mark}`} />}
          </details>
        )}
        {q.fields["error-type"] && q.fields["error-type"] !== "none" && <p className="saved">Last error type: {q.fields["error-type"]}</p>}
        {others.map(([k, v]) => (
          <p key={k} className="saved">
            <b>{k}:</b> {v}
          </p>
        ))}
        {showSolution && q.parts.Solution && (
          <>
            <div className="fc-sep" />
            <div className="fc-label">Solution</div>
            <Md text={q.parts.Solution} />
          </>
        )}
      </div>
      <div className="grade-row qb-actions">
        <button className="btn" onClick={() => void saveAttempt()} disabled={!attempt.trim()}>
          <Save size={14} /> Save my answer
        </button>
        <button className="btn primary" onClick={() => void check()} disabled={!attempt.trim() && !photos.length}>
          <Bot size={14} /> Check with the agent
        </button>
        {q.parts.Solution && (
          <button className="btn" disabled={!attempt.trim()} onClick={() => setShowSolution(true)} title={attempt.trim() ? "" : "Write an answer first"}>
            <Eye size={14} /> Show solution
          </button>
        )}
        <button className="btn" onClick={() => onAsk(`Give me one hint, not the answer, for ${where}.`)}>
          Hint
        </button>
        <button
          className="btn"
          title="The agent explains it on the whiteboard, step by step, while this question stays on screen"
          onClick={() => {
            openBoard();
            onAsk(
              attempt.trim()
                ? `Explain how to solve ${where}, step by step, and point out where my attempt goes wrong if it does. Don't write anything into the question bank.${SOLVE_ON_BOARD}`
                : `I haven't attempted ${where} yet. Don't solve it: teach me the method on a similar example with different numbers. Don't write anything into the question bank.${ON_BOARD}`,
            );
          }}
        >
          <Presentation size={14} /> Explain on the board
        </button>
      </div>
      <div className="review-foot">
        <span className="saved">{saved}</span>
        <button className="btn small ghost" onClick={() => onOpen(q.bank)}>
          <FileText size={14} /> Open the file
        </button>
      </div>
    </div>
  );
}
