import { practiceDirs } from "../practiceFiles";
import { hasAnswer, isMock, markPrompt, openQuiz, patchRun, startQuiz, useQuizRun } from "../quizRun";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, FileText, Layers, ListChecks, Mic, RotateCcw, Sparkles } from "lucide-react";
import { offerExplain } from "../chapter";
import { api, inTauri, type Card, type Track } from "../api";
import { loadBanks, realQuestions, type BankQuestion } from "../banks";
import { addDays, isDue, isNew, loadReviews, saveReviews, today, type Reviews } from "../study";
import { loadPlan, type PlanItem } from "../reviewPlan";
import { quizAgain } from "../topics";
import { ERROR_LOG, MISTAKE_STEPS, loadMissedCards, loadMistakeReviews, loadMistakes, loadQuizzes, logRowIsAbout, mistakeNext, saveMistakeReviews, type Mistake, type MissedCard, type MistakeReviews, type Quiz } from "../mistakes";
import { ON_BOARD, openBoard } from "../board";
import Md from "./Md";
import { buddySay } from "../buddy";
import { BACKGROUND_AGENTS, buildPractice, lastBuilt, practiceAgent, practiceAgents, setPracticeAgent } from "../practiceBuilder";
import Count from "./Count";
import Practice from "./Practice";
import QuizRunner from "./QuizRunner";
import CourseRows from "./CourseRows";
import QuestionBanks from "./QuestionBanks";
import QuickQuiz from "./QuickQuiz";

/** Practice inside a Track (or across all Tracks): Review, Flashcards,
 *  Quizzes and Mistakes, each its own tab. */

export type PracticeTab = "review" | "cards" | "quiz" | "mistakes";
export interface PracticeIntent {
  tab: PracticeTab;
  topic?: string; // flashcards / banks about this
  bank?: string; // a question bank file
  shuffle?: string[]; // question banks to mix
  n: number; // bump to re-trigger
  start?: boolean;
}

/* ---------- Mistakes tab ---------- */

/** "[[02-matrices]] Q1" without the link brackets; a matrix like [[1,2],[3,4]] stays as it is. */
const plain = (s: string) => s.replace(/\[\[([^[\],\n]+)\]\]/g, "$1");

interface MistakesProps {
  tracks: Track[]; // all of them
  scope: Track[]; // the ones on screen
  track?: Track;
  refreshKey: number;
  onOpen: (r: string) => void;
  onAsk: (p: string, t?: Track) => void;
  onRedo: (m: Mistake) => void;
  onCards: (ids: string[]) => void;
}

function Mistakes({ tracks, scope, track, refreshKey, onOpen, onAsk, onRedo, onCards }: MistakesProps) {
  const [cards, setCards] = useState<MissedCard[] | null>(null);
  const [all, setAll] = useState<Mistake[]>([]);
  const [mr, setMr] = useState<MistakeReviews>({});
  const [showDone, setShowDone] = useState(false);
  const [more, setMore] = useState(false);
  const load = useCallback(async () => {
    const [c, m, r] = await Promise.all([loadMissedCards(scope), loadMistakes(scope, tracks), loadMistakeReviews()]);
    setAll(m);
    setMr(r);
    setCards(c);
  }, [tracks, scope]);
  useEffect(() => void load(), [load, refreshKey]);
  if (!cards) return null;

  const isDone = (m: Mistake) => m.verified || (mr[m.key]?.step ?? 0) >= MISTAKE_STEPS.length;
  const list = all.filter((m) => showDone || !isDone(m));
  const open = all.filter((m) => !isDone(m)).length;
  const types = [...all.reduce((c, m) => c.set(m.type || "other", (c.get(m.type || "other") ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const trackOfCard = (c: Card) => [...tracks].sort((a, b) => b.rel.length - a.rel.length).find((t) => t.rel === "" || c.rel.startsWith(`${t.rel}/`));

  const setStep = async (m: Mistake, step: number) => {
    const next = { ...mr, [m.key]: { step, last: today() } };
    setMr(next);
    await saveMistakeReviews(next);
    if (step >= MISTAKE_STEPS.length && m.from === "log") await tickInLog(m);
  };
  /** "Redid it right": move to the next check (1, 3, 7, 21 days); after the last one it is done. */
  const redidRight = async (m: Mistake) => {
    const step = (mr[m.key]?.step ?? 0) + 1;
    await setStep(m, step);
    if (step < MISTAKE_STEPS.length) buddySay(`Nice. That mistake comes back in ${MISTAKE_STEPS[step] - MISTAKE_STEPS[step - 1]} days to make sure it sticks.`, "happy");
  };
  const tickInLog = async (m: Mistake) => {
    const lines = (await api.readText(ERROR_LOG)).split("\n");
    const cells = lines[m.line!].trim().replace(/^\||\|$/g, "").split("|");
    cells[cells.length - 1] = ` ${cells[cells.length - 1].trim()} (verified ${today()}) `;
    lines[m.line!] = `|${cells.join("|")}|`;
    await api.writeText(ERROR_LOG, lines.join("\n"));
    await load();
  };
  const gotCard = async (c: Card) => {
    const r = await loadReviews();
    r[c.id] = { ...r[c.id], missed: "" };
    await saveReviews(r);
    setCards((cs) => cs!.filter((x) => x.card.id !== c.id));
  };
  const about = (m: Mistake) => (m.from === "log" ? `${m.question} (${m.type}: ${m.note})` : `"${m.question.slice(0, 400)}"${m.mine ? ` (I answered: "${m.mine.slice(0, 300)}")` : ""} from ${m.rel}`);

  return (
    <div>
      <p className="saved mk-how">
        Three things land here by themselves: flashcards you press <b>Again</b> on, quiz answers marked wrong, and question-bank answers marked wrong. A flashcard leaves when you get it right on a later day; a question comes back after 1, 3, 7 and 21 days.
      </p>

      <div className="row-between">
        <h3 className="mk-title">
          <Layers size={15} /> Flashcards you missed <span className="badge">{cards.length}</span>
        </h3>
        {cards.length > 0 && (
          <button className="btn small primary" onClick={() => onCards(cards.map((c) => c.card.id))}>
            <RotateCcw size={13} /> Practise all {cards.length}
          </button>
        )}
      </div>
      <div className="list">
        {cards.length === 0 && <div className="empty">None right now.</div>}
        {cards.slice(0, more ? undefined : 8).map(({ card, times, last }) => {
          const t = trackOfCard(card);
          return (
            <div key={card.id} className="list-row mistake" style={{ cursor: "default" }}>
              <Layers size={16} color="var(--warn)" />
              <div className="mk-body">
                <Md text={card.question} />
                <div className="saved">
                  {!track && t ? `${t.name} · ` : ""}missed {times === 1 ? "once" : `${times} times`}
                  {last ? ` · ${last === today() ? "today" : last}` : ""}
                </div>
              </div>
              <button className="btn small primary" onClick={() => onCards([card.id])}>
                <RotateCcw size={13} /> Practise
              </button>
              <button
                className="btn small"
                onClick={() => {
                  openBoard();
                  onAsk(`I keep getting this flashcard wrong (from ${card.rel}): "${card.question.replace(/\s+/g, " ")}". Teach me the idea behind it step by step so I remember it, with one small example.${ON_BOARD}`, t);
                }}
              >
                <Bot size={13} /> Explain
              </button>
              <button className="btn small ghost" onClick={() => void gotCard(card)} title="Take it off this list">
                Got it
              </button>
            </div>
          );
        })}
        {cards.length > 8 && !more && (
          <button className="btn small ghost" style={{ margin: 8 }} onClick={() => setMore(true)}>
            Show {cards.length - 8} more
          </button>
        )}
      </div>

      <div className="row-between" style={{ marginTop: 18 }}>
        <h3 className="mk-title">
          <ListChecks size={15} /> Questions you got wrong <span className="badge">{open}</span>
        </h3>
        <div className="chips">
          {types.slice(0, 6).map(([t, n]) => (
            <span key={t} className="chip">
              {t} · {n}
            </span>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <label className="saved" style={{ display: "flex", gap: 5, alignItems: "center" }}>
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show finished
          </label>
          {open > 0 && (
            <button
              className="btn small"
              onClick={() =>
                onAsk(
                  `Here are the questions I got wrong${track ? ` in ${track.name}` : ""}:\n${all
                    .filter((m) => !isDone(m))
                    .slice(0, 15)
                    .map((m) => `- ${about(m)}`)
                    .join("\n")}\nFind the pattern in my mistakes, tell me in two or three lines, then set me one question at a time to fix them.`,
                  track,
                )
              }
            >
              <Bot size={13} /> Review them with the agent
            </button>
          )}
          {all.some((m) => m.from === "log") && (
            <button className="btn small ghost" onClick={() => onOpen(ERROR_LOG)}>
              <FileText size={13} /> Open log
            </button>
          )}
        </div>
      </div>
      <div className="list">
        {list.length === 0 && <div className="empty">None right now.</div>}
        {list.map((m) => {
          const done = isDone(m);
          const next = mistakeNext(m, mr);
          return (
            <div key={m.key} className={`list-row mistake ${done ? "done" : ""}`} style={{ cursor: "default" }}>
              {done ? <CheckCircle2 size={16} color="var(--good)" /> : <AlertTriangle size={16} color="var(--warn)" />}
              <div className="mk-body">
                <Md text={plain(m.question)} />
                <div className="saved">
                  {m.type && <span className="chip">{m.type}</span>} {!track && m.track ? `${m.track.name} · ` : ""}
                  {m.mine ? `You answered: ${m.mine.split("\n")[0].slice(0, 120)} · ` : ""}
                  {m.note}
                </div>
              </div>
              <span className="meta" title={m.date ? `from ${m.date}` : undefined}>
                {done || !next ? m.date : next <= today() ? "due now" : `next ${next.slice(5)}`}
              </span>
              <button className="btn small primary" onClick={() => onRedo(m)}>
                <RotateCcw size={13} /> Redo
              </button>
              {!done && (
                <>
                  <button className="btn small" onClick={() => void redidRight(m)} title="I redid it correctly today; check again later">
                    <CheckCircle2 size={13} /> Redid it right ({Math.min(MISTAKE_STEPS.length, (mr[m.key]?.step ?? 0) + 1)}/{MISTAKE_STEPS.length})
                  </button>
                  <button className="btn small ghost" onClick={() => void setStep(m, MISTAKE_STEPS.length)} title="Take it off this list for good">
                    Done
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Review tab ---------- */

function Review({ tracks, allTracks, only, refreshKey, onGo, onAsk }: { tracks: Track[]; allTracks: Track[]; only?: Track; refreshKey: number; onGo: (i: Omit<PracticeIntent, "n">) => void; onAsk: (p: string, t?: Track) => void }) {
  const [agent, setAgent] = useState(practiceAgent);
  const [building, setBuilding] = useState<string | null>(null);
  const build = async () => {
    setBuilding("Looking for new notes…");
    try {
      setBuilding(await buildPractice(allTracks, "vault", only, onAsk));
    } catch (e) {
      setBuilding(inTauri() ? `Couldn't start: ${String((e as Error).message ?? e)}` : "This runs Claude Code, so it works in the desktop app only.");
    }
  };
  const [cards, setCards] = useState<Card[]>([]);
  const [reviews, setReviews] = useState<Reviews>({});
  const [qs, setQs] = useState<BankQuestion[]>([]);
  const [mistakes, setMistakes] = useState(0);
  useEffect(() => {
    api.cards(tracks.map((t) => t.rel)).then(setCards).catch(() => setCards([]));
    loadReviews().then(setReviews);
    Promise.all(tracks.map(loadBanks)).then((b) => setQs(b.flat().flatMap(realQuestions)));
    void Promise.all([loadMissedCards(tracks), loadMistakes(tracks, allTracks), loadMistakeReviews()]).then(([c, m, r]) => setMistakes(c.length + m.filter((x) => mistakeNext(x, r)).length));
  }, [tracks, allTracks, refreshKey]);
  const due = cards.filter((c) => isDue(c, reviews) && !isNew(c, reviews)).length;
  const fresh = cards.filter((c) => isNew(c, reviews)).length;
  const redo = qs.filter((q) => q.status === "review" || q.status === "attempted");
  const day = today();
  const solvedBefore = qs.filter((q) => q.status === "solved" && q.fields["last-attempt"] && q.fields["last-attempt"] < day);

  const tile = (icon: React.ReactNode, n: number, label: string, help: string, go: () => void, cta: string) => (
    <div className="card static review-tile">
      <div className="rt-n">
        {icon} <b><Count n={n} /></b>
      </div>
      <h3>{label}</h3>
      <p>{help}</p>
      <button className="btn small primary" disabled={!n} onClick={go}>
        {cta}
      </button>
    </div>
  );

  return (
    <>
    <div className="build-row">
      <button className="btn small primary" onClick={() => void build()}>
        <Bot size={13} /> Make practice from my new notes
      </button>
      <select
        className="agent-pick"
        value={agent?.id}
        title="Which agent makes the practice"
        onChange={(e) => {
          setPracticeAgent(e.target.value);
          setAgent(practiceAgent());
        }}
      >
        {practiceAgents().map((a) => (
          <option key={a.id} value={a.id}>
            with {a.label}
          </option>
        ))}
      </select>
      <span className="saved">
        {building ??
          (() => {
            const t = lastBuilt("vault");
            return `${agent?.label ?? "The agent"}${agent && !BACKGROUND_AGENTS.includes(agent.id) ? " (in the agent panel)" : ""} reads notes you added or changed${t ? ` since ${new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : " this week"} and adds questions (no answers) and flashcards.`;
          })()}
      </span>
      {only && (
        <button className="btn small build-explain" onClick={() => offerExplain({ track: only, title: "" })} title="Say what you know about a topic from memory. The agent tells you what you left out">
          <Mic size={13} /> Explain a topic aloud
        </button>
      )}
    </div>
    <WeekPlan tracks={tracks} refreshKey={refreshKey} />
    <div className="review-tiles">
      {tile(<Layers size={18} />, due + Math.min(fresh, 20), "Flashcards due", `${due} due again, ${fresh} new. Spaced so you see each card just before you'd forget it.`, () => onGo({ tab: "cards", start: true }), "Review cards")}
      {tile(<RotateCcw size={18} />, redo.length, "Questions to redo", "Marked review, or attempted but not solved yet.", () => onGo({ tab: "quiz", start: true, topic: "__redo" }), "Redo them")}
      {tile(<Sparkles size={18} />, solvedBefore.length, "Ready for a second clean solve", "Solved on an earlier day. Solve again without notes to make them mastered.", () => onGo({ tab: "quiz", start: true, topic: "__second" }), "Try again")}
      {tile(<AlertTriangle size={18} />, mistakes, "Mistakes to fix", "Flashcards you missed, and quiz or question answers marked wrong.", () => onGo({ tab: "mistakes" }), "See mistakes")}
    </div>
    </>
  );
}

/** The next 7 days: what comes back for review each day. */
function WeekPlan({ tracks, refreshKey }: { tracks: Track[]; refreshKey: number }) {
  const [items, setItems] = useState<PlanItem[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => {
    void loadPlan(tracks).then(setItems);
  }, [tracks, refreshKey]);
  if (!items) return null;
  const day0 = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(day0, i));
  const on = (d: string, i: number) => items.filter((x) => (i === 0 ? x.due <= d : x.due === d));
  const sel = pick ?? day0;
  const selItems = on(sel, days.indexOf(sel)).sort((a, b) => Number(b.kind === "topic") - Number(a.kind === "topic"));
  const KIND = { card: "flashcard", question: "question", mistake: "mistake", topic: "finished topic" } as const;
  return (
    <div className="week-plan">
      <div className="wp-days">
        {days.map((d, i) => {
          const its = on(d, i);
          const n = (k: PlanItem["kind"]) => its.filter((x) => x.kind === k).length;
          const dt = new Date(`${d}T12:00:00`);
          return (
            <button key={d} className={`wp-day ${d === sel ? "on" : ""} ${i === 0 ? "today" : ""}`} onClick={() => setPick(d)}>
              <span className="wp-name">{i === 0 ? "Today" : dt.toLocaleDateString(undefined, { weekday: "short" })}</span>
              <b>{its.length}</b>
              <span className="wp-mix">
                {n("card") > 0 && <i className="k-card" style={{ flex: n("card") }} />}
                {n("question") > 0 && <i className="k-question" style={{ flex: n("question") }} />}
                {n("mistake") > 0 && <i className="k-mistake" style={{ flex: n("mistake") }} />}
                {n("topic") > 0 && <i className="k-topic" style={{ flex: n("topic") }} />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="wp-legend">
        <span><i className="k-card" /> flashcards</span>
        <span><i className="k-question" /> questions</span>
        <span><i className="k-mistake" /> mistakes</span>
        <span title="Topics you marked as done on a path. They come back as a short quiz after 2, 7, 21, 60 and 120 days"><i className="k-topic" /> finished topics</span>
      </div>
      {selItems.length > 0 && (
        <div className="list wp-list">
          {selItems.slice(0, 12).map((x, i) => (
            <div key={i} className="list-row" style={{ cursor: "default" }}>
              <i className={`wp-dot k-${x.kind}`} />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.label}</span>
              <span className="meta">{KIND[x.kind]}{x.track ? ` · ${x.track.name}` : ""}{x.due < day0 ? " · overdue" : ""}</span>
              {x.topic && x.due <= day0 && (
                <button className="btn small" onClick={() => quizAgain(x.topic!)} title="Four questions, written by your agent">
                  Short quiz
                </button>
              )}
            </div>
          ))}
          {selItems.length > 12 && <div className="saved" style={{ padding: "6px 12px" }}>and {selItems.length - 12} more</div>}
        </div>
      )}
    </div>
  );
}

/* ---------- the tabs ---------- */

interface Props {
  tracks: Track[];
  track?: Track;
  vaultPath: string;
  refreshKey: number;
  intent?: PracticeIntent | null;
  onOpen: (rel: string) => void;
  onAsk: (p: string, t?: Track) => void;
  onTrack?: (id: string, intent?: Omit<PracticeIntent, "n">) => void;
}

export default function PracticeTabs({ tracks, track, vaultPath, refreshKey, intent, onOpen, onAsk, onTrack }: Props) {
  const [tab, setTab] = useState<PracticeTab>(intent?.tab ?? "review");
  const [topic, setTopic] = useState<string | null>(intent?.topic ?? null);
  const [bank, setBank] = useState<string | null>(intent?.bank ?? null);
  const [launch, setLaunch] = useState<{ match: (q: BankQuestion) => boolean; n: number; all?: boolean; shuffle?: boolean } | null>(null);
  const [cardStart, setCardStart] = useState(0);
  const [cardPick, setCardPick] = useState<{ ids: string[]; n: number } | null>(null);
  // Across all courses, a few of them can be picked out. The cards, questions and marks are the courses' own.
  const [picked, setPicked] = useState<string[]>([]);
  const scope = useMemo(() => {
    const some = tracks.filter((t) => picked.includes(t.id));
    return track ? [track] : some.length ? some : tracks;
  }, [track, tracks, picked]);
  const run = useQuizRun();
  const [quizOpen, setQuizOpen] = useState(true); // a quiz in progress shows itself unless paused
  useEffect(() => setQuizOpen(true), [run?.rel, run?.stage]);
  const quizTrack = run && (track ? [track] : tracks).find((t) => t.id === run.trackId);
  const resume = run && quizTrack && (
    <div className="card static quiz-resume">
      <ListChecks size={18} />
      <div>
        <b>{run.mock ? run.title : `Quiz: ${run.title}`}</b>
        <p>
          {run.stage === "writing"
            ? "The agent is writing the questions."
            : run.stage === "ready"
              ? "Ready to start."
            : run.stage === "answering"
              ? `${run.asked.filter((q) => hasAnswer(run, q.name)).length} of ${run.asked.length} answered.`
              : run.stage === "marking"
                ? "The agent is marking your answers."
                : "Marked."}
        </p>
      </div>
      <span className="spacer" />
      <button className="btn small primary" onClick={() => setQuizOpen(true)}>
        {run.stage === "answering" ? "Continue" : "Open"}
      </button>
    </div>
  );

  const go = (i: Omit<PracticeIntent, "n">) => {
    setTab(i.tab);
    setCardPick(null);
    setBank(i.bank ?? null);
    const special = i.topic?.startsWith("__");
    setTopic(special ? null : i.topic ?? null);
    setCardStart(i.tab === "cards" && i.start ? Date.now() : 0);
    if (i.tab === "quiz" && i.start) {
      const day = today();
      const match =
        i.topic === "__redo"
          ? (q: BankQuestion) => q.status === "review" || q.status === "attempted"
          : i.shuffle
            ? (q: BankQuestion) => i.shuffle!.includes(q.bank) && q.status !== "mastered"
            : i.topic === "__second"
            ? (q: BankQuestion) => q.status === "solved" && !!q.fields["last-attempt"] && q.fields["last-attempt"] < day
            : i.bank
              ? (q: BankQuestion) => (q.bank.endsWith(i.bank!) || q.bank.endsWith(`${i.bank}.md`)) && q.status !== "mastered"
              : () => true;
      setLaunch({ match, n: Date.now(), shuffle: !!i.shuffle });
    }
  };

  useEffect(() => {
    if (intent) go(intent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent?.n]);

  const tabs: [PracticeTab, string, React.ReactNode][] = [
    ["review", "Review", <RotateCcw size={14} key="r" />],
    ["cards", "Flashcards", <Layers size={14} key="c" />],
    ["quiz", "Quizzes", <ListChecks size={14} key="q" />],
    ["mistakes", "Mistakes", <AlertTriangle size={14} key="m" />],
  ];

  const pick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const inQuiz = tab === "quiz" && !!quizTrack && quizOpen;
  return (
    <div>
      {!track && tracks.length > 1 && !inQuiz && (
        <div className="chips course-pick" role="group" aria-label="Courses">
          <button className={`chip topic-chip ${picked.length ? "" : "on"}`} onClick={() => setPicked([])}>
            All courses
          </button>
          {tracks.map((t) => (
            <button key={t.id} className={`chip topic-chip ${picked.includes(t.id) ? "on" : ""}`} aria-pressed={picked.includes(t.id)} onClick={() => pick(t.id)}>
              <span className="dot" style={{ background: t.colour }} /> {t.name}
            </button>
          ))}
        </div>
      )}
      <div className="tabs sub">
        {tabs.map(([k, l, icon]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => go({ tab: k })}>
            {icon} {l}
          </button>
        ))}
      </div>
      {tab === "review" && <Review tracks={scope} allTracks={tracks} only={track} refreshKey={refreshKey} onGo={go} onAsk={onAsk} />}
      {tab === "review" && !track && <CourseRows tracks={tracks} all={tracks} refreshKey={refreshKey} picked={picked} onPick={(id) => setPicked(picked.length === 1 && picked[0] === id ? [] : [id])} onOpen={(id) => onTrack?.(id)} />}
      {tab === "cards" && (
        <Practice tracks={scope} embedded refreshKey={refreshKey} onOpen={onOpen} onAsk={onAsk} onTrack={(id) => onTrack?.(id)} topic={topic} onClearTopic={() => setTopic(null)} autoStart={cardStart} pick={cardPick} onMistakes={() => go({ tab: "mistakes" })} />
      )}
      {tab === "quiz" &&
        (quizTrack && quizOpen ? (
          <QuizRunner track={quizTrack} vaultPath={vaultPath} onAsk={onAsk} onOpen={onOpen} onLeave={() => setQuizOpen(false)} onMistakes={() => go({ tab: "mistakes" })} />
        ) : (
          <>
            {resume}
            <QuestionBanks
              key={track?.id ?? "all"}
              track={track}
              tracks={scope}
              refreshKey={refreshKey}
              onOpen={onOpen}
              onAsk={onAsk}
              onTrack={(id) => onTrack?.(id, { tab: "quiz" })}
              launch={launch}
              bankFilter={bank ?? topic}
              onClearFilter={() => (setBank(null), setTopic(null))}
            />
            <div style={{ marginTop: 14 }}>
              <QuickQuiz track={track} tracks={scope} topic={topic} vaultPath={vaultPath} onAsk={onAsk} />
            </div>
            <SavedQuizzes tracks={scope} many={!track} vaultPath={vaultPath} refreshKey={refreshKey} onOpen={onOpen} onAsk={onAsk} />
          </>
        ))}
      {tab === "mistakes" && (
        <Mistakes
          tracks={tracks}
          scope={scope}
          track={track}
          refreshKey={refreshKey}
          onOpen={onOpen}
          onAsk={onAsk}
          onCards={(ids) => {
            setTopic(null);
            setTab("cards");
            setCardPick({ ids, n: Date.now() });
          }}
          onRedo={(m) => {
            const t = m.track ?? track;
            const inBank = (q: BankQuestion) => (m.q ? q.bank === m.q.bank && q.heading === m.q.heading : logRowIsAbout(m, q));
            const fresh = () =>
              onAsk(
                `I got this question wrong${m.date ? ` on ${m.date}` : ""}: ${plain(m.question)}${m.rel ? ` (in ${m.rel})` : ""}${m.mine ? `. I answered: "${m.mine.slice(0, 300)}"` : ""}${m.note ? `. What went wrong: ${m.note}` : ""}. ` +
                  `Give me one fresh question of the same kind with different numbers or wording. Wait for my answer, then say clearly whether it is right or wrong and why.`,
                t,
              );
            if (m.from === "quiz" || !t) return fresh();
            void loadBanks(t).then((b) => {
              if (!b.flatMap(realQuestions).some(inBank)) fresh();
              else {
                setTab("quiz");
                setLaunch({ match: inBank, n: Date.now() });
              }
            });
          }}
        />
      )}
    </div>
  );
}

/** Quizzes the agent saved in <track>/questions/quizzes, newest first, with their scores. */
function SavedQuizzes({ tracks, many, vaultPath, refreshKey, onOpen, onAsk }: { tracks: Track[]; /** Say which course each one is from. */ many: boolean; vaultPath: string; refreshKey: number; onOpen: (rel: string) => void; onAsk: (p: string, t?: Track) => void }) {
  const [items, setItems] = useState<{ q: Quiz; track: Track }[] | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let alive = true;
    void Promise.all(tracks.map(async (track) => (await loadQuizzes(track)).map((q) => ({ q, track })))).then((all) => alive && setItems(all.flat().sort((a, b) => b.q.date.localeCompare(a.q.date) || b.q.rel.localeCompare(a.q.rel))));
    return () => {
      alive = false;
    };
  }, [tracks, refreshKey]);
  const shown = many && !more ? items?.slice(0, 12) : items;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="section-title">Saved quizzes</div>
      {!items?.length ? (
        <p className="saved">No saved quizzes yet. Every quiz is saved in {many ? "its course" : `${practiceDirs(tracks[0]).quizzes}/`} with your answers and score.</p>
      ) : (
        <div className="list">
          {shown!.map(({ q, track }) => {
            const unmarked = q.questions.filter((x) => x.mine && !x.verdict).length;
            const fresh = q.questions.length > 0 && q.questions.every((x) => !x.mine && !x.verdict);
            const right = q.questions.filter((x) => x.verdict === "right").length;
            const wrong = q.questions.filter((x) => x.verdict && x.verdict !== "right").length;
            const ask = markPrompt(vaultPath, q.rel, q.questions.map((x) => x.name), [], isMock(q.title));
            return (
              <div key={q.rel} className="list-row" onClick={() => (q.questions.length ? openQuiz(q, track.id) : onOpen(q.rel))}>
                <span className="saved" style={{ fontFamily: "var(--mono)", minWidth: 86 }}>{q.date}</span>
                <span style={{ flex: 1 }}>
                  {q.title}
                  {many && (
                    <small className="sq-course">
                      <span className="dot" style={{ background: track.colour }} /> {track.name}
                    </small>
                  )}
                </span>
                {unmarked > 0 && <span className="chip">{unmarked} not marked</span>}
                {wrong > 0 && <span className="chip">{wrong} in Mistakes</span>}
                {(q.score || right + wrong > 0) && <span className="badge">{q.score ?? `${right}/${right + wrong}`}</span>}
                {fresh && <span className="btn small primary">Answer it</span>}
                {unmarked > 0 && (
                  <button
                    className="btn small primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      openQuiz(q, track.id);
                      patchRun({ stage: "marking", since: Date.now(), prompt: ask });
                      onAsk(ask, track);
                    }}
                  >
                    <Bot size={13} /> Mark it
                  </button>
                )}
                {!isMock(q.title) && <button
                  className="btn small ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    startQuiz({ track, n: q.questions.length || 5, topic: `${q.title.replace(/^quiz\s*[:-]\s*/i, "")} retake`, from: `for a retake of the quiz in ${vaultPath}/${q.rel}: first the questions I got wrong or partly wrong, then the rest, with fresh numbers where that makes sense` });
                  }}
                >
                  Retake
                </button>}
              </div>
            );
          })}
          {items.length > shown!.length && (
            <button className="btn small ghost" style={{ margin: 8 }} onClick={() => setMore(true)}>
              Show {items.length - shown!.length} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}
