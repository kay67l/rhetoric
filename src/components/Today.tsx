import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckCircle2, Circle, FolderPlus, Plus, FileText, GraduationCap, Layers, Sparkles, Target } from "lucide-react";
import { api, type Card, type FileRef, type Track, type VaultInfo } from "../api";
import { daysUntil, isDue, isNew, loadReviews, loadSchedule, saveSchedule, today, type Reviews, type ScheduleItem } from "../study";
import { countStatuses, loadBanks, realQuestions, type BankQuestion } from "../banks";
import { greeting } from "../greet";
import { useDraft } from "../planner";
import { loadPlans, wantsPlan, type ExamPlan } from "../exams";
import { openCheckIn } from "./CheckIn";
import Balance from "./Balance";
import Count from "./Count";
import PlanDraft from "./PlanDraft";

interface Props {
  vault: VaultInfo;
  refreshKey: number;
  onTrack: (id: string) => void;
  onOpen: (rel: string) => void;
  onPractice: () => void;
  onSchedule: () => void;
  onExam: (exam: ScheduleItem) => void;
  onNewTrack: () => void;
  onAsk: (prompt: string) => void;
}

interface SkillStat {
  total: number;
  learning: number;
  done: number;
}

/** Tracks grouped by their parent folder (e.g. one group per semester). */
export function groupTracks(tracks: Track[]) {
  const groups = new Map<string, Track[]>();
  for (const t of tracks) groups.set(t.group, [...(groups.get(t.group) ?? []), t]);
  return [...groups.entries()];
}

export const groupLabel = (g: string) => (g ? g.split("/").pop()!.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "");

export default function Today({ vault, refreshKey, onTrack, onOpen, onPractice, onSchedule, onExam, onNewTrack, onAsk }: Props) {
  const draft = useDraft();
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [reviews, setReviews] = useState<Reviews>({});
  const [skills, setSkills] = useState<Record<string, SkillStat>>({});
  const [recent, setRecent] = useState<FileRef[]>([]);
  const [bankQs, setBankQs] = useState<BankQuestion[]>([]);
  const [plans, setPlans] = useState<Record<string, ExamPlan>>({});

  useEffect(() => {
    loadSchedule().then(setItems);
    loadPlans().then(setPlans);
    loadReviews().then(setReviews);
    Promise.all(vault.tracks.map(loadBanks)).then((b) => setBankQs(b.flat().flatMap(realQuestions)));
    api.recent("", 8).then(setRecent).catch(() => setRecent([]));
    api.cards(vault.tracks.map((t) => t.rel)).then(setCards).catch(() => setCards([]));
    Promise.all(
      vault.tracks.map(async (t) => {
        const qs = (await loadBanks(t).catch(() => [])).flatMap(realQuestions);
        if (!qs.length) return null;
        const c = countStatuses(qs);
        return [t.id, { total: qs.length, learning: c.solved + c.attempted + c.review, done: c.mastered }] as const;
      }),
    ).then((r) => setSkills(Object.fromEntries(r.filter(Boolean) as [string, SkillStat][])));
  }, [vault, refreshKey]);

  const day = today();
  const todays = items.filter((i) => i.date === day).sort((a, b) => (a.start ?? "99").localeCompare(b.start ?? "99"));
  const exams = items.filter((i) => i.kind === "exam" && daysUntil(i.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const due = useMemo(() => cards.filter((c) => isDue(c, reviews) && !isNew(c, reviews)).length, [cards, reviews]);
  const fresh = useMemo(() => cards.filter((c) => isNew(c, reviews)).length, [cards, reviews]);
  const trackById = (id?: string) => vault.tracks.find((t) => t.id === id);

  const toggle = async (it: ScheduleItem) => {
    const next = items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x));
    setItems(next);
    await saveSchedule(next);
  };

  const dateText = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="page-wrap" style={{ maxWidth: 1080 }}>
      <div className="hero">
        <div>
          <h1>{greeting()}</h1>
          <p>
            {dateText} · {vault.tracks.length} tracks in {vault.name}
          </p>
        </div>
        <div className="spacer" />
        {vault.tracks.length > 0 && !draft && (
          <button className="btn" onClick={openCheckIn}>
            <Sparkles size={15} /> Plan my day
          </button>
        )}
      </div>

      {draft?.day && (
        <PlanDraft
          tracks={vault.tracks}
          vaultPath={vault.path}
          saved={items}
          onAsk={onAsk}
          onAdd={(more) => {
            const next = [...items, ...more];
            setItems(next);
            void saveSchedule(next);
          }}
        />
      )}

      {vault.tracks.length === 0 && (
        <div className="card static start-here">
          <h3>
            <FolderPlus size={16} color="var(--accent)" /> Start here
          </h3>
          <ol>
            <li>
              <b>Make a Track</b> for each course you take, like "MATH 140 Algebra". Rhetoric makes its folders for you.
            </li>
            <li>
              <b>Add your books and PDFs</b> with the "Add books &amp; PDFs" button on the Track page.
            </li>
            <li>
              <b>Ask the agent</b> to read them, write notes, and make flashcards and quizzes in <code>questions/</code>.
            </li>
          </ol>
          <button className="btn primary" style={{ alignSelf: "flex-start" }} onClick={onNewTrack}>
            <Plus size={15} /> Create your first Track
          </button>
        </div>
      )}

      <div className="today-grid">
        <div className="card static">
          <h3>
            <CalendarDays size={16} color="var(--accent)" /> Today's plan
          </h3>
          {todays.length === 0 && <p>Nothing planned today. Press Plan my day and Rhetoric suggests a few sessions.</p>}
          {todays.map((it) => {
            const t = trackById(it.track);
            return (
              <button key={it.id} className={`plan-row ${it.done ? "done" : ""}`} onClick={() => void toggle(it)}>
                {it.done ? <CheckCircle2 size={16} color="var(--good)" /> : <Circle size={16} color={t?.colour ?? "var(--muted)"} />}
                <span>{it.title || t?.name || "Untitled"}</span>
                <small>{it.start ? `${it.start}${it.end ? `–${it.end}` : ""}` : it.kind}</small>
              </button>
            );
          })}
          <button className="btn small" style={{ alignSelf: "flex-start", marginTop: 4 }} onClick={onSchedule}>
            Open schedule
          </button>
        </div>

        <div className="card static">
          <h3>
            <Layers size={16} color="var(--accent)" /> Practice
          </h3>
          {bankQs.length > 0 ? (
            (() => {
              const c = countStatuses(bankQs);
              return (
                <>
                  <div className="big-num"><Count n={c.unsolved + c.review + c.attempted} /></div>
                  <p>
                    open questions in your banks: {c.unsolved} unsolved, {c.attempted} attempted, {c.review} to review. {c.mastered} of {bankQs.length} mastered.
                    {cards.length > 0 && ` Plus ${due + Math.min(fresh, 20)} flashcards due.`}
                  </p>
                </>
              );
            })()
          ) : (
            <>
              <div className="big-num"><Count n={due + Math.min(fresh, 20)} /></div>
              <p>
                {due} cards due and {fresh} new across {cards.length} cards.
              </p>
            </>
          )}
          <button className="btn small primary" style={{ alignSelf: "flex-start", marginTop: 4 }} onClick={onPractice}>
            Start reviewing
          </button>
        </div>

        <div className="card static">
          <h3>
            <GraduationCap size={16} color="var(--accent)" /> Exams
          </h3>
          {exams.length === 0 && <p>No exams added. Add them in Schedule to see a countdown.</p>}
          {exams.slice(0, 4).map((e) => {
            const n = daysUntil(e.date);
            const t = trackById(e.track);
            return (
              <button key={e.id} className="plan-row" onClick={() => onExam(e)} title="How ready you are, and your plan">
                <span className="dot" style={{ background: t?.colour ?? "var(--accent)" }} />
                <span>{e.title || t?.name}</span>
                {wantsPlan(n, plans[e.id]) && <em>Plan it</em>}
                <small>{n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}</small>
              </button>
            );
          })}
        </div>
      </div>

      <Balance refreshKey={refreshKey} onPractice={onPractice} />

      {groupTracks(vault.tracks).map(([g, list]) => (
        <div key={g}>
          <div className="section-title">{g ? groupLabel(g) : "Tracks"}</div>
          <div className="grid">
            {list.map((t) => {
              const s = skills[t.id];
              return (
                <button key={t.id} className="card" onClick={() => onTrack(t.id)} style={{ borderTop: `3px solid ${t.colour}` }}>
                  <h3>{t.name}</h3>
                  <p>
                    {[t.sources && "sources", t.wiki && "wiki", t.notes && "notes", t.practice && "practice"].filter(Boolean).join(" · ") || "plain folder"}
                  </p>
                  {s && s.total > 0 && (
                    <>
                      <div className="progress">
                        <i style={{ width: `${(100 * s.done) / s.total}%`, background: t.colour }} />
                        <i style={{ width: `${(100 * s.learning) / s.total}%`, background: t.colour, opacity: 0.4 }} />
                      </div>
                      <p>
                        <Target size={11} /> {s.done} of {s.total} questions mastered
                      </p>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="section-title">Recently changed</div>
      <div className="list">
        {recent.length === 0 && <div className="empty">Nothing yet.</div>}
        {recent.map((r) => (
          <button key={r.rel} className="list-row" onClick={() => onOpen(r.rel)}>
            <FileText size={15} color="var(--muted)" />
            <span>{r.title}</span>
            <span className="meta">{r.rel.split("/").slice(0, -1).join(" / ")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
