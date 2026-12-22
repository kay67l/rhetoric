import { practiceDirs, saveQuiz } from "../practiceFiles";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, FileText, Layers, ListChecks, RotateCcw, Sparkles } from "lucide-react";
import { api, inTauri, type Card, type Track } from "../api";
import { loadBanks, realQuestions, type BankQuestion } from "../banks";
import { addDays, isDue, isNew, loadReviews, today, type Reviews } from "../study";
import { MISTAKE_STEPS, loadMistakeReviews, loadPlan, mistakeKey, mistakeNext, saveMistakeReviews, type MistakeReviews, type PlanItem } from "../reviewPlan";
import { buddySay } from "../buddy";
import { BACKGROUND_AGENTS, buildPractice, lastBuilt, practiceAgent, practiceAgents, setPracticeAgent } from "../practiceBuilder";
import Practice from "./Practice";
import QuestionBanks, { StatusBar } from "./QuestionBanks";

/** Practice inside a Track (or across all Tracks): Review, Flashcards,
 *  Quizzes and Mistakes, each its own tab. */

export type PracticeTab = "review" | "cards" | "quiz" | "mistakes";
export interface PracticeIntent {
  tab: PracticeTab;
  topic?: string; // flashcards / banks about this
  bank?: string; // a question bank file
  n: number; // bump to re-trigger
  start?: boolean;
}

/* ---------- error log ---------- */

export const ERROR_LOG = "questions/error-log.md";

export interface Mistake {
  line: number;
  date: string;
  course: string;
  question: string; // e.g. "[[02-matrices]] Q1"
  type: string;
  note: string;
  verified: boolean;
}

export function parseErrorLog(text: string): Mistake[] {
  const out: Mistake[] = [];
  let header: string[] = [];
  text.split("\n").forEach((l, i) => {
    if (!l.trim().startsWith("|")) {
      header = l.trim() ? header : header;
      return;
    }
    const cells = l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^:?-+:?$/.test(c))) return;
    if (!header.length || cells.some((c) => /^date$/i.test(c))) {
      header = cells.map((c) => c.toLowerCase());
      return;
    }
    const get = (k: string) => cells[header.findIndex((h) => h.includes(k))] ?? "";
    const note = get("note");
    out.push({ line: i, date: get("date"), course: get("course"), question: get("question"), type: get("error") || get("type"), note, verified: /verified|fixed|✓/i.test(note) });
  });
  return out.reverse();
}

const courseCode = (t: Track) => {
  const last = t.rel.split("/").pop() ?? "";
  return /^[a-z]{2,5}-\d{2,4}/i.exec(last)?.[0].toLowerCase() ?? last.toLowerCase();
};
const mistakeMatches = (m: Mistake, q: BankQuestion) => {
  const bankName = /\[\[([^\]|#]+)/.exec(m.question)?.[1]?.split("/").pop();
  const qn = /\bQ\s*(\d+)/i.exec(m.question)?.[1];
  return !!bankName && q.bank.endsWith(`${bankName}.md`) && (!qn || new RegExp(`^Q${qn}\\b`, "i").test(q.heading.replace(/^#+\s*/, "")));
};

/* ---------- Mistakes tab ---------- */

function Mistakes({ tracks, track, refreshKey, onOpen, onAsk, onRedo }: { tracks: Track[]; track?: Track; refreshKey: number; onOpen: (r: string) => void; onAsk: (p: string, t?: Track) => void; onRedo: (m: Mistake, t?: Track) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => {
    api.readText(ERROR_LOG).then(setText).catch(() => setText(null));
  }, [refreshKey]);
  const all = useMemo(() => (text ? parseErrorLog(text) : []), [text]);
  const trackFor = (m: Mistake) => tracks.find((t) => m.course && courseCode(t).startsWith(m.course.toLowerCase().replace(/\s+/g, "-")));
  const list = all.filter((m) => (!track || trackFor(m)?.id === track.id) && (showDone || !m.verified));
  const types = useMemo(() => {
    const c = new Map<string, number>();
    all.filter((m) => !track || trackFor(m)?.id === track.id).forEach((m) => c.set(m.type || "other", (c.get(m.type || "other") ?? 0) + 1));
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, track]);

  const [mr, setMr] = useState<MistakeReviews>({});
  useEffect(() => {
    void loadMistakeReviews().then(setMr);
  }, [refreshKey]);
  /** "Redid it right": move to the next check (1, 3, 7, 21 days); after the last one it is verified. */
  const redidRight = async (m: Mistake) => {
    const k = mistakeKey(m);
    const step = (mr[k]?.step ?? 0) + 1;
    const next = { ...mr, [k]: { step, last: today() } };
    setMr(next);
    await saveMistakeReviews(next);
    if (step >= MISTAKE_STEPS.length) await verify(m);
    else buddySay(`Nice. That mistake comes back in ${MISTAKE_STEPS[step] - MISTAKE_STEPS[step - 1]} days to make sure it sticks.`, "happy");
  };

  const verify = async (m: Mistake) => {
    if (!text) return;
    const lines = text.split("\n");
    const cells = lines[m.line].trim().replace(/^\||\|$/g, "").split("|");
    cells[cells.length - 1] = ` ${cells[cells.length - 1].trim()} (verified ${today()}) `;
    lines[m.line] = `|${cells.join("|")}|`;
    const next = lines.join("\n");
    await api.writeText(ERROR_LOG, next);
    setText(next);
  };

  if (text === null)
    return (
      <div className="empty" style={{ padding: 20 }}>
        No error log yet. Mistakes are logged in <code>{ERROR_LOG}</code> at the vault root when the agent checks your attempts.
      </div>
    );

  return (
    <div>
      <div className="row-between">
        <div className="chips">
          {types.map(([t, n]) => (
            <span key={t} className="chip">
              {t} · {n}
            </span>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <label className="saved" style={{ display: "flex", gap: 5, alignItems: "center" }}>
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show verified
          </label>
          <button className="btn small" onClick={() => onAsk(`Use the error-review skill${track ? ` for ${track.name}` : ""}: go through my unverified mistakes in ${ERROR_LOG}, find the pattern, and set me questions to fix them.`, track)}>
            <Bot size={13} /> Review my mistakes with the agent
          </button>
          <button className="btn small ghost" onClick={() => onOpen(ERROR_LOG)}>
            <FileText size={13} /> Open log
          </button>
        </div>
      </div>
      <div className="list">
        {list.length === 0 && <div className="empty">No mistakes waiting to be verified. Nice.</div>}
        {list.map((m) => {
          const t = trackFor(m);
          return (
            <div key={m.line} className={`list-row mistake ${m.verified ? "done" : ""}`} style={{ cursor: "default" }}>
              {m.verified ? <CheckCircle2 size={16} color="var(--good)" /> : <AlertTriangle size={16} color="var(--warn)" />}
              <div className="mk-body">
                <div>
                  <b>{m.question.replace(/\[\[|\]\]/g, "")}</b> {m.type && <span className="chip">{m.type}</span>} {!track && t && <span className="meta" style={{ marginLeft: 4 }}>{t.name}</span>}
                </div>
                <div className="saved">{m.note}</div>
              </div>
              <span className="meta" title={`logged ${m.date}`}>
                {m.verified ? m.date : (() => {
                  const d = mistakeNext(m, mr);
                  return d ? (d <= today() ? "due now" : `next ${d.slice(5)}`) : m.date;
                })()}
              </span>
              <button className="btn small primary" onClick={() => onRedo(m, t)}>
                <RotateCcw size={13} /> Redo
              </button>
              {!m.verified && (
                <>
                  <button className="btn small" onClick={() => void redidRight(m)} title="I redid it correctly today; check again later">
                    <CheckCircle2 size={13} /> Redid it right ({Math.min(MISTAKE_STEPS.length, (mr[mistakeKey(m)]?.step ?? 0) + 1)}/{MISTAKE_STEPS.length})
                  </button>
                  <button className="btn small ghost" onClick={() => void verify(m)} title="Mark it fixed for good now">
                    Done
                  </button>
                </>
              )}
              <button className="btn small ghost" onClick={() => onAsk(`Check that I've really fixed this mistake: ${m.question} (${m.type}: ${m.note}). Give me a fresh question of the same kind to prove it, wait for my answer, then mark the error-log line as verified if I get it right.`, t)}>
                <Bot size={13} />
              </button>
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
    api
      .readText(ERROR_LOG)
      .then((t) => setMistakes(parseErrorLog(t).filter((m) => !m.verified).length))
      .catch(() => setMistakes(0));
  }, [tracks, refreshKey]);
  const due = cards.filter((c) => isDue(c, reviews) && !isNew(c, reviews)).length;
  const fresh = cards.filter((c) => isNew(c, reviews)).length;
  const redo = qs.filter((q) => q.status === "review" || q.status === "attempted");
  const day = today();
  const solvedBefore = qs.filter((q) => q.status === "solved" && q.fields["last-attempt"] && q.fields["last-attempt"] < day);

  const tile = (icon: React.ReactNode, n: number, label: string, help: string, go: () => void, cta: string) => (
    <div className="card static review-tile">
      <div className="rt-n">
        {icon} <b>{n}</b>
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
    </div>
    <WeekPlan tracks={tracks} refreshKey={refreshKey} />
    <div className="review-tiles">
      {tile(<Layers size={18} />, due + Math.min(fresh, 20), "Flashcards due", `${due} due again, ${fresh} new. Spaced so you see each card just before you'd forget it.`, () => onGo({ tab: "cards", start: true }), "Review cards")}
      {tile(<RotateCcw size={18} />, redo.length, "Questions to redo", "Marked review, or attempted but not solved yet.", () => onGo({ tab: "quiz", start: true, topic: "__redo" }), "Redo them")}
      {tile(<Sparkles size={18} />, solvedBefore.length, "Ready for a second clean solve", "Solved on an earlier day. Solve again without notes to make them mastered.", () => onGo({ tab: "quiz", start: true, topic: "__second" }), "Try again")}
      {tile(<AlertTriangle size={18} />, mistakes, "Mistakes to verify", "From your error log. Each comes back 1, 3, 7 and 21 days after you made it.", () => onGo({ tab: "mistakes" }), "See mistakes")}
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
  const selItems = on(sel, days.indexOf(sel));
  const KIND = { card: "flashcard", question: "question", mistake: "mistake" } as const;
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
              </span>
            </button>
          );
        })}
      </div>
      <div className="wp-legend">
        <span><i className="k-card" /> flashcards</span>
        <span><i className="k-question" /> questions</span>
        <span><i className="k-mistake" /> mistakes</span>
      </div>
      {selItems.length > 0 && (
        <div className="list wp-list">
          {selItems.slice(0, 12).map((x, i) => (
            <div key={i} className="list-row" style={{ cursor: "default" }}>
              <i className={`wp-dot k-${x.kind}`} />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.label}</span>
              <span className="meta">{KIND[x.kind]}{x.track ? ` · ${x.track.name}` : ""}{x.due < day0 ? " · overdue" : ""}</span>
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
  refreshKey: number;
  intent?: PracticeIntent | null;
  onOpen: (rel: string) => void;
  onAsk: (p: string, t?: Track) => void;
  onTrack?: (id: string, intent?: Omit<PracticeIntent, "n">) => void;
}

export default function PracticeTabs({ tracks, track, refreshKey, intent, onOpen, onAsk, onTrack }: Props) {
  const [tab, setTab] = useState<PracticeTab>(intent?.tab ?? "review");
  const [topic, setTopic] = useState<string | null>(intent?.topic ?? null);
  const [bank, setBank] = useState<string | null>(intent?.bank ?? null);
  const [launch, setLaunch] = useState<{ match: (q: BankQuestion) => boolean; n: number; all?: boolean } | null>(null);
  const [cardStart, setCardStart] = useState(0);
  const scope = track ? [track] : tracks;

  const go = (i: Omit<PracticeIntent, "n">) => {
    setTab(i.tab);
    setBank(i.bank ?? null);
    const special = i.topic?.startsWith("__");
    setTopic(special ? null : i.topic ?? null);
    if (i.tab === "cards" && i.start) setCardStart((n) => n + 1);
    if (i.tab === "quiz" && i.start) {
      const day = today();
      const match =
        i.topic === "__redo"
          ? (q: BankQuestion) => q.status === "review" || q.status === "attempted"
          : i.topic === "__second"
            ? (q: BankQuestion) => q.status === "solved" && !!q.fields["last-attempt"] && q.fields["last-attempt"] < day
            : i.bank
              ? (q: BankQuestion) => (q.bank.endsWith(i.bank!) || q.bank.endsWith(`${i.bank}.md`)) && q.status !== "mastered"
              : () => true;
      if (track) setLaunch({ match, n: Date.now() });
      else if (tracks.length) {
        // across Tracks: open the first Track that has matching questions
        void Promise.all(tracks.map(async (t) => [t, (await loadBanks(t)).flatMap(realQuestions).some(match)] as const)).then((r) => {
          const hit = r.find(([, ok]) => ok)?.[0];
          if (hit) onTrack?.(hit.id, i);
        });
      }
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

  return (
    <div>
      <div className="tabs sub">
        {tabs.map(([k, l, icon]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => go({ tab: k })}>
            {icon} {l}
          </button>
        ))}
      </div>
      {tab === "review" && <Review tracks={scope} allTracks={tracks} only={track} refreshKey={refreshKey} onGo={go} onAsk={onAsk} />}
      {tab === "cards" && (
        <Practice tracks={scope} embedded refreshKey={refreshKey} onOpen={onOpen} onAsk={onAsk} onTrack={(id) => onTrack?.(id)} topic={topic} onClearTopic={() => setTopic(null)} autoStart={cardStart} />
      )}
      {tab === "quiz" &&
        (track ? (
          <>
            <QuestionBanks track={track} refreshKey={refreshKey} onOpen={onOpen} onAsk={(p) => onAsk(p, track)} launch={launch} bankFilter={bank ?? topic} onClearFilter={() => (setBank(null), setTopic(null))} />
            <div className="card static add-box" style={{ marginTop: 14 }}>
              <h3>
                <Sparkles size={16} /> Quick quiz from the agent
              </h3>
              <p>A short quiz made from your notes{topic ? ` on ${topic}` : ""}, asked one question at a time in the agent window. It is saved under {practiceDirs(track).quizzes}/ with your answers and score.</p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[5, 10].map((n) => (
                  <button
                    key={n}
                    className="btn small"
                    onClick={() =>
                      onAsk(
                        `Quiz me: ${n} questions${topic ? ` on ${topic}` : ""} made only from my notes, sources and past questions in this Track, mixed difficulty, one at a time. Wait for my answer before the next, mark each, and at the end give my score and which topics to revise. Offer to add the ones I got wrong to my question banks as unsolved (question only).${saveQuiz(track, topic)}`,
                        track,
                      )
                    }
                  >
                    <Bot size={13} /> {n} questions
                  </button>
                ))}
                <button className="btn small" onClick={() => onAsk(`Give me a timed mini-exam in the style of my past papers${topic ? ` on ${topic}` : ""}: 3 questions, 30 minutes. Show all three, then wait for my answers and mark them like the examiner would.${saveQuiz(track, topic ? `${topic} mini-exam` : "mini-exam")}`, track)}>
                  <Bot size={13} /> Past-paper style mini-exam
                </button>
              </div>
            </div>
            <SavedQuizzes track={track} refreshKey={refreshKey} onOpen={onOpen} onAsk={onAsk} />
          </>
        ) : (
          <BankSummary tracks={tracks} refreshKey={refreshKey} onTrack={(id) => onTrack?.(id, { tab: "quiz" })} />
        ))}
      {tab === "mistakes" && (
        <Mistakes
          tracks={tracks}
          track={track}
          refreshKey={refreshKey}
          onOpen={onOpen}
          onAsk={onAsk}
          onRedo={(m, t) => {
            if (track) {
              setTab("quiz");
              setLaunch({ match: (q) => mistakeMatches(m, q), n: Date.now() });
            } else if (t) onTrack?.(t.id, { tab: "mistakes" });
          }}
        />
      )}
    </div>
  );
}

function BankSummary({ tracks, refreshKey, onTrack }: { tracks: Track[]; refreshKey: number; onTrack: (id: string) => void }) {
  const [qs, setQs] = useState<Record<string, BankQuestion[]>>({});
  useEffect(() => {
    Promise.all(tracks.map(async (t) => [t.id, (await loadBanks(t)).flatMap(realQuestions)] as const)).then((e) => setQs(Object.fromEntries(e)));
  }, [tracks, refreshKey]);
  const withQs = tracks.filter((t) => qs[t.id]?.length);
  return (
    <div className="list">
      {withQs.length === 0 && <div className="empty">No question banks found yet.</div>}
      {withQs.map((t) => {
        const list = qs[t.id];
        const open = list.filter((q) => q.status === "unsolved" || q.status === "review" || q.status === "attempted").length;
        return (
          <div key={t.id} className="list-row" style={{ cursor: "default" }}>
            <span className="dot" style={{ background: t.colour }} />
            <span style={{ fontWeight: 600 }}>{t.name}</span>
            <div className="spacer" />
            <StatusBar qs={list} />
            <span className="meta" style={{ marginLeft: 0, minWidth: 150, textAlign: "right" }}>
              {list.length} questions · {open} open
            </span>
            <button className="btn small" onClick={() => onTrack(t.id)}>
              Practise
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Quizzes the agent saved in <track>/questions/quizzes, newest first, with their scores. */
function SavedQuizzes({ track, refreshKey, onOpen, onAsk }: { track: Track; refreshKey: number; onOpen: (rel: string) => void; onAsk: (p: string, t?: Track) => void }) {
  const [items, setItems] = useState<{ rel: string; title: string; date: string; score: string | null }[] | null>(null);
  const dir = `${track.rel ? `${track.rel}/` : ""}${practiceDirs(track).quizzes}`;
  useEffect(() => {
    let alive = true;
    api
      .listTree(dir)
      .then(async (entries) => {
        const files = entries.filter((e) => !e.is_dir && /\.md$/i.test(e.name)).sort((a, b) => b.name.localeCompare(a.name));
        const out = await Promise.all(
          files.map(async (f) => {
            const text = await api.readText(f.rel).catch(() => "");
            const title = text.match(/^#\s+(.+)$/m)?.[1] ?? f.name.replace(/\.md$/i, "").replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-/g, " ");
            return { rel: f.rel, title, date: f.name.slice(0, 10), score: text.match(/score::\s*([^\n]+)/i)?.[1]?.trim() ?? null };
          }),
        );
        if (alive) setItems(out);
      })
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [dir, refreshKey]);
  return (
    <div style={{ marginTop: 14 }}>
      <div className="section-title">Saved quizzes</div>
      {!items?.length ? (
        <p className="saved">No saved quizzes yet. Quizzes you take with the agent are saved in {practiceDirs(track).quizzes}/ with your answers and score.</p>
      ) : (
        <div className="list">
          {items.map((q) => (
            <div key={q.rel} className="list-row" onClick={() => onOpen(q.rel)}>
              <span className="saved" style={{ fontFamily: "var(--mono)", minWidth: 86 }}>{q.date}</span>
              <span style={{ flex: 1 }}>{q.title}</span>
              {q.score && <span className="badge">{q.score}</span>}
              <button
                className="btn small ghost"
                onClick={(e) => {
                  e.stopPropagation();
                  onAsk(`Retake the quiz in ${q.rel.slice(track.rel ? track.rel.length + 1 : 0)}: ask me the questions I got wrong or partly wrong first, then the rest, one at a time, with fresh numbers where it makes sense.${saveQuiz(track, `${q.title} retake`)}`, track);
                }}
              >
                Retake
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
