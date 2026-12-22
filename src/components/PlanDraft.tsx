import { useEffect, useState } from "react";
import { AlertTriangle, Bot, CalendarCheck, Check, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import type { Track } from "../api";
import { askForDraft, changePrompt, draftOnScreen, editDraft, problemOf, setDraft, useDraft, type Draft, type Wish } from "../planner";
import { addDays, newId, today, type ScheduleItem } from "../study";

/** A draft to check: change anything, untick what you don't want, then add it. */
export default function PlanDraft({ tracks, vaultPath, saved, onAsk, onAdd }: { tracks: Track[]; vaultPath: string; saved: ScheduleItem[]; onAsk: (p: string) => void; onAdd: (items: ScheduleItem[]) => void }) {
  const draft = useDraft();
  const [asking, setAsking] = useState(false);
  const [change, setChange] = useState("");
  const here = !!draft;
  useEffect(() => {
    if (!here) return;
    draftOnScreen(true);
    return () => draftOnScreen(false);
  }, [here]);
  if (!draft) return null;
  if (draft.stage === "writing") return <Waiting draft={draft} onAsk={onAsk} />;

  const { items } = draft;
  const chosen = items.filter((i) => i.on);
  const blocked = chosen.filter((i) => ["date", "time"].includes(problemOf(i, saved, items)?.kind ?? ""));
  const mins = chosen.reduce((n, i) => {
    if (!i.start || !i.end) return n;
    const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    return n + Math.max(0, m(i.end) - m(i.start));
  }, 0);
  const add = () => {
    onAdd(chosen.map(({ on: _on, why, ...it }) => ({ ...it, note: it.note ?? why })));
    setDraft(null);
  };
  const send = () => {
    if (!change.trim()) return;
    const prompt = changePrompt(vaultPath, items, change);
    void askForDraft(prompt, draft.day).then(() => onAsk(prompt));
    setAsking(false);
    setChange("");
  };
  let before = "";
  return (
    <div className="card static draft">
      <div className="draft-head">
        <CalendarCheck size={18} color="var(--accent)" />
        <div>
          <h3>{!draft.day ? "Your schedule draft" : draft.day === today() ? "A plan for today" : "A plan for tomorrow"}</h3>
          <p>Change anything you like. Nothing is on your schedule until you add it.</p>
        </div>
      </div>
      {items.length === 0 && <p>No sessions in it. Ask for changes, or add one yourself.</p>}
      <div className="draft-rows">
        {items.map((it, i) => {
          const p = problemOf(it, saved, items);
          const head = it.date !== before && !draft.day ? (before = it.date) || "none" : null;
          const t = tracks.find((x) => x.id === it.track);
          return (
            <div key={it.id} className="draft-group" style={{ animationDelay: `${Math.min(i, 14) * 0.035}s` }}>
              {head && <div className="draft-day">{it.date ? new Date(`${it.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) : "No day yet"}</div>}
              <div className={`draft-row ${it.on ? "" : "off"}`} style={{ ["--c" as string]: t?.colour ?? "var(--accent)" }}>
                <button className={`draft-tick ${it.on ? "on" : ""}`} onClick={() => editDraft(it.id, { on: !it.on })} title={it.on ? "Leave this one out" : "Include this one"}>
                  {it.on && <Check size={13} />}
                </button>
                <div className="draft-main">
                  <input className="draft-title" value={it.title} onChange={(e) => editDraft(it.id, { title: e.target.value })} aria-label="Title" />
                  <div className="draft-when">
                    {!draft.day && <input type="date" value={it.date} onChange={(e) => editDraft(it.id, { date: e.target.value, on: true })} aria-label="Date" />}
                    <input type="time" value={it.start ?? ""} onChange={(e) => editDraft(it.id, { start: e.target.value || undefined })} aria-label="Start" />
                    <span>to</span>
                    <input type="time" value={it.end ?? ""} onChange={(e) => editDraft(it.id, { end: e.target.value || undefined })} aria-label="End" />
                    <select value={it.track ?? ""} onChange={(e) => editDraft(it.id, { track: e.target.value || undefined })} aria-label="Track">
                      <option value="">No Track</option>
                      {tracks.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(p || it.why) && (
                    <small>
                      {p && (
                        <span className="draft-warn">
                          <AlertTriangle size={12} /> {p.text}
                        </span>
                      )}
                      {it.why}
                    </small>
                  )}
                </div>
                <button className="icon-btn" title="Remove" onClick={() => setDraft({ ...draft, items: items.filter((x) => x.id !== it.id) })}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {asking && (
        <form className="draft-ask" onSubmit={(e) => (e.preventDefault(), send())}>
          <input autoFocus value={change} onChange={(e) => setChange(e.target.value)} placeholder="Nothing on Friday, and more time for calculus" />
          <button className="btn primary" disabled={!change.trim()}>
            <Bot size={14} /> Send
          </button>
        </form>
      )}
      <div className="quiz-row">
        <button className="btn primary" disabled={!chosen.length || blocked.length > 0} onClick={add} title={blocked.length ? "Fix the marked rows first" : ""}>
          <Plus size={15} /> Add {chosen.length} to my schedule
        </button>
        <button className="btn" onClick={() => setAsking((a) => !a)}>
          <Bot size={14} /> Ask for changes
        </button>
        <button className="btn ghost" onClick={() => setDraft({ ...draft, items: [...items, { id: newId(), title: "Study", kind: "study", date: draft.day ?? items[items.length - 1]?.date ?? today(), start: "18:00", end: "19:00", on: true }] })}>
          Add a row
        </button>
        <span className="spacer" />
        {mins > 0 && <span className="saved">{mins >= 60 ? `${Math.round((mins / 60) * 10) / 10} hours` : `${mins} minutes`} in all</span>}
        <button className="btn ghost" onClick={() => setDraft(null)}>
          Discard
        </button>
      </div>
    </div>
  );
}

function Waiting({ draft, onAsk }: { draft: Draft; onAsk: (p: string) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - draft.since) / 1000));
  return (
    <div className="card static draft draft-wait">
      <Loader2 size={20} className="spin" color="var(--accent)" />
      <div>
        <h3>The agent is drafting your schedule</h3>
        <p>
          It reads your roadmaps and exams first. The draft shows here for you to check. {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
          {s > 90 && (
            <>
              {" "}
              Taking a while? The agent on the right may be asking you something.{" "}
              {draft.prompt && (
                <button className="linkish" onClick={() => (setDraft({ ...draft, since: Date.now() }), onAsk(draft.prompt!))}>
                  Ask again
                </button>
              )}
            </>
          )}
        </p>
      </div>
      <span className="spacer" />
      <button className="btn small ghost" onClick={() => setDraft(draft.items.length ? { ...draft, stage: "ready" } : null)}>
        Cancel
      </button>
    </div>
  );
}

function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="ask-row">
      <span>{label}</span>
      <div className="pills">
        {options.map(([v, text]) => (
          <button key={String(v)} type="button" className={v === value ? "on" : ""} onClick={() => onPick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WISH = "rhetoric.planWish";

/** The questions before the agent plans. The answers are remembered for next time. */
export function PlanQuestions({ exam, onPlan, onClose }: { exam?: number; onPlan: (w: Wish) => void; onClose: () => void }) {
  const [w, setW] = useState<Wish>(() => ({ days: 7, hours: 2, when: "any", rest: [], ...(JSON.parse(localStorage.getItem(WISH) ?? "{}") as Partial<Wish>), note: "" }));
  const toExam = exam && exam > 1 && exam <= 42 && ![7, 14].includes(exam) ? exam : null;
  const set = (p: Partial<Wish>) => setW((old) => ({ ...old, ...p }));
  return (
    <form
      className="card static ask-card"
      onSubmit={(e) => {
        e.preventDefault();
        localStorage.setItem(WISH, JSON.stringify({ ...w, days: w.days === toExam ? 14 : w.days, note: undefined }));
        onPlan(w);
      }}
    >
      <h3>
        <Sparkles size={17} color="var(--accent)" /> Let the agent draft your schedule
      </h3>
      <Choice label="For how long?" value={w.days} options={[[7, "One week"], [14, "Two weeks"], ...(toExam ? ([[toExam, `Until my next exam (${toExam} days)`]] as [number, string][]) : [])]} onPick={(days) => set({ days })} />
      <Choice label="Study each day?" value={w.hours} options={[[1, "1 hour"], [2, "2 hours"], [3, "3 hours"], [4, "4 hours"]]} onPick={(hours) => set({ hours })} />
      <Choice label="When do you study best?" value={w.when} options={[["any", "Any time"], ["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]]} onPick={(when) => set({ when })} />
      <div className="ask-row">
        <span>Days to keep free?</span>
        <div className="pills">
          {WEEK.map((d) => (
            <button key={d} type="button" className={w.rest.includes(d) ? "on" : ""} onClick={() => set({ rest: w.rest.includes(d) ? w.rest.filter((x) => x !== d) : [...w.rest, d] })}>
              {d.slice(0, 3)}
            </button>
          ))}
        </div>
      </div>
      <div className="ask-row">
        <span>Anything else?</span>
        <input value={w.note} onChange={(e) => set({ note: e.target.value })} placeholder="I have a lab on Thursday until 5" />
      </div>
      <div className="quiz-row">
        <button className="btn primary" disabled={w.rest.length === 7}>
          <Bot size={15} /> Draft it
        </button>
        <button type="button" className="btn ghost" onClick={onClose}>
          Not now
        </button>
        <span className="spacer" />
        <span className="saved">Until {new Date(`${addDays(today(), w.days - 1)}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
      </div>
    </form>
  );
}
