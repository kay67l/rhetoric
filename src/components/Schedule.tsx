import { useCallback, useEffect, useMemo, useState } from "react";
import { Bot, ChevronLeft, ChevronRight, GraduationCap, Plus, Trash2 } from "lucide-react";
import type { Track } from "../api";
import { buddySay } from "../buddy";
import { askForDraft, planPrompt, useDraft, type Wish } from "../planner";
import { addDays, daysUntil, loadSchedule, newId, saveSchedule, today, type ScheduleItem } from "../study";
import { loadPlans, wantsPlan, type ExamPlan } from "../exams";
import ExamView from "./ExamView";
import PlanDraft, { PlanQuestions } from "./PlanDraft";
import type { PracticeIntent } from "./PracticeTabs";

interface Props {
  tracks: Track[];
  vaultPath: string;
  refreshKey: number;
  onAsk: (prompt: string, track?: Track) => void;
  /** The exam that is open, by its id on the schedule. */
  exam: string | null;
  onExam: (exam: ScheduleItem | null) => void;
  onPractice: (id: string, intent: Omit<PracticeIntent, "n">) => void;
  onOpen: (rel: string) => void;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function monday(day: string) {
  const d = new Date(`${day}T12:00:00`);
  const dow = (d.getDay() + 6) % 7;
  return addDays(day, -dow);
}

const fmt = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export default function Schedule({ tracks, vaultPath, refreshKey, onAsk, exam, onExam, onPractice, onOpen }: Props) {
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [week, setWeek] = useState(monday(today()));
  const [edit, setEdit] = useState<ScheduleItem | null>(null);

  useEffect(() => {
    loadSchedule().then(setItems);
  }, [refreshKey]);
  const [plans, setPlans] = useState<Record<string, ExamPlan>>({});
  useEffect(() => {
    void loadPlans().then(setPlans);
  }, [refreshKey, exam]);

  const persist = useCallback(async (next: ScheduleItem[]) => {
    setItems(next);
    await saveSchedule(next);
  }, []);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const exams = items.filter((i) => i.kind === "exam" && daysUntil(i.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const trackOf = (id?: string) => tracks.find((t) => t.id === id);

  const save = async (it: ScheduleItem) => {
    const exists = items.some((x) => x.id === it.id);
    await persist(exists ? items.map((x) => (x.id === it.id ? it : x)) : [...items, it]);
    setEdit(null);
  };

  const draft = useDraft();
  const [asking, setAsking] = useState(false);
  const plan = async (w: Wish) => {
    setAsking(false);
    const prompt = await planPrompt(vaultPath, tracks, w);
    await askForDraft(prompt);
    onAsk(prompt);
  };
  // Take in what was added, and offer to take it back.
  const add = async (more: ScheduleItem[]) => {
    const before = await loadSchedule();
    await persist([...before, ...more]);
    if (more[0]) setWeek(monday(more.map((m) => m.date).sort()[0]));
    buddySay(`Added ${more.length} to your schedule.`, "happy", 12_000, [{ label: "Undo", run: () => void loadSchedule().then((now) => persist(now.filter((x) => !more.some((m) => m.id === x.id)))) }]);
  };

  const shown = exam ? items.find((i) => i.id === exam) : undefined;

  return (
    <>
    {shown ? (
      <ExamView exam={shown} track={trackOf(shown.track)} tracks={tracks} saved={items} vaultPath={vaultPath} refreshKey={refreshKey} onAsk={onAsk} onPractice={onPractice} onOpen={onOpen} onEdit={() => setEdit(shown)} onBack={() => onExam(null)} />
    ) : (
    <div className="page-wrap" style={{ maxWidth: 1180 }}>
      <div className="hero wraps">
        <div>
          <h1>Schedule</h1>
          <p>
            Week of {fmt(days[0])} to {fmt(days[6])}
          </p>
        </div>
        <div className="spacer" />
        <button className="icon-btn" onClick={() => setWeek(addDays(week, -7))} title="Previous week">
          <ChevronLeft size={18} />
        </button>
        <button className="btn small" onClick={() => setWeek(monday(today()))}>
          This week
        </button>
        <button className="icon-btn" onClick={() => setWeek(addDays(week, 7))} title="Next week">
          <ChevronRight size={18} />
        </button>
        <button className="btn" onClick={() => setAsking((a) => !a)} disabled={draft?.stage === "writing"}>
          <Bot size={15} /> Draft it with the agent
        </button>
        <button className="btn primary" onClick={() => setEdit({ id: newId(), title: "", kind: "exam", date: today() })}>
          <GraduationCap size={15} /> Add exam
        </button>
      </div>

      {asking && draft?.stage !== "writing" && <PlanQuestions exam={exams[0] && daysUntil(exams[0].date)} onPlan={(w) => void plan(w)} onClose={() => setAsking(false)} />}
      <PlanDraft tracks={tracks} vaultPath={vaultPath} saved={items} onAsk={onAsk} onAdd={(m) => void add(m)} />

      {exams.length > 0 && (
        <div className="exam-strip">
          {exams.slice(0, 6).map((e) => {
            const t = trackOf(e.track);
            const n = daysUntil(e.date);
            return (
              <button key={e.id} className="exam-chip" onClick={() => onExam(e)} style={{ borderColor: t?.colour }} title="How ready you are, and your plan">
                <b>{n === 0 ? "Today" : n === 1 ? "Tomorrow" : `${n} days`}</b>
                <span>{e.title || t?.name}</span>
                <small>
                  {fmt(e.date)}
                  {wantsPlan(n, plans[e.id]) && <em>Plan it</em>}
                </small>
              </button>
            );
          })}
        </div>
      )}

      <div className="week">
        {days.map((d, i) => {
          const list = items.filter((x) => x.date === d).sort((a, b) => (a.start ?? "99").localeCompare(b.start ?? "99"));
          return (
            <div key={d} className={`day ${d === today() ? "is-today" : ""}`}>
              <div className="day-head">
                <span>{DAY_NAMES[i]}</span>
                <b>{fmt(d)}</b>
                <button className="icon-btn" title="Add" onClick={() => setEdit({ id: newId(), title: "", kind: "study", date: d, start: "09:00", end: "10:00" })}>
                  <Plus size={14} />
                </button>
              </div>
              {(draft?.stage === "ready" ? draft.items : []).filter((x) => x.on && x.date === d).map((it) => (
                <div key={it.id} className="block ghost" style={{ ["--c" as string]: trackOf(it.track)?.colour ?? "var(--accent)" }} title="In the draft, not on your schedule yet">
                  {it.start && (
                    <small>
                      {it.start}
                      {it.end ? `–${it.end}` : ""}
                    </small>
                  )}
                  <span>{it.title}</span>
                </div>
              ))}
              {list.map((it) => {
                const t = trackOf(it.track);
                return (
                  <button key={it.id} className={`block kind-${it.kind} ${it.done ? "done" : ""}`} style={{ ["--c" as string]: t?.colour ?? "var(--accent)" }} onClick={() => setEdit(it)}>
                    {it.start && (
                      <small>
                        {it.start}
                        {it.end ? `–${it.end}` : ""}
                      </small>
                    )}
                    <span>{it.title || t?.name || "Untitled"}</span>
                    {t && it.title && <small>{t.name}</small>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
    )}

      {edit && (
        <div className="overlay" onMouseDown={() => setEdit(null)}>
          <form
            className="dialog"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void save(edit);
            }}
          >
            <h2>{items.some((x) => x.id === edit.id) ? "Edit" : "Add"} {edit.kind === "exam" ? "exam" : "entry"}</h2>
            <div className="field">
              <label>Title</label>
              <input value={edit.title} autoFocus onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder={edit.kind === "exam" ? "Mid-semester exam" : "Revise chapter 3"} />
            </div>
            <div className="form-row">
              <div className="field">
                <label>Type</label>
                <select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as ScheduleItem["kind"] })}>
                  <option value="study">Study block</option>
                  <option value="exam">Exam</option>
                  <option value="class">Class</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="field">
                <label>Track</label>
                <select value={edit.track ?? ""} onChange={(e) => setEdit({ ...edit, track: e.target.value || undefined })}>
                  <option value="">None</option>
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="field">
                <label>Date</label>
                <input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} />
              </div>
              <div className="field">
                <label>Start</label>
                <input type="time" value={edit.start ?? ""} onChange={(e) => setEdit({ ...edit, start: e.target.value || undefined })} />
              </div>
              <div className="field">
                <label>End</label>
                <input type="time" value={edit.end ?? ""} onChange={(e) => setEdit({ ...edit, end: e.target.value || undefined })} />
              </div>
            </div>
            <label className="saved" style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={!!edit.done} onChange={(e) => setEdit({ ...edit, done: e.target.checked })} /> Done
            </label>
            <div className="row-end">
              {items.some((x) => x.id === edit.id) && (
                <button
                  type="button"
                  className="btn ghost"
                  style={{ marginRight: "auto", color: "var(--bad)" }}
                  onClick={async () => {
                    await persist(items.filter((x) => x.id !== edit.id));
                    setEdit(null);
                    if (exam === edit.id) onExam(null);
                  }}
                >
                  <Trash2 size={14} /> Delete
                </button>
              )}
              <button type="button" className="btn" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
