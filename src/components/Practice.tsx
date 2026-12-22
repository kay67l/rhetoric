import { ON_BOARD, openBoard } from "../board";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, CheckCircle2, FileText, Layers, RotateCcw } from "lucide-react";
import { api, type Card, type Track } from "../api";
import { grade, isDue, isNew, loadReviews, preview, saveReviews, today, type Grade, type Reviews } from "../study";
import Md from "./Md";
import { setViewing } from "../viewing";
import { practiceDirs } from "../practiceFiles";
import { buddySay } from "../buddy";
import { StatusBar } from "./QuestionBanks";
import { loadBanks, realQuestions, type BankQuestion } from "../banks";

interface Props {
  tracks: Track[];
  title?: string;
  /** Shown inside a Track page instead of as its own page. */
  embedded?: boolean;
  refreshKey: number;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string, track?: Track) => void;
  onTrack?: (id: string) => void;
  /** Only cards about this topic (words in the question or file name). */
  topic?: string | null;
  onClearTopic?: () => void;
  /** Start reviewing straight away. */
  autoStart?: number;
  /** Go through exactly these cards (from Mistakes). */
  pick?: { ids: string[]; n: number } | null;
  onMistakes?: () => void;
}

const words = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !["with", "from", "into", "and", "the", "form", "theorem"].includes(w));
export const aboutTopic = (c: Card, topic: string) => {
  const hay = `${c.rel} ${c.question}`.toLowerCase();
  return words(topic).some((w) => hay.includes(w.replace(/s$/, "")));
};

const NEW_PER_DAY = 20;

export default function Practice({ tracks, title, embedded, refreshKey, onOpen, onAsk, onTrack, topic, onClearTopic, autoStart, pick, onMistakes }: Props) {
  const [bankQs, setBankQs] = useState<Record<string, BankQuestion[]>>({});
  useEffect(() => {
    if (embedded) return;
    Promise.all(tracks.map(async (t) => [t.id, (await loadBanks(t)).flatMap(realQuestions)] as const)).then((e) => setBankQs(Object.fromEntries(e)));
  }, [tracks, embedded, refreshKey]);
  const wrap = embedded ? "" : "page-wrap";
  const [cards, setCards] = useState<Record<string, Card[]>>({});
  const [reviews, setReviews] = useState<Reviews>({});
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState(0);
  const [missed, setMissed] = useState(0); // different cards missed this session

  const load = useCallback(async () => {
    const entries = await Promise.all(tracks.map(async (t) => [t.id, (await api.cards([t.rel]).catch(() => [] as Card[])).filter((c) => !topic || aboutTopic(c, topic))] as const));
    setCards(Object.fromEntries(entries));
    setReviews(await loadReviews());
  }, [tracks, topic]);

  useEffect(() => {
    if (!queue) void load();
  }, [load, refreshKey, queue]);

  const stats = useMemo(
    () =>
      tracks.map((t) => {
        const list = cards[t.id] ?? [];
        const due = list.filter((c) => isDue(c, reviews) && !isNew(c, reviews));
        const fresh = list.filter((c) => isNew(c, reviews));
        return { t, list, due, fresh };
      }),
    [tracks, cards, reviews],
  );

  const started = useRef(0);
  useEffect(() => {
    if (autoStart && started.current !== autoStart && stats.some((s) => s.list.length)) {
      started.current = autoStart;
      const any = stats.some((s) => s.due.length || s.fresh.length);
      if (any) start(stats);
      else begin(stats.flatMap((s) => s.list)); // nothing due: go through them anyway
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, stats]);

  const picked = useRef(0);
  useEffect(() => {
    if (!pick || picked.current === pick.n || !stats.some((s) => s.list.length)) return;
    picked.current = pick.n;
    const want = new Set(pick.ids);
    begin(stats.flatMap((s) => s.list).filter((c) => want.has(c.id)));
  }, [pick, stats]);

  const begin = (q: Card[]) => {
    setQueue(q);
    setShown(false);
    setDone(0);
    setMissed(0);
  };

  const start = (which: typeof stats) => {
    const q = which.flatMap((s) => [...s.due, ...s.fresh.slice(0, NEW_PER_DAY)]);
    // Mix tracks and keep due cards before new ones.
    q.sort((a, b) => Number(isNew(a, reviews)) - Number(isNew(b, reviews)) || Math.random() - 0.5);
    begin(q);
  };

  const answer = async (g: Grade) => {
    if (!queue?.length) return;
    const [c, ...rest] = queue;
    const next = { ...reviews, [c.id]: grade(reviews[c.id], g) };
    if (g === "again" && (reviews[c.id]?.missed ?? "") !== today()) setMissed((n) => n + 1);
    setReviews(next);
    await saveReviews(next);
    setQueue(g === "again" ? [...rest, c] : rest);
    if (g !== "again" && rest.length === 0) buddySay("Deck cleared. Nice work.", "happy");
    setShown(false);
    setDone((d) => d + 1);
  };

  useEffect(() => {
    if (!queue) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, .cm-editor, .agent")) return;
      if (e.key === " " && !shown) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        void answer((["again", "hard", "good", "easy"] as Grade[])[Number(e.key) - 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The agent can see which card is on screen.
  const top = queue?.[0];
  useEffect(() => {
    setViewing({ question: top ? `Flashcard from ${top.rel}\n\n${top.question}` : undefined });
    return () => setViewing({ question: undefined });
  }, [top?.rel, top?.question]);

  if (queue) {
    const c = queue[0];
    if (!c) {
      return (
        <div className={`${wrap} center-col`}>
          <CheckCircle2 size={44} color="var(--good)" />
          <h2>Session done</h2>
          <p className="saved">{done} answers recorded. Cards you knew come back later; ones you missed come back sooner.</p>
          {missed > 0 && (
            <p>
              You missed {missed} {missed === 1 ? "card" : "cards"}. {missed === 1 ? "It's" : "They're"} in{" "}
              {onMistakes ? (
                <button className="linkish" onClick={onMistakes}>
                  Mistakes
                </button>
              ) : (
                "Mistakes"
              )}{" "}
              now.
            </p>
          )}
          <button className="btn primary" onClick={() => setQueue(null)}>
            Back to Practice
          </button>
        </div>
      );
    }
    const t = tracks.find((x) => c.rel === x.rel || c.rel.startsWith(`${x.rel}/`) || x.rel === "");
    return (
      <div className={wrap} style={{ maxWidth: 760, margin: "0 auto", ["--track" as string]: t?.colour }}>
        <div className="review-top">
          <span className="dot" style={{ background: t?.colour }} /> {t?.name}
          <span className="spacer" />
          <span className="saved">
            {queue.length} left · {done} done
          </span>
          <button className="btn small ghost" onClick={() => setQueue(null)}>
            End session
          </button>
        </div>
        <div className="flashcard fc-next" key={`${c.id}:${done}`}>
          <div className="fc-label">Question</div>
          <Md text={c.question} />
          {shown ? (
            <div className="fc-answer">
              <div className="fc-sep" />
              <div className="fc-label">Answer</div>
              <Md text={c.answer} />
            </div>
          ) : (
            <button className="btn primary fc-reveal" onClick={() => setShown(true)}>
              Show answer <span className="kbd">Space</span>
            </button>
          )}
        </div>
        {shown && (
          <div className="grade-row">
            {(["again", "hard", "good", "easy"] as Grade[]).map((g, i) => (
              <button key={g} className={`btn grade grade-${g}`} onClick={() => void answer(g)}>
                <b>{g.charAt(0).toUpperCase() + g.slice(1)}</b>
                <small>
                  {preview(reviews[c.id], g)} · {i + 1}
                </small>
              </button>
            ))}
          </div>
        )}
        <div className="review-foot">
          <button className="btn small ghost" onClick={() => onOpen(c.rel)}>
            <FileText size={14} /> {c.rel.split("/").pop()} line {c.line}
          </button>
          <button className="btn small ghost" onClick={() => { openBoard(); onAsk(`I'm practising this question from ${c.rel}: "${c.question.replace(/\s+/g, " ")}". Explain the answer step by step and cite the source pages.${ON_BOARD}`, t); }}>
            <Bot size={14} /> Explain with the agent
          </button>
        </div>
      </div>
    );
  }

  const totalDue = stats.reduce((n, s) => n + s.due.length + Math.min(s.fresh.length, NEW_PER_DAY), 0);
  const totalCards = stats.reduce((n, s) => n + s.list.length, 0);

  return (
    <div className={wrap}>
      <div className="hero">
        <div>
          {!embedded && <h1>{title ?? "Practice"}</h1>}
          <p>
            {totalCards} cards · {totalDue} to review today
          </p>
        </div>
        <div className="spacer" />
        <button className="btn primary" disabled={!totalDue} onClick={() => start(stats)}>
          <Layers size={15} /> Review all ({totalDue})
        </button>
      </div>
      {topic && (
        <p className="saved">
          Cards about "{topic}".{" "}
          <button className="linkish" onClick={onClearTopic}>
            Show all cards
          </button>
        </p>
      )}
      {!embedded && Object.values(bankQs).some((q) => q.length) && (
        <>
          <div className="section-title" style={{ marginTop: 0 }}>Question banks</div>
          <div className="list" style={{ marginBottom: 8 }}>
            {tracks
              .filter((t) => bankQs[t.id]?.length)
              .map((t) => {
                const qs = bankQs[t.id];
                const open = qs.filter((q) => q.status === "unsolved" || q.status === "review" || q.status === "attempted").length;
                return (
                  <div key={t.id} className="list-row" style={{ cursor: "default" }}>
                    <span className="dot" style={{ background: t.colour }} />
                    <span style={{ fontWeight: 600 }}>{t.name}</span>
                    <div className="spacer" />
                    <StatusBar qs={qs} />
                    <span className="meta" style={{ marginLeft: 0, minWidth: 150, textAlign: "right" }}>
                      {qs.length} questions · {open} open
                    </span>
                    <button className="btn small" onClick={() => onTrack?.(t.id)}>
                      Practise
                    </button>
                  </div>
                );
              })}
          </div>
          <div className="section-title">Flashcards</div>
        </>
      )}
      <div className="list">
        {stats.map(({ t, list, due, fresh }) => (
          <div key={t.id} className="list-row" style={{ cursor: "default" }}>
            <span className="dot" style={{ background: t.colour }} />
            <span style={{ fontWeight: 600 }}>{t.name}</span>
            <span className="meta">
              {list.length} cards · {due.length} due · {fresh.length} new
            </span>
            <button className="btn small" disabled={!due.length && !fresh.length} onClick={() => start([{ t, list, due, fresh }])}>
              <RotateCcw size={13} /> Review
            </button>
            {list.length === 0 && (
              <button
                className="btn small ghost"
                onClick={() =>
                  onAsk(
                    `Read this track's notes and past questions, and write flashcards into ${practiceDirs(t).flashcards}/<topic>.md, one file per topic (make the folder if needed), using the format "Q: question" then "A: answer" on the next line, one blank line between cards. Keep answers short and cite the source file.`,
                    t,
                  )
                }
              >
                <Bot size={13} /> Make cards
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="saved" style={{ marginTop: 14, lineHeight: 1.6 }}>
        Cards come from your own notes. Write <code>Q: question</code> with <code>A: answer</code> on the next line, or{" "}
        <code>question :: answer</code> on one line, in any note of a Track. Reviews follow a spaced schedule: cards you know well come back after
        days or weeks, and cards you miss come back the same day.
      </p>
    </div>
  );
}
