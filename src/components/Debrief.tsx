import { useState } from "react";
import { CalendarPlus, Check, FileText, NotebookPen } from "lucide-react";
import { api, type Track } from "../api";
import { examDir } from "../exams";
import type { Verdict } from "../mistakes";
import { freeTime, suggest } from "../planner";
import { slug, today } from "../practiceFiles";
import { marksOf, type QuizRun } from "../quizRun";
import { addDays, loadSchedule, newId } from "../study";

/** Two minutes to look back after a quiz or a mock exam: what I wanted, what
 *  happened, why, and what I do differently. The last answer can go on the
 *  schedule, as a suggestion to check. */

interface Row {
  name: string;
  marks?: number;
  topic?: string;
  mark: string;
  verdict: Verdict | null;
}
const day = (d: string, i: number) => (i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" }));

/** What can be read off the marks, so that nobody has to type it. */
function facts(run: QuizRun, rows: Row[], sum: { got: number; of: number } | null): string {
  const n = (x: Row) => `Q${x.name.replace(/\D/g, "")}${x.topic ? ` (${x.topic})` : ""}`;
  const empty = rows.filter((x) => !run.answers[x.name]?.trim() && !run.hand[x.name]);
  const lost = rows
    .filter((x) => x.verdict && x.verdict !== "right" && !empty.includes(x))
    .map((x) => ({ x, m: marksOf(x, x.mark) }))
    .sort((a, b) => b.m.of - b.m.got - (a.m.of - a.m.got))
    .slice(0, 3);
  const right = rows.filter((x) => x.verdict === "right").length;
  return [
    sum ? `${sum.got} of ${sum.of} marks` + (run.mock?.took ? ` in ${Math.max(1, Math.round(run.mock.took / 60))} of ${run.minutes} minutes` : "") : `${right} of ${rows.length} right`,
    empty.length ? `left empty: ${empty.map(n).join(", ")}` : "",
    lost.length ? `lost most on ${lost.map(({ x }) => n(x)).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ")
    .replace(/^./, (c) => c.toUpperCase());
}

export default function Debrief({ run, track, rows, sum, onOpen }: { run: QuizRun; track?: Track; rows: Row[]; sum: { got: number; of: number } | null; onOpen: (rel: string) => void }) {
  const [open, setOpen] = useState(!!run.mock);
  const [aim, setAim] = useState(run.mock?.aim ?? "");
  const [what, setWhat] = useState("");
  const [why, setWhy] = useState("");
  const [next, setNext] = useState("");
  const [on, setOn] = useState(addDays(today(), 1));
  const [rel, setRel] = useState<string | null>(null);
  const seen = facts(run, rows, sum);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i));

  const save = async () => {
    const dir = examDir(track);
    const base = `${dir}/${today()}-${slug(run.title.replace(/^mock exam:?\s*/i, "mock "))}-debrief`;
    let file = rel ?? `${base}.md`;
    for (let i = 2; !rel && (await api.readText(file).then(() => true, () => false)); i++) file = `${base}-${i}.md`;
    const part = (h: string, t: string) => `## ${h}\n\n${t.trim() || "-"}\n`;
    await api.writeText(file, `# Looking back: ${run.title}\n\n${today()}. The questions are in [[${run.rel.replace(/\.md$/i, "")}|the paper]].\n\n${part("What I was aiming for", aim)}\n${part("What happened", `${seen}.${what.trim() ? `\n\n${what.trim()}` : ""}`)}\n${part("Why", why)}\n${part("What I will change", next)}`);
    setRel(file);
    return file;
  };
  const plan = async () => {
    await save();
    const taken = await loadSchedule();
    const title = next.trim().split("\n")[0];
    suggest([{ id: newId(), title: title.length > 90 ? `${title.slice(0, 87)}…` : title, kind: "study", track: track?.id, date: on, ...freeTime(on, taken), on: true, why: `after "${run.title}"` }], taken);
    window.dispatchEvent(new Event("rhetoric-schedule"));
  };

  if (!open)
    return (
      <button className="btn debrief-open" onClick={() => setOpen(true)}>
        <NotebookPen size={14} /> Look back at it for two minutes
      </button>
    );
  return (
    <div className="card static debrief">
      <h3>
        <NotebookPen size={16} /> Look back
      </h3>
      <p className="saved">People who ask themselves these four questions after a test or a mission do better the next time. Be honest with yourself.</p>
      <label htmlFor="db-aim">What were you aiming for?</label>
      <input id="db-aim" className="exam-line" value={aim} onChange={(e) => setAim(e.target.value)} placeholder="For example: 65%, and time left to check" />
      <label htmlFor="db-what">What happened?</label>
      <p className="debrief-facts">{seen}.</p>
      <textarea id="db-what" className="exam-line" rows={2} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Anything the marks don't show, like where you got stuck" />
      <label htmlFor="db-why">Why?</label>
      <textarea id="db-why" className="exam-line" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="For example: I started with the hardest question and ran out of time" />
      <label htmlFor="db-next">What will you change?</label>
      <textarea id="db-next" className="exam-line" rows={2} value={next} onChange={(e) => setNext(e.target.value)} placeholder="One thing to do, for example: practise ten sign questions" />
      <div className="row-end">
        {rel && (
          <button className="btn ghost small" style={{ marginRight: "auto" }} onClick={() => onOpen(rel)}>
            <FileText size={13} /> Saved. Open it
          </button>
        )}
        <button className="btn" disabled={!why.trim() && !next.trim()} onClick={() => void save()}>
          <Check size={14} /> Save
        </button>
        <select className="exam-line" aria-label="Which day" value={on} onChange={(e) => setOn(e.target.value)}>
          {days.map((d, i) => (
            <option key={d} value={d}>
              {day(d, i)}
            </option>
          ))}
        </select>
        <button className="btn primary" disabled={!next.trim()} onClick={() => void plan()} title="You check it before it goes on your schedule">
          <CalendarPlus size={14} /> Put the change on my schedule
        </button>
      </div>
    </div>
  );
}
