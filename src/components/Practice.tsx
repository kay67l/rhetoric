import { SOLVE_ON_BOARD, openBoard } from "../board";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, CheckCircle2, ChevronLeft, ChevronRight, FileText, Layers, Layers2, RotateCcw } from "lucide-react";
import { api, type Card, type Track } from "../api";
import { grade, isDue, isNew, keepsMissing, loadReviews, preview, saveReviews, today, type Grade, type Reviews, type ReviewState } from "../study";
import Md from "./Md";
import { setViewing } from "../viewing";
import { practiceDirs } from "../practiceFiles";
import { buddySay } from "../buddy";
import { StatusBar } from "./QuestionBanks";
import { loadBanks, realQuestions, type BankQuestion } from "../banks";
import { HARDER, STUCK, easyGroups, follow, isStuck, loadRepairs, loadUpgrades, saveRepair, saveUpgrades, settle, type Repairs, type Upgrade } from "../cardCare";
import { CareRows, HarderQuestion, MyLink, RepairCard } from "./CardCare";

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
const GRADES: Grade[] = ["again", "hard", "good", "easy"];

/** One turn of a card in a session. Turns stay in the deck once answered, so
 *  the reader can go back to them; "Again" adds another turn at the end, or a
 *  few cards on for a card that keeps being missed. */
interface Turn {
  card: Card;
  grade?: Grade;
  before?: ReviewState; // how the card stood before this answer, to answer it afresh
  behind?: string; // it came back because this harder question was missed
}

export default function Practice({ tracks, title, embedded, refreshKey, onOpen, onAsk, onTrack, topic, onClearTopic, autoStart, pick, onMistakes }: Props) {
  const [bankQs, setBankQs] = useState<Record<string, BankQuestion[]>>({});
  useEffect(() => {
    if (embedded) return;
    Promise.all(tracks.map(async (t) => [t.id, (await loadBanks(t)).flatMap(realQuestions)] as const)).then((e) => setBankQs(Object.fromEntries(e)));
  }, [tracks, embedded, refreshKey]);
  const wrap = embedded ? "" : "page-wrap";
  const [cards, setCards] = useState<Record<string, Card[]>>({});
  const [reviews, setReviews] = useState<Reviews>({});
  const [deck, setDeck] = useState<Turn[] | null>(null);
  const [at, setAt] = useState(0); // the turn on screen; past the last one = finished
  const [way, setWay] = useState<"next" | "back">("next"); // which side the card comes in from
  const [shown, setShown] = useState(false);
  const [upgrades, setUpgrades] = useState<Upgrade[]>([]);
  const [repairs, setRepairs] = useState<Repairs>({});
  const [harder, setHarder] = useState(false);
  const [repairing, setRepairing] = useState<Card | null>(null);

  const load = useCallback(async () => {
    const all = await Promise.all(tracks.map(async (t) => [t.id, await api.cards([t.rel]).catch(() => null)] as const));
    let [r, u] = await Promise.all([loadReviews(), loadUpgrades()]);
    // Harder questions that arrived, or were taken away. Only with every card of these Tracks at hand.
    if (u.length && all.every(([, c]) => c)) {
      const here = (rel: string) => tracks.some((t) => !t.rel || rel.startsWith(`${t.rel}/`));
      const s = settle(all.flatMap(([, c]) => c!), r, u.filter((x) => here(x.rel)));
      if (s) {
        [r, u] = [s.reviews, [...u.filter((x) => !here(x.rel)), ...s.upgrades]];
        await Promise.all([saveReviews(r), saveUpgrades(u)]);
        const agent = s.arrived.find((x) => Date.now() - x.since > 3000);
        if (agent) buddySay(`Your harder question is ready. ${agent.from.length} cards rest behind it.`, "wow", 8000);
      }
    }
    setCards(Object.fromEntries(all.map(([id, c]) => [id, (c ?? []).filter((x) => !topic || aboutTopic(x, topic))])));
    setReviews(r);
    setUpgrades(u);
    setRepairs(await loadRepairs());
  }, [tracks, topic]);

  useEffect(() => {
    if (!deck) void load();
  }, [load, refreshKey, deck]);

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

  const everyCard = useMemo(() => stats.flatMap((s) => s.list), [stats]);
  const groups = useMemo(() => easyGroups(everyCard, reviews), [everyCard, reviews]);
  const stuck = useMemo(() => everyCard.filter((c) => isStuck(reviews[c.id])), [everyCard, reviews]);
  const trackOfCard = (c: Card) => tracks.find((x) => c.rel === x.rel || c.rel.startsWith(`${x.rel}/`) || x.rel === "");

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
    setDeck(q.map((card) => ({ card })));
    setAt(0);
    setWay("next");
    setShown(false);
  };

  const start = (which: typeof stats) => {
    const q = which.flatMap((s) => [...s.due, ...s.fresh.slice(0, NEW_PER_DAY)]);
    // Mix tracks: first the cards that keep being missed, then the others that are due, then new ones.
    const turn = (c: Card) => (isNew(c, reviews) ? 2 : keepsMissing(reviews[c.id]) ? 0 : 1);
    begin(q.map((c) => ({ c, o: turn(c) + Math.random() * 0.99 })).sort((a, b) => a.o - b.o).map((x) => x.c));
  };

  /** Show another turn. Answered ones open with their answer and can be marked again. */
  const show = (d: Turn[], i: number) => {
    setWay(i < at ? "back" : "next");
    setAt(i);
    setShown(!!d[i]?.grade);
  };
  /** The next turn without an answer, round to the ones skipped earlier; the end if there are none. */
  const open = (d: Turn[], i: number) => {
    const n = d.findIndex((t, k) => k > i && !t.grade);
    const skipped = d.findIndex((t, k) => k !== i && !t.grade);
    return n >= 0 ? n : skipped >= 0 ? skipped : d.length;
  };
  const after = (d: Turn[], i: number) => (i + 1 < d.length ? i + 1 : open(d, i));
  const canBack = !!deck && at > 0;
  const canNext = !!deck && at < deck.length && (!!deck[at].grade || after(deck, at) < deck.length);
  const back = () => canBack && show(deck!, at - 1);
  const forward = () => canNext && show(deck!, after(deck!, at));

  const answer = async (g: Grade) => {
    const turn = deck?.[at];
    if (!deck || !turn) return;
    const { card } = turn;
    const before = turn.grade ? turn.before : reviews[card.id];
    let d = deck.map((t, i) => (i === at ? { ...t, grade: g, before } : t));
    const now = grade(before, g);
    const stop = g === "again" && isStuck(now); // no fourth turn: it needs some minutes first
    if (g === "again" && turn.grade !== "again" && !stop) d.splice(keepsMissing(now) ? at + 5 : d.length, 0, { card });
    if (g !== "again" && turn.grade === "again") d = d.filter((t, i) => i <= at || !!t.grade || (t.card.id !== card.id && t.behind !== card.id)); // no need to see it again after all
    const stands = upgrades.find((u) => u.ready && u.rel === card.rel);
    const next = follow({ ...reviews, [card.id]: now }, stands, g);
    if (stands && g === "again") d.push(...everyCard.filter((c) => stands.from.includes(c.id) && !d.some((t) => t.card.id === c.id && !t.grade)).map((c) => ({ card: c, behind: card.id })));
    setReviews(next);
    setDeck(d);
    if (stop) setRepairing(card);
    const to = open(d, at);
    show(d, to);
    if (to === d.length && !stop) buddySay("Deck cleared. Nice work.", "happy");
    await saveReviews(next);
  };

  const repaired = async (c: Card, r: Parameters<typeof saveRepair>[1]) => {
    const s = await saveRepair(c.id, r, reviews);
    setRepairs(s.repairs);
    setReviews(s.reviews);
    await saveReviews(s.reviews);
    buddySay("Good work. That card comes back tomorrow, with your own words on it.", "happy");
    setRepairing(null);
  };

  useEffect(() => {
    if (!deck || repairing || harder) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, .cm-editor, .agent")) return;
      if (e.key === " " && !shown) {
        e.preventDefault();
        setShown(true);
      } else if (shown && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault(); // or the number is typed into the repair page that opens
        void answer(GRADES[Number(e.key) - 1]);
      } else if (e.key === "ArrowLeft") back();
      else if (e.key === "ArrowRight") forward();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The agent can see which card is on screen.
  const top = deck?.[at]?.card;
  useEffect(() => {
    setViewing({ question: top ? `Flashcard from ${top.rel}\n\n${top.question}` : undefined });
    return () => setViewing({ question: undefined });
  }, [top?.rel, top?.question]);

  const harderDialog = harder && groups.length > 0 && (
    <HarderQuestion
      groups={groups}
      trackOf={trackOfCard}
      onAsk={onAsk}
      onClose={() => setHarder(false)}
      onDone={() => {
        setHarder(false);
        void load();
      }}
    />
  );
  if (repairing)
    return (
      <div className={wrap} style={{ maxWidth: 760, margin: "0 auto" }}>
        <RepairCard
          key={repairing.id}
          card={repairing}
          before={repairs[repairing.id]}
          track={trackOfCard(repairing)}
          onAsk={onAsk}
          onOpen={onOpen}
          onKeep={(r) => void repaired(repairing, r)}
          onLater={() => setRepairing(null)}
          onGone={() => {
            if (deck) setDeck(deck.filter((t, i) => i < at || t.card.id !== repairing.id));
            setRepairing(null);
            void load();
          }}
        />
      </div>
    );

  if (deck) {
    const turn = deck[at];
    const done = deck.filter((t) => t.grade).length;
    if (!turn) {
      const missed = new Set(deck.filter((t) => t.grade === "again" && t.before?.missed !== today()).map((t) => t.card.id)).size;
      return (
        <div className={`${wrap} center-col`}>
          <CheckCircle2 size={44} color="var(--good)" />
          <h2>Session done</h2>
          <p className="saved">{done} {done === 1 ? "answer" : "answers"} recorded. Cards you knew come back later; ones you missed come back sooner.</p>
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
          {groups.length > 0 && !missed && (
            <p>
              {groups[0].length} cards from one topic are easy for you now.{" "}
              <button className="linkish" onClick={() => setHarder(true)}>
                Put them into one harder question
              </button>
            </p>
          )}
          {harderDialog}
          <div className="fc-done">
            {canBack && (
              <button className="btn" onClick={back}>
                <ChevronLeft size={15} /> Last card
              </button>
            )}
            <button className="btn primary" onClick={() => setDeck(null)}>
              Back to Practice
            </button>
          </div>
        </div>
      );
    }
    const c = turn.card;
    const stands = turn.grade ? turn.before : reviews[c.id];
    const t = trackOfCard(c);
    const stand = upgrades.find((u) => u.ready && u.rel === c.rel);
    const covers = stand ? everyCard.filter((x) => stand.from.includes(x.id)) : [];
    return (
      <div className={wrap} style={{ maxWidth: 760, margin: "0 auto", ["--track" as string]: t?.colour }}>
        <div className="review-top">
          <span className="dot" style={{ background: t?.colour }} /> {t?.name}
          <span className="spacer" />
          <span className="saved">
            Card {at + 1} of {deck.length} · {done} answered
          </span>
          <button className="btn small ghost" onClick={() => setDeck(null)}>
            End session
          </button>
        </div>
        <div className={`flashcard fc-${way}`} key={at}>
          <div className="fc-label">{HARDER.test(c.rel) ? "Harder question" : "Question"}</div>
          <Md text={c.question} />
          {shown ? (
            <div className="fc-answer">
              <div className="fc-sep" />
              <div className="fc-label">Answer</div>
              <Md text={c.answer} />
              <MyLink r={repairs[c.id]} />
              {covers.length > 0 && (
                <details className="fc-covers">
                  <summary>
                    <Layers2 size={14} /> Did your answer have all of these in it?
                  </summary>
                  {covers.map((x) => (
                    <div key={x.id}>
                      <Md text={x.question} />
                      <Md text={x.answer} />
                    </div>
                  ))}
                </details>
              )}
            </div>
          ) : (
            <button className="btn primary fc-reveal" onClick={() => setShown(true)}>
              Show answer <span className="kbd">Space</span>
            </button>
          )}
        </div>
        {shown && (
          <div className="grade-row">
            {GRADES.map((g, i) => (
              <button key={g} className={`btn grade grade-${g} ${turn.grade === g ? "on" : ""}`} aria-pressed={turn.grade === g} onClick={() => void answer(g)}>
                <b>{g.charAt(0).toUpperCase() + g.slice(1)}</b>
                <small>
                  {preview(stands, g)} · {i + 1}
                </small>
              </button>
            ))}
          </div>
        )}
        <div className="fc-steps">
          <button className="btn" onClick={back} disabled={!canBack} title="The card before (left arrow)">
            <ChevronLeft size={15} /> Back
          </button>
          <span className="saved">{turn.grade ? "You can change your answer" : canNext ? "Next skips this card for now" : ""}</span>
          <button className="btn" onClick={forward} disabled={!canNext} title={turn.grade ? "The next card (right arrow)" : "Skip for now; this card comes back at the end (right arrow)"}>
            Next <ChevronRight size={15} />
          </button>
        </div>
        {keepsMissing(stands) && (
          <p className="fc-hard">
            You have missed this card {stands!.lapses} times, so it comes back more often until you know it.
            {stands!.lapses >= STUCK && (
              <>
                {" "}
                <button className="linkish" onClick={() => setRepairing(c)}>
                  Repair it
                </button>
              </>
            )}
          </p>
        )}
        <div className="review-foot">
          <button className="btn small ghost" onClick={() => onOpen(c.rel)}>
            <FileText size={14} /> {c.rel.split("/").pop()} line {c.line}
          </button>
          <button className="btn small ghost" onClick={() => { openBoard(); onAsk(`I'm practising this question from ${c.rel}: "${c.question.replace(/\s+/g, " ")}". Explain the answer step by step and cite the source pages.${SOLVE_ON_BOARD}`, t); }}>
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
      <CareRows stuck={stuck} easy={groups.reduce((n, g) => n + g.length, 0)} writing={upgrades.filter((u) => !u.ready && everyCard.some((c) => u.from.includes(c.id))).length} onRepair={() => setRepairing(stuck[0])} onHarder={() => setHarder(true)} />
      {harderDialog}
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
        days or weeks, and cards you miss come back the same day. A card you miss three times in a row needs some minutes with the idea, and cards
        you know by heart can become one harder question.
      </p>
    </div>
  );
}
