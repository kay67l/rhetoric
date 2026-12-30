import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bot, CalendarPlus, Check, FileText, Pencil, Plus, Shuffle, Timer, X } from "lucide-react";
import type { Track } from "../api";
import { buddySay } from "../buddy";
import { emptyPlan, loadPlans, readiness, savePlan, sortPapersPrompt, startWith, writePlanNote, type ExamPlan, type Readiness, type TopicState } from "../exams";
import { LEVEL, LEVEL_WHY } from "../rating";
import { freeTime, suggest, type DraftItem } from "../planner";
import { loadQuizzes, type Quiz } from "../mistakes";
import { mockScore, openQuiz, startQuiz } from "../quizRun";
import { isMock } from "../mistakes";
import { addDays, daysUntil, newId, today, type ScheduleItem } from "../study";
import { offerMock } from "./MockExam";
import type { PracticeIntent } from "./PracticeTabs";

interface Props {
  exam: ScheduleItem;
  track?: Track;
  tracks: Track[];
  saved: ScheduleItem[];
  vaultPath: string;
  refreshKey: number;
  onAsk: (prompt: string, track?: Track) => void;
  onPractice: (id: string, intent: Omit<PracticeIntent, "n">) => void;
  onOpen: (rel: string) => void;
  onEdit: () => void;
  onBack: () => void;
}

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** One exam: which topics are worth the most work, and the reader's own plan. */
export default function ExamView({ exam, track, tracks, saved, vaultPath, refreshKey, onAsk, onPractice, onOpen, onEdit, onBack }: Props) {
  const [state, setState] = useState<Readiness | null>(null);
  const [plan, setPlan] = useState<ExamPlan | null>(null);
  const [mocks, setMocks] = useState<Quiz[]>([]);
  useEffect(() => {
    let alive = true;
    if (track) void loadQuizzes(track).then((q) => alive && setMocks(q.filter((z) => isMock(z.title) && z.questions.length)));
    return () => {
      alive = false;
    };
  }, [track, refreshKey]);
  useEffect(() => {
    let alive = true;
    void loadPlans().then((p) => alive && setPlan(p[exam.id] ?? emptyPlan()));
    return () => {
      alive = false;
    };
  }, [exam.id]);
  useEffect(() => {
    let alive = true;
    if (track) void readiness(track, tracks).then((r) => alive && setState(r));
    else setState(null);
    return () => {
      alive = false;
    };
  }, [track, tracks, refreshKey]);

  const top = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    top.current?.closest(".content")?.scrollTo(0, 0);
  }, [exam.id]);

  const n = daysUntil(exam.date);
  const skip = plan?.skip ?? [];
  const inExam = useMemo(() => (state?.topics ?? []).filter((x) => !skip.includes(x.topic)), [state, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = (state?.topics ?? []).filter((x) => skip.includes(x.topic));
  const first = startWith(inExam);
  const mixable = inExam.filter((x) => x.questions && x.level !== "strong").slice(0, 4);
  const setSkip = (topic: string, out: boolean) => {
    if (!plan) return;
    const next = { ...plan, skip: out ? [...skip, topic] : skip.filter((s) => s !== topic) };
    setPlan(next);
    void savePlan(exam.id, next);
  };

  return (
    <div ref={top} className="page-wrap exam-page" style={{ ["--track" as string]: track?.colour }}>
      <button className="btn small ghost" style={{ marginLeft: -8 }} onClick={onBack}>
        <ArrowLeft size={14} /> Schedule
      </button>
      <div className="hero wraps">
        <div>
          <h1>{exam.title || track?.name || "Exam"}</h1>
          <p>
            {n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 0 ? `In ${n} days` : "Over"}, {day(exam.date)}
            {exam.start ? ` at ${exam.start}` : ""}
            {exam.title && track ? `, ${track.name}` : ""}
          </p>
        </div>
        <div className="spacer" />
        <button className="btn small" onClick={onEdit}>
          <Pencil size={13} /> Edit
        </button>
      </div>

      {!track && (
        <div className="card static">
          <p style={{ margin: 0 }}>
            Choose the Track this exam is about, and Rhetoric shows which topics need work.{" "}
            <button className="linkish" onClick={onEdit}>
              Choose it
            </button>
          </p>
        </div>
      )}

      {track && state && (
        <section>
          <div className="skills-head wraps">
            <h3 style={{ margin: 0 }}>How ready you are</h3>
            <div className="spacer" />
            {state.files.length > 0 && (
              <button
                className={`btn small ${state.sorted ? "ghost" : ""}`}
                onClick={() => void sortPapersPrompt(vaultPath, track, state.files, state.topics.filter((x) => x.banks.length).map((x) => x.topic)).then((p) => onAsk(p, track))}
                title="The agent reads your past papers and notes which topic each question is about"
              >
                <Bot size={13} /> {state.sorted ? "Sort the past papers again" : `Sort my ${plural(state.files.length, "past paper")} by topic`}
              </button>
            )}
            <button className="btn small primary" disabled={!mixable.length} onClick={() => onPractice(track.id, { tab: "quiz", start: true, mix: mixable.flatMap((x) => x.banks.map((b) => b.rel)) })} title="A quiz with questions from your weakest topics, mixed">
              <Shuffle size={13} /> Practise the weakest
            </button>
          </div>
          {state.topics.length === 0 ? (
            <p className="saved">No topics yet. They come from the question banks in this Track's questions folder{state.files.length ? ", or from your past papers once they are sorted" : ""}.</p>
          ) : (
            <>
              <p className="exam-first">
                {first.length ? (
                  <>
                    Start with <b>{first.map((x) => x.topic).join(" and ")}</b>.{" "}
                    {state.sorted ? `That would bring you the most marks, going by ${plural(state.sorted, "past paper")}.` : `This goes by your questions, quizzes and mistakes.${state.files.length ? " Sort your past papers to see what comes up most." : ""}`}
                  </>
                ) : (
                  "Every topic is strong. Keep it that way with a mixed quiz now and then."
                )}
              </p>
              <div className="list exam-topics">
                {inExam.map((x) => (
                  <Topic key={x.topic} x={x} papers={state.sorted} of={state.byMarks ? "the marks" : "the questions"} onPractise={() => (x.questions ? onPractice(track.id, { tab: "quiz", start: true, mix: x.banks.map((b) => b.rel) }) : startQuiz({ track, n: 5, topic: x.topic }))} onOut={() => setSkip(x.topic, true)} />
                ))}
              </div>
              {left.length > 0 && (
                <p className="saved">
                  Not in this exam:{" "}
                  {left.map((x) => (
                    <button key={x.topic} className="chip topic-chip" onClick={() => setSkip(x.topic, false)} title="Put it back">
                      {x.topic} <Plus size={11} />
                    </button>
                  ))}
                </p>
              )}
              {state.files.length === 0 && <p className="saved">Put past papers in this Track's past-questions folder, and Rhetoric can show which topics come up most.</p>}
            </>
          )}
        </section>
      )}

      {track && (
        <section>
          <div className="skills-head wraps">
            <h3 style={{ margin: 0 }}>Mock exams</h3>
            <div className="spacer" />
            <button className={`btn small ${mocks.length ? "" : "primary"}`} onClick={() => offerMock({ track, exam })}>
              <Timer size={13} /> Sit a mock exam
            </button>
          </div>
          {mocks.length ? (
            <div className="list" style={{ marginTop: 10 }}>
              {mocks.slice(0, 6).map((z) => {
                const marked = z.questions.some((q) => q.verdict);
                const { got, of } = mockScore(z.questions);
                return (
                  <button
                    key={z.rel}
                    className="list-row"
                    onClick={() => {
                      openQuiz(z, track.id);
                      onPractice(track.id, { tab: "quiz" });
                    }}
                  >
                    <span style={{ flex: 1 }}>{z.date ? day(z.date) : z.title}</span>
                    <small className="saved">{z.minutes ? `${z.minutes} minutes` : ""}</small>
                    <span className="badge">{marked ? `${Math.round((100 * got) / Math.max(1, of))}%` : z.questions.some((q) => q.mine) ? "not marked" : "not sat yet"}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="saved">A paper made from your past papers, against the clock, with your notes and the agent closed. The agent marks it afterwards.</p>
          )}
        </section>
      )}

      {plan && <Plan key={exam.id} exam={exam} track={track} plan={plan} days={n} state={state} saved={saved} onOpen={onOpen} onPlan={(p) => (setPlan(p), savePlan(exam.id, p))} onDraft={onBack} />}
    </div>
  );
}

function Topic({ x, papers, of, onPractise, onOut }: { x: TopicState; papers: number; of: string; onPractise: () => void; onOut: () => void }) {
  const facts = [
    papers > 0 && (x.papers ? `in ${x.papers} of ${papers} papers, ${Math.max(1, Math.round(x.share * 100))}% of ${of}` : "not in your past papers"),
    x.questions ? `${x.tried} of ${x.questions} questions tried` : "no questions yet",
    x.quiz > 0 && `${plural(x.quiz, "quiz answer")}`,
    x.mistakes > 0 && plural(x.mistakes, "mistake"),
  ].filter(Boolean);
  return (
    <div className="list-row exam-topic" style={{ cursor: "default" }}>
      <div className="exam-topic-name">
        <b>{x.topic}</b>
        <small>{facts.join(" · ")}</small>
      </div>
      <span className={`exam-level ${x.level}`} title={LEVEL_WHY[x.level]}>
        <span className="progress">
          <i style={{ width: `${Math.round(x.strength * 100)}%` }} />
        </span>
        {LEVEL[x.level]}
      </span>
      <button className="btn small" onClick={onPractise} title={x.questions ? "" : "The agent writes a short quiz on it"}>
        {x.questions ? "Practise" : "Quiz me"}
      </button>
      <button className="icon-btn" onClick={onOut} title="Not in this exam">
        <X size={13} />
      </button>
    </div>
  );
}

/* ---------- the plan ---------- */

const WAYS: { what: string; why: string }[] = [
  { what: "Past papers", why: "For example: the questions look like the real ones" },
  { what: "A mock exam", why: "For example: I always run out of time" },
  { what: "Question banks", why: "For example: I keep mixing up two methods" },
  { what: "Flashcards", why: "For example: there are definitions to know by heart" },
  { what: "My notes", why: "For example: the lecturer stressed things that aren't in the book" },
  { what: "The textbook", why: "For example: I never understood chapter 3" },
  { what: "Explaining it aloud", why: "For example: the exam asks why, not only how" },
  { what: "A friend or the lecturer", why: "For example: I'm stuck on one kind of question" },
];

function Plan({ exam, track, plan, days, state, saved, onOpen, onPlan, onDraft }: { exam: ScheduleItem; track?: Track; plan: ExamPlan; days: number; state: Readiness | null; saved: ScheduleItem[]; onOpen: (rel: string) => void; onPlan: (p: ExamPlan) => Promise<void>; onDraft: () => void }) {
  const [p, setP] = useState(plan);
  const [open, setOpen] = useState(!plan.made);
  const [other, setOther] = useState("");
  const over = days < 0;
  const dates = Array.from({ length: Math.min(21, Math.max(0, days) + 1) }, (_, i) => addDays(today(), i));
  const lines = p.expect.length ? p.expect : [""];
  const setLine = (i: number, v: string) => setP({ ...p, expect: lines.map((x, k) => (k === i ? v : x)) });
  const has = (what: string) => p.use.some((u) => u.what === what);
  const toggle = (what: string) => setP({ ...p, use: has(what) ? p.use.filter((u) => u.what !== what) : [...p.use, { what, why: "" }] });
  const setUse = (what: string, c: Partial<ExamPlan["use"][number]>) => setP({ ...p, use: p.use.map((u) => (u.what === what ? { ...u, ...c } : u)) });
  const ideas = (state?.topics ?? []).filter((x) => x.papers > 0 && !plan.skip.includes(x.topic) && !p.expect.some((l) => l.toLowerCase().includes(x.topic.toLowerCase()))).sort((a, b) => b.share - a.share).slice(0, 5);
  const good = p.expect.some((x) => x.trim()) && p.use.length > 0;
  const dated = p.use.filter((u) => u.date);

  const save = async () => {
    const next: ExamPlan = { ...p, skip: plan.skip, expect: p.expect.map((x) => x.trim()).filter(Boolean), made: today() };
    setP(next);
    await onPlan(next);
    await writePlanNote(exam, track, next);
    setOpen(false);
    return next;
  };
  const schedule = async () => {
    const next = await save();
    const items: DraftItem[] = [];
    for (const u of next.use)
      if (u.date) items.push({ id: newId(), title: `${track?.name ?? exam.title}: ${u.what.toLowerCase()}`, kind: "study", track: track?.id, date: u.date, ...freeTime(u.date, [...saved, ...items]), on: true, why: u.why.trim() || `for ${exam.title || "the exam"}` });
    suggest(items, saved);
    buddySay("Check the times, then add them.", "happy", 8000);
    onDraft();
  };

  if (!open)
    return (
      <section>
        <div className="skills-head wraps">
          <h3 style={{ margin: 0 }}>Your plan</h3>
          <div className="spacer" />
          <button className="btn small ghost" onClick={() => void writePlanNote(exam, track, p).then(onOpen)}>
            <FileText size={13} /> Open as a note
          </button>
          <button className="btn small" onClick={() => setOpen(true)}>
            <Pencil size={13} /> Change it
          </button>
        </div>
        <div className="card static exam-plan">
          <div className="fc-label">I think these will come</div>
          <ul>{p.expect.map((x, i) => <li key={i}>{x}</li>)}</ul>
          <div className="fc-label">I study with</div>
          <ul>
            {p.use.map((u) => (
              <li key={u.what}>
                <b>{u.what}</b>
                {u.date && `, ${day(u.date)}`}
                {u.why && `: ${u.why}`}
              </li>
            ))}
          </ul>
        </div>
      </section>
    );

  return (
    <section>
      <div className="skills-head">
        <h3 style={{ margin: 0 }}>{over ? "Your plan" : "Plan it"}</h3>
      </div>
      <div className="card static exam-plan">
        <p className="saved">Students who thought about what an exam would ask, and why each thing they studied with would help, did better than students who just started.{days > 10 ? " About a week before is a good time for it." : ""}</p>
        <div className="fc-label">1. What do you think will come?</div>
        {lines.map((x, i) => (
          <input
            key={i}
            className="exam-line"
            aria-label={`Question or topic ${i + 1}`}
            value={x}
            placeholder={i ? "Another one" : "For example: a proof about limits, 15 marks"}
            onChange={(e) => setLine(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !x.trim() || i !== lines.length - 1) return;
              e.preventDefault();
              setP({ ...p, expect: [...lines, ""] });
            }}
            autoFocus={i > 0 && i === lines.length - 1 && !x}
          />
        ))}
        <div className="topic-picks">
          {lines[lines.length - 1].trim() && lines.length < 10 && (
            <button className="btn small ghost" onClick={() => setP({ ...p, expect: [...lines, ""] })}>
              <Plus size={13} /> Another
            </button>
          )}
          {ideas.length > 0 && <span className="saved">Often in your past papers:</span>}
          {ideas.map((x) => (
            <button key={x.topic} className="chip topic-chip" onClick={() => setP({ ...p, expect: [...p.expect.filter((l) => l.trim()), x.topic] })}>
              <Plus size={11} /> {x.topic}
            </button>
          ))}
        </div>

        <div className="fc-label">2. What will you study with?</div>
        <div className="topic-picks">
          {[...WAYS.map((w) => w.what), ...p.use.map((u) => u.what).filter((w) => !WAYS.some((x) => x.what === w))].map((w) => (
            <label key={w} className="topic-pick">
              <input type="checkbox" checked={has(w)} onChange={() => toggle(w)} />
              {w}
            </label>
          ))}
          <form
            className="exam-other"
            onSubmit={(e) => {
              e.preventDefault();
              if (other.trim() && !has(other.trim())) toggle(other.trim());
              setOther("");
            }}
          >
            <input className="exam-line" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Something else" aria-label="Something else" />
          </form>
        </div>

        {p.use.length > 0 && <div className="fc-label">3. Why will it help, and when?</div>}
        {p.use.map((u) => (
          <div key={u.what} className="exam-use">
            <b>{u.what}</b>
            <input className="exam-line" aria-label={`Why ${u.what}`} value={u.why} onChange={(e) => setUse(u.what, { why: e.target.value })} placeholder={WAYS.find((w) => w.what === u.what)?.why ?? "Why it will help"} />
            <select aria-label={`When ${u.what}`} value={u.date ?? ""} onChange={(e) => setUse(u.what, { date: e.target.value || undefined })}>
              <option value="">No day yet</option>
              {u.date && !dates.includes(u.date) && <option value={u.date}>{day(u.date)}</option>}
              {dates.map((d, i) => (
                <option key={d} value={d}>
                  {i === 0 ? "Today" : i === 1 ? "Tomorrow" : day(d)}
                </option>
              ))}
            </select>
          </div>
        ))}
        <div className="row-end">
          {!good && <span className="saved">Write one thing you expect and pick one thing to study with.</span>}
          <button className="btn" disabled={!good} onClick={() => void save()}>
            <Check size={14} /> Save the plan
          </button>
          <button className="btn primary" disabled={!good || !dated.length} onClick={() => void schedule()} title={dated.length ? "You check the times before anything is added" : "Pick a day for at least one of them"}>
            <CalendarPlus size={14} /> Save and add to my schedule
          </button>
        </div>
      </div>
    </section>
  );
}
