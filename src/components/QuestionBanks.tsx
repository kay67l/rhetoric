import { ON_BOARD, SOLVE_ON_BOARD, openBoard } from "../board";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, ChevronLeft, ChevronRight, Eye, FileText, Flag, PenLine, Save, Presentation, Shuffle, Tag, X } from "lucide-react";
import { api, type Track } from "../api";
import { buddySay } from "../buddy";
import Ink from "./Ink";
import { photosOf, snapId, usePhotos } from "../snap";
import { ON_PAPER, stepRules, stepsOf } from "../steps";
import { SnapButton, Snaps } from "./Snap";
import Steps from "./Steps";
import { countStatuses, loadBanks, realQuestions, STATUS_COLOUR, STATUSES, updateQuestion, type Bank, type BankQuestion, type Status } from "../banks";
import { begun, keepShuffle, keyOf, savedShuffle, shuffle, topicOf, type Shuffled } from "../shuffle";
import { today } from "../study";
import Md from "./Md";
import { setViewing } from "../viewing";

interface Props {
  /** One course; without it, the questions of all these courses together. */
  track?: Track;
  tracks: Track[];
  refreshKey: number;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string, track?: Track) => void;
  /** Go to a course's own page. */
  onTrack?: (id: string) => void;
  /** Start a session on these questions straight away (from Mistakes, Review or the Path). */
  launch?: { match: (q: BankQuestion) => boolean; n: number; all?: boolean; shuffle?: boolean } | null;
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

/** Practise the "### Q" question banks in the questions/ folder of a Track, or of several at once.
 *  Either way the answers go into the same files, so nothing is counted twice. */
export default function QuestionBanks({ track: only, tracks, refreshKey, onOpen, onAsk: askIn, onTrack, launch, bankFilter, onClearFilter }: Props) {
  const place = only?.id ?? "all";
  const courseOf = useCallback((rel: string) => only ?? [...tracks].sort((a, b) => b.rel.length - a.rel.length).find((t) => !t.rel || rel.startsWith(`${t.rel}/`)), [only, tracks]);
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [session, setSession] = useState<{ keys: string[]; i: number } | null>(null);
  const [mix, setMixed] = useState<Shuffled | null>(() => savedShuffle(place)); // the shuffled session, also while it is left
  const [setup, setSetup] = useState<{ on: string[]; n: number } | null>(null);
  const [summing, setSumming] = useState(false);
  const [attempt, setAttempt] = useState("");
  const [earlier, setEarlier] = useState<{ text: string; on?: string } | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [saved, setSaved] = useState("");
  const [hand, setHand] = useState(false);

  const reload = useCallback(() => Promise.all(tracks.map(loadBanks)).then((b) => setBanks([...new Map(b.flat().map((x) => [x.rel, x])).values()])), [tracks]);
  useEffect(() => {
    void reload();
  }, [reload, refreshKey]);

  const setMix = (s: Shuffled | null) => {
    latest.current = s;
    setMixed(s);
    keepShuffle(place, s);
  };
  const latest = useRef(mix);
  const all = useMemo(() => (banks ?? []).flatMap(realQuestions), [banks]);
  const current = session ? all.find((q) => keyOf(q) === session.keys[session.i]) : undefined;
  const track = (current && courseOf(current.bank)) ?? only ?? tracks[0]; // the course of the question on screen
  const onAsk = (p: string) => askIn(p, track);

  useEffect(() => {
    // Shuffled questions start with an empty answer; what was written before is kept under the new one.
    const again = !!mix && session?.keys === mix.keys && !!current && !mix.tried.includes(keyOf(current));
    setAttempt(again ? "" : (current?.parts.Attempt ?? ""));
    setEarlier(again ? { text: current.parts.Attempt ?? "", on: current.fields["last-attempt"] } : null);
    setShowSolution(false);
    setSaved("");
    setHand(false);
  }, [current?.bank, current?.heading]); // eslint-disable-line react-hooks/exhaustive-deps

  // The agent wrote in the file (the steps of a photo, say): show that, unless something else was typed meanwhile.
  const inFile = current?.parts.Attempt ?? "";
  const before = useRef({ key: "", text: "" });
  useEffect(() => {
    const key = current ? keyOf(current) : "";
    const was = before.current;
    before.current = { key, text: inFile };
    if (was.key === key && was.text !== inFile) setAttempt((a) => (a.trim() === was.text.trim() || !a.trim() ? inFile : a));
  }, [current, inFile]);
  const paper = current ? snapId("bank", current.bank, current.heading) : "";
  const photos = usePhotos()[paper]?.rels ?? [];
  const steps = current && inFile !== earlier?.text ? stepsOf(inFile.split("*Earlier attempt")[0]) : null;

  // The agent can see which question is on screen.
  useEffect(() => {
    setViewing({ question: current ? `${current.heading} in ${current.bank}\n\n${current.parts.Question ?? ""}` : undefined });
    return () => setViewing({ question: undefined });
  }, [current?.bank, current?.heading]); // eslint-disable-line react-hooks/exhaustive-deps

  // In a shuffled session the topic stays hidden until it is asked for or the answer was checked.
  const shuffled = !!session && !!mix && session.keys === mix.keys;
  const hidden = shuffled && !!current && !mix.shown.includes(keyOf(current));
  const reveal = () => {
    const m = latest.current;
    if (hidden && m && !m.shown.includes(keyOf(current))) setMix({ ...m, shown: [...m.shown, keyOf(current)] });
  };
  const ABOUT_METHOD = shuffled ? " This came up in shuffled practice, where I couldn't see the topic: say first whether I picked the right method for it." : "";
  const goTo = (i: number) => {
    if (!session) return;
    setSession({ ...session, i });
    if (shuffled) setMix({ ...mix, i });
  };
  const startShuffle = (from: Bank[], n: number) => {
    const keys = shuffle(from, n).map(keyOf);
    if (!keys.length) return;
    setMix({ keys, i: 0, shown: [], tried: [] });
    setSession({ keys, i: 0 });
    setSetup(null);
    setSumming(false);
  };

  const start = (qs: BankQuestion[], every = false) => {
    const due = qs.filter((q) => q.status !== "mastered" && q.status !== "solved");
    const pick = every || !due.length ? qs : due;
    if (pick.length) setSession({ keys: pick.map(keyOf), i: 0 });
  };

  useEffect(() => {
    if (!launch || !banks) return;
    if (launch.shuffle) startShuffle(banks.map((b) => ({ ...b, questions: b.questions.filter(launch.match) })), 10);
    else start(all.filter(launch.match), launch.all ?? true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch?.n, banks === null]);

  const write = async (q: BankQuestion, change: Parameters<typeof updateQuestion>[2]) => {
    const m = latest.current;
    if (shuffled && m && change.attempt?.trim() && !m.tried.includes(keyOf(q))) setMix({ ...m, tried: [...m.tried, keyOf(q)] });
    const text = await api.readText(q.bank);
    await api.writeText(q.bank, updateQuestion(text, q, change));
    await reload();
  };

  const whole = (text: string) => (earlier?.text ? `${text.trim()}\n\n*Earlier attempt${earlier.on ? `, ${earlier.on}` : ""}:*\n\n${earlier.text}` : text);

  const saveAttempt = async () => {
    if (!current) return;
    const fields: Record<string, string> = { "last-attempt": today() };
    if (current.status === "unsolved") fields.status = "attempted";
    await write(current, { attempt: whole(attempt), fields });
    setSaved("Attempt saved to the question bank.");
  };

  /** Working on paper: the agent copies it into the file step by step, so the photo can go. */
  const checkPhotos = async () => {
    if (!current) return;
    const files = await Promise.all(photosOf(paper).map((p) => api.absPath(p)));
    const typed = attempt.trim() === inFile.trim() ? "" : attempt.trim();
    const fields: Record<string, string> = { "last-attempt": today() };
    if (current.status === "unsolved") fields.status = "attempted";
    await write(current, { attempt: whole(`${typed}\n\n${ON_PAPER}`), fields });
    reveal();
    buddySay("Sent your paper to the agent.", "think");
    onAsk(
      `Practice session: I worked ${current.heading} in ${local(track, current.bank)} out on paper. The photos of my work: ${files.join(" and ")}. Open them first. In the bank file, for this question, ${stepRules(`"**Attempt:**", below "${ON_PAPER}",`)}` +
        `Then tell me here what I got right and wrong, follow SCHEMA.md to update the question's status, error-type and last-attempt fields, and add any mistake to the vault's questions/error-log.md. Do not show me the full solution unless my attempt is correct or I ask.${ABOUT_METHOD}`,
    );
  };

  const check = async () => {
    if (!current) return;
    if (photos.length) return checkPhotos();
    if (attempt.trim() && whole(attempt).trim() !== (current.parts.Attempt ?? "").trim()) await saveAttempt();
    reveal();
    onAsk(
      `Practice session: check my attempt at ${current.heading} in ${local(track, current.bank)}. Follow SCHEMA.md: verify it (by hand-logic, and with a tool if useful), ` +
        `tell me what I got right and wrong, then update its status, error-type and last-attempt fields, and add any mistake to the vault's questions/error-log.md. Do not show me the full solution unless my attempt is correct or I ask.${ABOUT_METHOD}`,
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
    await write(current, { attempt: whole(text), fields });
    reveal();
    buddySay("Sent your handwriting to the agent.", "think");
    onAsk(
      `Practice session: my working for ${current.heading} in ${local(track, current.bank)} is handwritten in the image ${png} (it is also linked under Attempt). Open it first. In the bank file, for this question, ${stepRules('"**Attempt:**", below the picture,')}` +
        `Follow SCHEMA.md. Tell me what I got right and wrong, then update the question's status, error-type and last-attempt fields, and add any mistake to the vault's questions/error-log.md. Do not show me the full solution unless my attempt is correct or I ask.${ABOUT_METHOD}`,
    );
  };

  if (banks === null) return null;

  if (session && shuffled && summing)
    return (
      <ShuffleSummary
        banks={banks}
        mix={mix}
        colour={track.colour}
        nameOf={only ? undefined : (rel) => courseOf(rel)?.name}
        onQuestion={(i) => {
          setSumming(false);
          goTo(i);
        }}
        onAgain={() => startShuffle(banks.filter((b) => mix.keys.some((k) => k.startsWith(`${b.rel}#`))), mix.keys.length)}
        onDone={() => {
          setMix(null);
          setSession(null);
          setSumming(false);
        }}
      />
    );

  if (session && current) {
    const parts = hidden ? [] : Object.entries(current.parts).filter(([k, v]) => !["Question", "Attempt", "Solution"].includes(k) && v);
    return (
      <div className="qb-session">
        <div className="review-top">
          <button className="btn small ghost" onClick={() => setSession(null)}>
            <ChevronLeft size={14} /> Banks
          </button>
          <span className="saved">{shuffled ? "Shuffled practice" : banks.find((b) => b.rel === current.bank)?.title}</span>
          <span className="spacer" />
          <span className="saved">
            {session.i + 1} of {session.keys.length}
          </span>
          <button className="icon-btn" disabled={session.i === 0} title="Previous question" onClick={() => goTo(session.i - 1)}>
            <ChevronLeft size={16} />
          </button>
          <button className="icon-btn" disabled={session.i >= session.keys.length - 1} title="Next question" onClick={() => goTo(session.i + 1)}>
            <ChevronRight size={16} />
          </button>
          {shuffled && (
            <button className={`btn small ${session.i >= session.keys.length - 1 ? "primary" : "ghost"}`} onClick={() => setSumming(true)}>
              Finish
            </button>
          )}
        </div>
        <div className="flashcard" style={{ ["--track" as string]: track.colour }}>
          <div className="qb-meta">
            <b>{hidden ? `Question ${session.i + 1}` : shuffled ? `${topicOf(banks.find((b) => b.rel === current.bank)!)}, ${current.heading}` : current.heading}</b>
            {hidden && (
              <button className="chip topic-chip" onClick={reveal} title="Try to work it out from the question first">
                <Tag size={11} /> Show the topic
              </button>
            )}
            {!only && <span className="chip">{track.name}</span>}
            {current.checkpoint && (
              <span className="chip">
                <Flag size={11} /> checkpoint
              </span>
            )}
            {current.fields.difficulty && <span className="chip">{current.fields.difficulty}</span>}
            {current.fields.source && !hidden && <span className="chip">{current.fields.source}</span>}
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
          <textarea className="attempt" value={attempt} onChange={(e) => setAttempt(e.target.value)} placeholder={shuffled ? "Which method does this question need? Write that first, then work it out. Maths like $V = IR$ works." : "Work it out here first. Maths like $V = IR$ works."} rows={6} />
          {steps && <Steps steps={steps} />}
          <Snaps id={paper} hint />
          <div className="hand-row">
            <SnapButton id={paper} label={hidden ? `Question ${session.i + 1}` : current.heading} question={current.parts.Question} />
            <button className={`btn small ${hand ? "primary" : ""}`} onClick={() => setHand((h) => !h)}>
              <PenLine size={13} /> {hand ? "Hide the writing pad" : "Write it by hand"}
            </button>
            <span className="saved">The agent reads your handwriting.</span>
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
          {earlier?.text && (
            <details className="attempt-preview">
              <summary>Your earlier attempt{earlier.on ? `, ${earlier.on}` : ""}</summary>
              <Md text={earlier.text} />
            </details>
          )}
          {!hidden && current.fields["error-type"] && current.fields["error-type"] !== "none" && <p className="saved">Last error type: {current.fields["error-type"]}</p>}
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
          <button className="btn primary" onClick={() => void check()} disabled={!attempt.trim() && !photos.length}>
            <Bot size={14} /> Check with the agent
          </button>
          <button className="btn" disabled={!current.parts.Solution || !attempt.trim()} onClick={() => (setShowSolution(true), reveal())} title={attempt.trim() ? "" : "Write an attempt first"}>
            <Eye size={14} /> {current.parts.Solution ? "Show solution" : "No solution yet"}
          </button>
          <button className="btn" onClick={() => onAsk(`Give me one hint, not the answer, for ${current.heading} in ${local(track, current.bank)}.${hidden ? " Don't say which topic it is from or name the method: working that out is part of the practice." : ""}`)}>
            Hint
          </button>
          <button
            className="btn"
            title="The agent explains it on the whiteboard, step by step, while this question stays on screen"
            onClick={() => {
              openBoard();
              onAsk(
                attempt.trim()
                  ? `Explain how to solve ${current.heading} in ${local(track, current.bank)}, step by step, and point out where my attempt goes wrong if it does. Don't write anything into the question bank.${SOLVE_ON_BOARD}`
                  : `I haven't attempted ${current.heading} in ${local(track, current.bank)} yet. Don't solve it: teach me the method on a similar example with different numbers. Don't write anything into the question bank.${ON_BOARD}`,
              );
            }}
          >
            <Presentation size={14} /> Explain on the board
          </button>
        </div>
        <div className="review-foot">
          <span className="saved">{saved}</span>
          {!hidden && (
            <button className="btn small ghost" onClick={() => onOpen(current.bank)}>
              <FileText size={14} /> Open the bank
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!banks.length)
    return (
      <div className="empty" style={{ padding: 20 }}>
        {only ? (
          <>
            No question banks yet. They live in this Track's <code>questions/</code> folder as <code>### Q1</code> blocks.
          </>
        ) : (
          "No question banks yet. Every course has its own; they all come together here."
        )}
      </div>
    );
  const c = countStatuses(all);
  const mixable = banks.filter((b) => realQuestions(b).length);
  const inSetup = mixable.filter((b) => setup?.on.includes(b.rel)).reduce((n, b) => n + realQuestions(b).length, 0);
  const fl = bankFilter?.toLowerCase();
  const courses = tracks.map((t) => ({ t, banks: banks.filter((b) => courseOf(b.rel)?.id === t.id) })).filter((c) => c.banks.length);
  const shownBanks = fl ? banks.filter((b) => b.rel.toLowerCase().includes(fl) || b.title.toLowerCase().includes(fl)) : banks;

  return (
    <div>
      <div className="skills-head">
        <h3 style={{ margin: 0 }}>{only || tracks.length === 1 ? "Question banks" : "Questions from all these courses"}</h3>
        <span className="saved">
          {all.length} questions · {c.unsolved} unsolved · {c.attempted} attempted · {c.review} to review · {c.mastered} mastered
        </span>
        <div className="spacer" />
        <button
          className="btn small"
          disabled={mixable.length < 2}
          title={mixable.length < 2 ? "Needs questions in at least two topics" : "Questions from several topics, mixed, without saying which topic each one is from"}
          onClick={() => setSetup(setup ? null : { on: begun(banks).map((b) => b.rel), n: 10 })}
        >
          <Shuffle size={13} /> Shuffled
        </button>
        <button className="btn small primary" disabled={!all.length} onClick={() => start(all)}>
          Practise
        </button>
      </div>
      {mix && !setup && (
        <div className="card static quiz-resume" style={{ marginTop: 10 }}>
          <Shuffle size={18} />
          <div>
            <b>Shuffled practice</b>
            <p>
              Question {mix.i + 1} of {mix.keys.length}, {mix.tried.length} tried.
            </p>
          </div>
          <span className="spacer" />
          <button className="btn small primary" onClick={() => (setSumming(false), setSession({ keys: mix.keys, i: mix.i }))}>
            Continue
          </button>
          <button className="icon-btn" title="End this session. Your answers stay in the banks." onClick={() => setMix(null)}>
            <X size={14} />
          </button>
        </div>
      )}
      {setup && (
        <div className="card static add-box shuffle-setup">
          <h3>
            <Shuffle size={16} /> Shuffled practice
          </h3>
          <p>Questions from these {only ? "topics" : "courses"} come mixed, and you aren't told which topic each one is from. Working out the method is part of it, as in an exam.</p>
          <div className="topic-picks">
            {!only &&
              courses.map(({ t, banks: bs }) => {
                const rels = bs.filter((b) => mixable.includes(b)).map((b) => b.rel);
                const on = rels.filter((r) => setup.on.includes(r)).length;
                return (
                  <label key={t.id} className="topic-pick">
                    <input
                      type="checkbox"
                      checked={on > 0}
                      ref={(el) => void (el && (el.indeterminate = on > 0 && on < rels.length))}
                      onChange={() => setSetup({ ...setup, on: [...setup.on.filter((r) => !rels.includes(r)), ...(on === rels.length ? [] : rels)] })}
                    />
                    {t.name} <small>{bs.reduce((n, b) => n + realQuestions(b).length, 0)}</small>
                  </label>
                );
              })}
            {only && mixable.map((b) => (
              <label key={b.rel} className="topic-pick">
                <input
                  type="checkbox"
                  checked={setup.on.includes(b.rel)}
                  onChange={(e) => setSetup({ ...setup, on: e.target.checked ? [...setup.on, b.rel] : setup.on.filter((x) => x !== b.rel) })}
                />
                {topicOf(b)} <small>{realQuestions(b).length}</small>
              </label>
            ))}
          </div>
          <div className="row-end">
            <span className="saved" style={{ marginRight: "auto" }}>
              {setup.on.length < 2 ? "Pick at least two topics." : `${Math.min(setup.n, inSetup)} question${Math.min(setup.n, inSetup) === 1 ? "" : "s"}`}
            </span>
            <div className="segmented">
              {[5, 10, 20].map((n) => (
                <button key={n} className={setup.n === n ? "on" : ""} onClick={() => setSetup({ ...setup, n })}>
                  {n}
                </button>
              ))}
            </div>
            <button className="btn primary" disabled={setup.on.length < 2} onClick={() => startShuffle(banks.filter((b) => setup.on.includes(b.rel)), setup.n)}>
              Start
            </button>
          </div>
        </div>
      )}
      {fl && (
        <p className="saved">
          Showing banks for "{bankFilter}".{" "}
          <button className="linkish" onClick={onClearFilter}>
            Show all
          </button>
        </p>
      )}
      <div className="list" style={{ marginTop: 10 }}>
        {!only &&
          courses.map(({ t, banks: bs }) => {
            const qs = bs.flatMap(realQuestions);
            const open = qs.filter((q) => q.status !== "mastered" && q.status !== "solved").length;
            return (
              <div key={t.id} className="list-row" style={{ cursor: "default" }}>
                <span className="dot" style={{ background: t.colour }} />
                <button className="link-btn" onClick={() => onTrack?.(t.id)} title="Go to this course">
                  {t.name}
                </button>
                <div className="spacer" />
                <StatusBar qs={qs} />
                <span className="meta" style={{ marginLeft: 0, minWidth: 130, textAlign: "right" }}>
                  {qs.length ? `${qs.length} questions, ${open} open` : "no questions yet"}
                </span>
                <button className="btn small" disabled={!qs.length} onClick={() => start(qs)}>
                  Practise
                </button>
              </div>
            );
          })}
        {only && shownBanks.map((b) => {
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

/** After a shuffled session: which topic each question was from, and how it went. */
function ShuffleSummary({ banks, mix, colour, nameOf, onQuestion, onAgain, onDone }: { banks: Bank[]; mix: Shuffled; colour: string; /** The course, when there are several. */ nameOf?: (rel: string) => string | undefined; onQuestion: (i: number) => void; onAgain: () => void; onDone: () => void }) {
  const rows = banks.map((b) => ({ b, qs: mix.keys.flatMap((k, i) => realQuestions(b).filter((q) => keyOf(q) === k).map((q) => ({ q, i }))) })).filter((r) => r.qs.length);
  return (
    <div className="qb-session">
      <div className="flashcard" style={{ ["--track" as string]: colour }}>
        <div className="fc-label">Shuffled practice</div>
        <h2 style={{ margin: "4px 0 2px" }}>
          You tried {mix.tried.length} of {mix.keys.length}
        </h2>
        <p className="saved">These are the topics they came from. Click a question to go back to it.</p>
        <div className="shuffle-rows">
          {rows.map(({ b, qs }) => (
            <div key={b.rel}>
              <b>
                {topicOf(b)} {nameOf && <small>{nameOf(b.rel)}</small>}
              </b>
              {qs.map(({ q, i }) => (
                <button key={i} className="chip" onClick={() => onQuestion(i)} title={q.parts.Question.slice(0, 160)}>
                  <i className="dot" style={{ background: mix.tried.includes(keyOf(q)) ? STATUS_COLOUR[q.status] : "var(--faint)" }} /> {i + 1}: {mix.tried.includes(keyOf(q)) ? q.status : "not tried"}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="row-end" style={{ marginTop: 14 }}>
        <button className="btn" onClick={onAgain}>
          <Shuffle size={14} /> Shuffle again
        </button>
        <button className="btn primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}
