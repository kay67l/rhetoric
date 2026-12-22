import { ON_BOARD, openBoard } from "../board";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, ChevronLeft, ChevronRight, Eye, FileText, Flag, PenLine, Save, Presentation } from "lucide-react";
import { api, type Track } from "../api";
import { buddySay } from "../buddy";
import Ink from "./Ink";
import { countStatuses, loadBanks, realQuestions, STATUS_COLOUR, STATUSES, updateQuestion, type Bank, type BankQuestion, type Status } from "../banks";
import { today } from "../study";
import Md from "./Md";
import { setViewing } from "../viewing";

interface Props {
  track: Track;
  refreshKey: number;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string) => void;
  /** Start a session on these questions straight away (from Mistakes, Review or the Path). */
  launch?: { match: (q: BankQuestion) => boolean; n: number; all?: boolean } | null;
  /** Only show banks whose file or title matches. */
  bankFilter?: string | null;
  onClearFilter?: () => void;
}

export function StatusBar({ qs }: { qs: BankQuestion[] }) {
  const c = countStatuses(qs);
  const n = qs.length || 1;
  return (
    <div className="progress status-bar" title={STATUSES.map((s) => `${c[s]} ${s}`).join(" · ")}>
      {(["mastered", "solved", "attempted", "review"] as Status[]).map((s) => (
        <i key={s} style={{ width: `${(100 * c[s]) / n}%`, background: STATUS_COLOUR[s] }} />
      ))}
    </div>
  );
}

const local = (t: Track, rel: string) => (t.rel ? rel.slice(t.rel.length + 1) : rel);

/** Practise the "### Q" question banks in a Track's questions/ folder. */
export default function QuestionBanks({ track, refreshKey, onOpen, onAsk, launch, bankFilter, onClearFilter }: Props) {
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [session, setSession] = useState<{ keys: string[]; i: number } | null>(null);
  const [attempt, setAttempt] = useState("");
  const [showSolution, setShowSolution] = useState(false);
  const [saved, setSaved] = useState("");
  const [hand, setHand] = useState(false);

  const reload = useCallback(() => loadBanks(track).then(setBanks), [track]);
  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  const key = (q: BankQuestion) => `${q.bank}#${q.heading}`;
  const all = useMemo(() => (banks ?? []).flatMap(realQuestions), [banks]);
  const current = session ? all.find((q) => key(q) === session.keys[session.i]) : undefined;

  useEffect(() => {
    setAttempt(current?.parts.Attempt ?? "");
    setShowSolution(false);
    setSaved("");
    setHand(false);
  }, [current?.bank, current?.heading]); // eslint-disable-line react-hooks/exhaustive-deps

  // The agent can see which question is on screen.
  useEffect(() => {
    setViewing({ question: current ? `${current.heading} in ${current.bank}\n\n${current.parts.Question ?? ""}` : undefined });
    return () => setViewing({ question: undefined });
  }, [current?.bank, current?.heading]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (qs: BankQuestion[], every = false) => {
    const due = qs.filter((q) => q.status !== "mastered" && q.status !== "solved");
    const pick = every || !due.length ? qs : due;
    if (pick.length) setSession({ keys: pick.map(key), i: 0 });
  };

  useEffect(() => {
    if (!launch || !banks) return;
    start(all.filter(launch.match), launch.all ?? true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch?.n, banks === null]);

  const write = async (q: BankQuestion, change: Parameters<typeof updateQuestion>[2]) => {
    const text = await api.readText(q.bank);
    await api.writeText(q.bank, updateQuestion(text, q, change));
    await reload();
  };

  const saveAttempt = async () => {
    if (!current) return;
    const fields: Record<string, string> = { "last-attempt": today() };
    if (current.status === "unsolved") fields.status = "attempted";
    await write(current, { attempt, fields });
    setSaved("Attempt saved to the question bank.");
  };

  const check = async () => {
    if (!current) return;
    if (attempt.trim() && attempt.trim() !== (current.parts.Attempt ?? "").trim()) await saveAttempt();
    onAsk(
      `Practice session: check my attempt at ${current.heading} in ${local(track, current.bank)}. Follow SCHEMA.md: verify it (by hand-logic, and with a tool if useful), ` +
        `tell me what I got right and wrong, then update its status, error-type and last-attempt fields, and add any mistake to the vault's questions/error-log.md. Do not show me the full solution unless my attempt is correct or I ask.`,
    );
  };

  /** Handwritten working: link the page image under Attempt, then have the agent read and mark it. */
  const checkHandwriting = async (png: string) => {
    if (!current) return;
    const name = png.split("/").pop()!;
    const embed = `![[${name}]]`;
    const text = attempt.includes(embed) ? attempt : `${attempt.trim() ? `${attempt.trim()}\n\n` : ""}${embed}`;
    setAttempt(text);
    const fields: Record<string, string> = { "last-attempt": today() };
    if (current.status === "unsolved") fields.status = "attempted";
    await write(current, { attempt: text, fields });
    buddySay("Sent your handwriting to the agent.", "think");
    onAsk(
      `Practice session: my working for ${current.heading} in ${local(track, current.bank)} is handwritten in the image ${png} (it is also linked under Attempt). Read the image carefully and write out what I wrote in clean form first, then check it step by step following SCHEMA.md. ` +
        `Tell me what I got right and wrong, then update the question's status, error-type and last-attempt fields, and add any mistake to the vault's questions/error-log.md. Do not show me the full solution unless my attempt is correct or I ask.`,
    );
  };

  if (banks === null) return null;

  if (session && current) {
    const parts = Object.entries(current.parts).filter(([k, v]) => !["Question", "Attempt", "Solution"].includes(k) && v);
    return (
      <div className="qb-session">
        <div className="review-top">
          <button className="btn small ghost" onClick={() => setSession(null)}>
            <ChevronLeft size={14} /> Banks
          </button>
          <span className="saved">{banks.find((b) => b.rel === current.bank)?.title}</span>
          <span className="spacer" />
          <span className="saved">
            {session.i + 1} of {session.keys.length}
          </span>
          <button className="icon-btn" disabled={session.i === 0} onClick={() => setSession({ ...session, i: session.i - 1 })}>
            <ChevronLeft size={16} />
          </button>
          <button className="icon-btn" disabled={session.i >= session.keys.length - 1} onClick={() => setSession({ ...session, i: session.i + 1 })}>
            <ChevronRight size={16} />
          </button>
        </div>
        <div className="flashcard" style={{ ["--track" as string]: track.colour }}>
          <div className="qb-meta">
            <b>{current.heading}</b>
            {current.checkpoint && (
              <span className="chip">
                <Flag size={11} /> checkpoint
              </span>
            )}
            {current.fields.difficulty && <span className="chip">{current.fields.difficulty}</span>}
            {current.fields.source && <span className="chip">{current.fields.source}</span>}
            <span className="spacer" />
            <select
              className="status-select"
              value={current.status}
              style={{ borderColor: STATUS_COLOUR[current.status] }}
              onChange={(e) => { if (e.target.value === "mastered") buddySay("Mastered! That one is yours now.", "wow"); void write(current, { fields: { status: e.target.value } }); }}
              title="Status (saved to the file)"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="fc-label">Question</div>
          <Md text={current.parts.Question} />
          <div className="fc-sep" />
          <div className="fc-label">Your attempt</div>
          <textarea className="attempt" value={attempt} onChange={(e) => setAttempt(e.target.value)} placeholder="Work it out here first. Maths like $V = IR$ works." rows={6} />
          <div className="hand-row">
            <button className={`btn small ${hand ? "primary" : ""}`} onClick={() => setHand((h) => !h)}>
              <PenLine size={13} /> {hand ? "Hide the writing pad" : "Write it by hand"}
            </button>
            <span className="saved">Pen, graphics tablet, mouse or your phone. The agent reads your handwriting.</span>
          </div>
          {hand && (
            <div className="hand-pad">
              <Ink
                track={track}
                refreshKey={0}
                onAsk={onAsk}
                page={`${track.rel ? `${track.rel}/` : ""}ink/${current.bank.split("/").pop()!.replace(/\.md$/i, "")}-${current.heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.ink.svg`}
                onPng={checkHandwriting}
                sendLabel="Check my working"
              />
            </div>
          )}
          {attempt.trim() && (
            <details className="attempt-preview">
              <summary>Preview</summary>
              <Md text={attempt} />
            </details>
          )}
          {current.fields["error-type"] && current.fields["error-type"] !== "none" && <p className="saved">Last error type: {current.fields["error-type"]}</p>}
          {parts.map(([k, v]) => (
            <p key={k} className="saved">
              <b>{k}:</b> {v}
            </p>
          ))}
          {showSolution && current.parts.Solution && (
            <>
              <div className="fc-sep" />
              <div className="fc-label">Solution</div>
              <Md text={current.parts.Solution} />
            </>
          )}
        </div>
        <div className="grade-row qb-actions">
          <button className="btn" onClick={() => void saveAttempt()} disabled={!attempt.trim()}>
            <Save size={14} /> Save attempt
          </button>
          <button className="btn primary" onClick={() => void check()} disabled={!attempt.trim()}>
            <Bot size={14} /> Check with the agent
          </button>
          <button className="btn" disabled={!current.parts.Solution || !attempt.trim()} onClick={() => setShowSolution(true)} title={attempt.trim() ? "" : "Write an attempt first"}>
            <Eye size={14} /> {current.parts.Solution ? "Show solution" : "No solution yet"}
          </button>
          <button className="btn" onClick={() => onAsk(`Give me one hint, not the answer, for ${current.heading} in ${local(track, current.bank)}.`)}>
            Hint
          </button>
          <button
            className="btn"
            title="The agent explains it on the whiteboard, step by step, while this question stays on screen"
            onClick={() => {
              openBoard();
              onAsk(
                attempt.trim()
                  ? `Explain how to solve ${current.heading} in ${local(track, current.bank)}, step by step, and point out where my attempt goes wrong if it does. Don't write anything into the question bank.${ON_BOARD}`
                  : `I haven't attempted ${current.heading} in ${local(track, current.bank)} yet. Don't solve it: teach me the method on a similar example with different numbers. Don't write anything into the question bank.${ON_BOARD}`,
              );
            }}
          >
            <Presentation size={14} /> Explain on the board
          </button>
        </div>
        <div className="review-foot">
          <span className="saved">{saved}</span>
          <button className="btn small ghost" onClick={() => onOpen(current.bank)}>
            <FileText size={14} /> Open the bank
          </button>
        </div>
      </div>
    );
  }

  if (!banks.length)
    return (
      <div className="empty" style={{ padding: 20 }}>
        No question banks yet. They live in this Track's <code>questions/</code> folder as <code>### Q1</code> blocks.
      </div>
    );
  const c = countStatuses(all);
  const fl = bankFilter?.toLowerCase();
  const shownBanks = fl ? banks.filter((b) => b.rel.toLowerCase().includes(fl) || b.title.toLowerCase().includes(fl)) : banks;

  return (
    <div>
      <div className="skills-head">
        <h3 style={{ margin: 0 }}>Question banks</h3>
        <span className="saved">
          {all.length} questions · {c.unsolved} unsolved · {c.attempted} attempted · {c.review} to review · {c.mastered} mastered
        </span>
        <div className="spacer" />
        <button className="btn small primary" disabled={!all.length} onClick={() => start(all)}>
          Practise
        </button>
      </div>
      {fl && (
        <p className="saved">
          Showing banks for "{bankFilter}".{" "}
          <button className="linkish" onClick={onClearFilter}>
            Show all
          </button>
        </p>
      )}
      <div className="list" style={{ marginTop: 10 }}>
        {shownBanks.map((b) => {
          const qs = realQuestions(b);
          const m = qs.filter((q) => q.status === "mastered").length;
          return (
            <div key={b.rel} className="list-row" style={{ cursor: "default" }}>
              {b.block !== null && <span className="block-num">{b.block}</span>}
              <button className="link-btn" onClick={() => onOpen(b.rel)}>
                {b.title.replace(/^[^:]+:\s*/, "")}
              </button>
              <div className="spacer" />
              <StatusBar qs={qs} />
              <span className="meta" style={{ marginLeft: 0, minWidth: 96, textAlign: "right" }}>
                {qs.length ? `${m} of ${qs.length} mastered` : "no questions yet"}
              </span>
              <button className="btn small" disabled={!qs.length} onClick={() => start(qs)}>
                Practise
              </button>
            </div>
          );
        })}
      </div>
      <p className="saved" style={{ lineHeight: 1.6 }}>
        Answers and status changes are written back into the bank files, so Obsidian and your agent see them too.
      </p>
    </div>
  );
}
