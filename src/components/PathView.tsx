import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bot, CheckCheck, CheckCircle2, Circle, CircleDot, FileText, Layers, ListChecks, Map as MapIcon, Mic, Pencil, Plus, RefreshCw, Save, Trash2, Wand2, X } from "lucide-react";
import type { PracticeIntent } from "./PracticeTabs";
import { api, type Entry, type Track } from "../api";
import { offerCheck, offerExplain, type Studied } from "../chapter";
import Md from "./Md";
import { practiceDirs, slug } from "../practiceFiles";
import { startQuiz } from "../quizRun";

/** A Track's learning path: a flowchart of what to learn, in order.
 *  Stored in `<track>/path.md` as a ```path JSON block the agent writes,
 *  plus any Markdown notes around it. */

export type StepStatus = "todo" | "learning" | "done";
export interface Step {
  id: string;
  title: string;
  after?: string[];
  group?: string; // block / unit / week
  why?: string; // short description
  notes?: string[]; // vault-relative files or [[links]]
  questions?: string; // question bank file
  cards?: string; // flashcard file
  status?: StepStatus;
}
interface PathData {
  steps: Step[];
}

export const pathRel = (t: Track) => (t.rel ? `${t.rel}/path.md` : "path.md");

const BLOCK = /```path\s*\n([\s\S]*?)\n```/;

export function parsePath(text: string): { data: PathData | null; error: string } {
  const m = BLOCK.exec(text);
  if (!m) return { data: null, error: "No ```path block found in path.md." };
  try {
    const d = JSON.parse(m[1]) as PathData | Step[];
    const steps = Array.isArray(d) ? d : d.steps;
    if (!Array.isArray(steps)) throw new Error("steps must be a list");
    return { data: { steps: steps.filter((s) => s && s.id && s.title) }, error: "" };
  } catch (e) {
    return { data: null, error: `path.md has a mistake in its JSON: ${(e as Error).message}` };
  }
}

const writeBack = (text: string, data: PathData) => text.replace(BLOCK, "```path\n" + JSON.stringify(data, null, 2) + "\n```");

export const pathFile = (title: string, steps: Step[], intro = "") =>
  `# ${title}: learning path\n\n${intro || "The order to learn this course in. Each box is a step; arrows show what comes first. Edit the JSON below or ask the agent to change it."}\n\n\`\`\`path\n${JSON.stringify({ steps }, null, 2)}\n\`\`\`\n`;

/** Quick local draft from the roadmap's headings (no agent needed). */
function draftFromRoadmap(text: string): Step[] {
  const steps: Step[] = [];
  let group = "";
  for (const line of text.split("\n")) {
    const h2 = /^##\s+(.+)/.exec(line);
    const h3 = /^###\s+(.+)/.exec(line);
    const item = /^\s*[-*]\s+(?:\[[ x/]\]\s*)?(.+)/i.exec(line);
    if (h2) {
      group = h2[1].replace(/[*_`]/g, "").trim();
      continue;
    }
    const title = h3?.[1] ?? (item && /checkpoint|topic|week|lecture/i.test(item[1]) ? item[1] : null);
    if (!title) continue;
    const clean = title.replace(/[*_`[\]]/g, "").trim();
    const id = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || `s${steps.length}`;
    steps.push({ id: steps.some((s) => s.id === id) ? `${id}-${steps.length}` : id, title: clean, group, after: steps.length ? [steps[steps.length - 1].id] : [], status: "todo" });
  }
  if (!steps.length) {
    // headings only
    text.split("\n").forEach((l) => {
      const h = /^##\s+(.+)/.exec(l);
      if (h) {
        const id = `s${steps.length + 1}`;
        steps.push({ id, title: h[1].trim(), after: steps.length ? [steps[steps.length - 1].id] : [], status: "todo" });
      }
    });
  }
  return steps.slice(0, 80);
}

const askPrompt = (t: Track) =>
  `Draft my learning path for ${t.name} as a flowchart. Read the course hub, outline, roadmap, materials, notes and past questions in this folder first.

Write it to path.md in this Track folder in exactly this format (Rhetoric draws it as a flowchart):

# ${t.name}: learning path

One or two sentences on how the path is ordered.

\`\`\`path
{ "steps": [
  { "id": "sets", "title": "Sets and number systems", "group": "Block 1", "after": [], "why": "One line on what to learn and why it comes here", "notes": ["notes/sets.md"], "questions": "questions/01-sets.md", "status": "todo" }
] }
\`\`\`

Rules: one step per topic I must learn, in a sensible order; "after" lists the ids that must come first (topics can branch and join); "group" is the block, unit or week from the roadmap; "notes" and "questions" point to real files in this Track when they exist; keep my "status" values if path.md already exists. Show me the steps before writing the file.`;

/* ---------- layout ---------- */

const W = 190;
const H = 62;
const GX = 28;
const GY = 54;

function layout(steps: Step[]) {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const level = new Map<string, number>();
  const visit = (id: string, stack: Set<string>): number => {
    if (level.has(id)) return level.get(id)!;
    if (stack.has(id)) return 0; // cycle guard
    stack.add(id);
    const s = byId.get(id);
    const l = s?.after?.length ? Math.max(...s.after.filter((a) => byId.has(a)).map((a) => visit(a, stack) + 1), 0) : 0;
    stack.delete(id);
    level.set(id, l);
    return l;
  };
  steps.forEach((s) => visit(s.id, new Set()));
  const rows: Step[][] = [];
  steps.forEach((s) => (rows[level.get(s.id)!] ??= []).push(s));
  // order each row by the average position of its parents to reduce crossings
  const xOf = new Map<string, number>();
  rows.forEach((row, r) => {
    if (r > 0)
      row.sort((a, b) => {
        const avg = (s: Step) => {
          const ps = (s.after ?? []).map((p) => xOf.get(p)).filter((v): v is number => v !== undefined);
          return ps.length ? ps.reduce((x, y) => x + y, 0) / ps.length : 0;
        };
        return avg(a) - avg(b);
      });
    row.forEach((s, i) => xOf.set(s.id, i - (row.length - 1) / 2));
  });
  const widest = Math.max(1, ...rows.map((r) => r.length));
  const width = widest * (W + GX) + GX;
  const pos = new Map<string, { x: number; y: number }>();
  rows.forEach((row, r) => row.forEach((s) => pos.set(s.id, { x: width / 2 + xOf.get(s.id)! * (W + GX) - W / 2, y: GY / 2 + r * (H + GY) })));
  return { pos, width, height: rows.length * (H + GY) + GY / 2 };
}

const STATUS_NEXT: Record<StepStatus, StepStatus> = { todo: "learning", learning: "done", done: "todo" };
const STATUS_ICON = { todo: Circle, learning: CircleDot, done: CheckCircle2 };
const STATUS_LABEL = { todo: "Not started", learning: "Learning", done: "Done" };

interface Props {
  track: Track;
  refreshKey: number;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string) => void;
  onPractice: (i: Omit<PracticeIntent, "n">) => void;
}

/** Hand editing of one step. */
function StepEditor({ step, steps, onSave, onDelete, onCancel }: { step: Step; steps: Step[]; onSave: (s: Step) => void; onDelete: () => void; onCancel: () => void }) {
  const [d, setD] = useState<Step>(step);
  const [sure, setSure] = useState(false);
  useEffect(() => setD(step), [step]);
  const list = (v?: string[]) => (v ?? []).join("\n");
  return (
    <div className="step-editor">
      <label>Title</label>
      <input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} autoFocus />
      <label>Group (block, unit or week)</label>
      <input value={d.group ?? ""} onChange={(e) => setD({ ...d, group: e.target.value || undefined })} />
      <label>What to learn and why</label>
      <textarea rows={3} value={d.why ?? ""} onChange={(e) => setD({ ...d, why: e.target.value || undefined })} />
      <label>Notes (one file per line)</label>
      <textarea rows={2} value={list(d.notes)} onChange={(e) => setD({ ...d, notes: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })} placeholder="notes/matrices.md" />
      <label>Question bank</label>
      <input value={d.questions ?? ""} onChange={(e) => setD({ ...d, questions: e.target.value || undefined })} placeholder="questions/02-matrices.md" />
      <label>Flashcards file</label>
      <input value={d.cards ?? ""} onChange={(e) => setD({ ...d, cards: e.target.value || undefined })} placeholder="questions/flashcards/topic.md" />
      <label>Learn first</label>
      <div className="after-list">
        {steps
          .filter((s) => s.id !== d.id)
          .map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={(d.after ?? []).includes(s.id)}
                onChange={(e) => setD({ ...d, after: e.target.checked ? [...(d.after ?? []), s.id] : (d.after ?? []).filter((a) => a !== s.id) })}
              />{" "}
              {s.title}
            </label>
          ))}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
        <button className="btn small primary" disabled={!d.title.trim()} onClick={() => onSave(d)}>
          <Save size={13} /> Save
        </button>
        <button className="btn small" onClick={onCancel}>
          Cancel
        </button>
        <div className="spacer" style={{ flex: 1 }} />
        <button className={`btn small ${sure ? "danger" : "ghost"}`} onClick={() => (sure ? onDelete() : setSure(true))}>
          <Trash2 size={13} /> {sure ? "Delete?" : ""}
        </button>
      </div>
    </div>
  );
}

export default function PathView({ track, refreshKey, onOpen, onAsk, onPractice }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const rel = pathRel(track);
  const [text, setText] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [roadmap, setRoadmap] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit
  const [boxW, setBoxW] = useState(800);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth - 24));
    ro.observe(el);
    return () => ro.disconnect();
  });

  useEffect(() => {
    api.readText(rel).then(setText).catch(() => setText(null));
    api
      .listTree(track.rel)
      .then((es: Entry[]) => setRoadmap(es.find((e) => !e.is_dir && /roadmap\.md$/i.test(e.name))?.rel ?? es.find((e) => !e.is_dir && /outline\.md$/i.test(e.name))?.rel ?? null))
      .catch(() => setRoadmap(null));
  }, [rel, track.rel, refreshKey]);

  const parsed = useMemo(() => (text ? parsePath(text) : null), [text]);
  const steps = parsed?.data?.steps ?? [];
  const lay = useMemo(() => layout(steps), [steps]);
  const fit = Math.max(0.45, Math.min(1, boxW / Math.max(1, lay.width)));
  const z = zoom ?? fit;
  const selected = steps.find((s) => s.id === sel);
  const done = steps.filter((s) => s.status === "done").length;
  const next = steps.find((s) => s.status !== "done" && (s.after ?? []).every((a) => steps.find((x) => x.id === a)?.status === "done"));

  const setStatus = async (id: string, status: StepStatus) => {
    if (!text || !parsed?.data) return;
    const data = { steps: parsed.data.steps.map((s) => (s.id === id ? { ...s, status } : s)) };
    const t = writeBack(text, data);
    setText(t);
    await api.writeText(rel, t);
  };

  const saveSteps = async (next: Step[]) => {
    const t = text && BLOCK.test(text) ? writeBack(text, { steps: next }) : pathFile(track.name, next);
    setText(t);
    await api.writeText(rel, t);
  };
  const addStep = () => {
    const ids = new Set(steps.map((x) => x.id));
    let i = steps.length + 1;
    while (ids.has(`step-${i}`)) i++;
    const id = `step-${i}`;
    const after = sel ? [sel] : steps.length ? [steps[steps.length - 1].id] : [];
    void saveSteps([...steps, { id, title: "New step", after, status: "todo" }]);
    setSel(id);
    setEditing(id);
  };
  const fileName = (f?: string) => f?.split("/").pop()?.replace(/\.md$/, "");

  const quickDraft = async () => {
    if (!roadmap) return;
    const steps = draftFromRoadmap(await api.readText(roadmap));
    if (!steps.length) {
      setMsg("The roadmap has no headings to draft from. Ask the agent instead.");
      return;
    }
    const t = pathFile(track.name, steps, `Drafted from ${roadmap.split("/").pop()}. Ask the agent to improve it (branches, notes and question banks).`);
    await api.writeText(rel, t);
    setText(t);
  };

  const studied = (s: Step): Studied => ({ track, title: s.title, notes: s.notes?.length ? s.notes : undefined });
  const resolveNote = (n: string) => {
    const clean = n.replace(/^\[\[|\]\]$/g, "").split("|")[0];
    if (clean.includes("/")) return clean.startsWith(track.rel) || !track.rel ? clean : `${track.rel}/${clean}`;
    return clean;
  };
  const openNote = async (n: string) => {
    const r = resolveNote(n);
    const hit = r.includes("/") ? r : await api.resolveLink(r, rel);
    if (hit) onOpen(/\.\w+$/.test(hit) ? hit : `${hit}.md`);
  };

  if (text === null)
    return (
      <div className="center-col" style={{ padding: "40px 0" }}>
        <MapIcon size={30} color={track.colour} />
        <h3 style={{ margin: 0 }}>No learning path yet</h3>
        <p className="saved" style={{ maxWidth: 480, lineHeight: 1.6 }}>
          The agent reads your outline, roadmap and notes, then draws the course as a flowchart: what to learn first, what depends on what, and where each topic's notes and questions are.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <button className="btn primary" onClick={() => onAsk(askPrompt(track))}>
            <Bot size={15} /> Draft my path with the agent
          </button>
          <button className="btn" onClick={() => void saveSteps([{ id: "step-1", title: "First topic", after: [], status: "todo" }]).then(() => (setSel("step-1"), setEditing("step-1")))}>
            <Pencil size={15} /> Make it myself
          </button>
          {roadmap && (
            <button className="btn" onClick={quickDraft}>
              <Wand2 size={15} /> Quick draft from {roadmap.split("/").pop()}
            </button>
          )}
        </div>
        {msg && <div className="error">{msg}</div>}
      </div>
    );

  return (
    <div className="path-wrap">
      <div className="row-between">
        <div className="path-stats">
          <b>
            {done} of {steps.length}
          </b>{" "}
          steps done
          {next && (
            <>
              {" "}
              · next: <button className="linkish" onClick={() => setSel(next.id)}>{next.title}</button>
            </>
          )}
          <div className="progress" style={{ width: 220 }}>
            <i style={{ width: `${(100 * done) / Math.max(1, steps.length)}%`, background: track.colour }} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn small" onClick={() => onAsk(`Update path.md in this Track: re-read my notes, roadmap and question banks, add missing topics, fix the order, and keep my status values. Show me what changes first.`)}>
            <RefreshCw size={13} /> Improve with the agent
          </button>
          <button className="btn small" onClick={addStep}>
            <Plus size={13} /> Add step
          </button>
          <button className="btn small ghost" onClick={() => onOpen(rel)} title="Edit the file directly">
            <FileText size={13} /> path.md
          </button>
        </div>
      </div>
      {parsed?.error && <div className="error">{parsed.error}</div>}
      <div className="path-body">
        <div className="path-canvas" ref={box}>
          <div className="path-zoom">
            <button className="icon-btn" onClick={() => setZoom(Math.max(0.3, z - 0.1))} title="Zoom out">−</button>
            <button className="btn ghost small" onClick={() => setZoom(null)} title="Fit">{Math.round(z * 100)}%</button>
            <button className="icon-btn" onClick={() => setZoom(Math.min(1.6, z + 0.1))} title="Zoom in">+</button>
          </div>
          <div style={{ width: lay.width * z, height: lay.height * z, margin: "0 auto" }}>
          <div style={{ position: "relative", width: lay.width, height: lay.height, transform: `scale(${z})`, transformOrigin: "0 0" }}>
            <svg width={lay.width} height={lay.height} className="path-edges">
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--faint)" />
                </marker>
              </defs>
              {steps.flatMap((s) =>
                (s.after ?? []).map((a) => {
                  const p = lay.pos.get(a);
                  const q = lay.pos.get(s.id);
                  if (!p || !q) return null;
                  const x1 = p.x + W / 2;
                  const y1 = p.y + H;
                  const x2 = q.x + W / 2;
                  const y2 = q.y;
                  const hot = sel === s.id || sel === a;
                  return (
                    <path
                      key={`${a}-${s.id}`}
                      d={`M ${x1} ${y1} C ${x1} ${y1 + GY / 1.6}, ${x2} ${y2 - GY / 1.6}, ${x2} ${y2 - 2}`}
                      className={hot ? "hot" : ""}
                      style={hot ? { stroke: track.colour } : undefined}
                      markerEnd="url(#arrow)"
                    />
                  );
                }),
              )}
            </svg>
            {steps.map((s) => {
              const p = lay.pos.get(s.id)!;
              const st = s.status ?? "todo";
              const Icon = STATUS_ICON[st];
              return (
                <button
                  key={s.id}
                  className={`path-node ${st} ${sel === s.id ? "sel" : ""} ${next?.id === s.id ? "next" : ""}`}
                  style={{ left: p.x, top: p.y, width: W, height: H, ["--c" as string]: track.colour }}
                  onClick={() => setSel(sel === s.id ? null : s.id)}
                  title={s.why ?? s.title}
                >
                  <Icon size={15} className="pn-icon" />
                  <span className="pn-title">{s.title}</span>
                  {s.group && <small>{s.group}</small>}
                </button>
              );
            })}
          </div>
          </div>
        </div>
        {selected && editing === selected.id && (
          <div className="path-detail card static">
            <StepEditor
              step={selected}
              steps={steps}
              onCancel={() => setEditing(null)}
              onSave={(d) => {
                void saveSteps(steps.map((x) => (x.id === d.id ? d : x)));
                setEditing(null);
              }}
              onDelete={() => {
                void saveSteps(steps.filter((x) => x.id !== selected.id).map((x) => ({ ...x, after: (x.after ?? []).filter((a) => a !== selected.id) })));
                setEditing(null);
                setSel(null);
              }}
            />
          </div>
        )}
        {selected && editing !== selected.id && (
          <div className="path-detail card static">
            <div className="row-between" style={{ margin: 0 }}>
              <b>{selected.title}</b>
              <div style={{ display: "flex" }}>
                <button className="icon-btn" title="Edit this step" onClick={() => setEditing(selected.id)}>
                  <Pencil size={14} />
                </button>
                <button className="icon-btn" onClick={() => setSel(null)}>
                  <X size={15} />
                </button>
              </div>
            </div>
            {selected.group && <span className="badge" style={{ marginLeft: 0, alignSelf: "flex-start" }}>{selected.group}</span>}
            {selected.why && <Md text={selected.why} />}
            <div className="segmented">
              {(["todo", "learning", "done"] as StepStatus[]).map((k) => (
                <button key={k} className={(selected.status ?? "todo") === k ? "on" : ""} onClick={() => setStatus(selected.id, k)}>
                  {STATUS_LABEL[k]}
                </button>
              ))}
            </div>
            {selected.status === "done" && (
              <div className="path-check">
                <span>Done with this one? Check what you kept.</span>
                <button className="btn small primary" onClick={() => offerCheck(studied(selected))}>
                  <CheckCheck size={13} /> Quiz and flashcards
                </button>
                <button className="btn small" onClick={() => offerExplain(studied(selected))}>
                  <Mic size={13} /> Explain it aloud
                </button>
              </div>
            )}
            {!!selected.after?.length && (
              <p className="saved">
                Learn first:{" "}
                {selected.after.map((a, i) => (
                  <span key={a}>
                    {i > 0 && ", "}
                    <button className="linkish" onClick={() => setSel(a)}>
                      {steps.find((x) => x.id === a)?.title ?? a}
                    </button>
                  </span>
                ))}
              </p>
            )}
            {(selected.notes ?? []).map((n) => (
              <button key={n} className="list-row" onClick={() => openNote(n)}>
                <FileText size={14} /> <span>{n.replace(/^\[\[|\]\]$/g, "")}</span>
              </button>
            ))}
            {selected.questions && (
              <button className="list-row" onClick={() => openNote(selected.questions!)}>
                <ListChecks size={14} /> <span>{selected.questions}</span>
              </button>
            )}
            <div className="study-links">
              <button onClick={() => onPractice({ tab: "cards", topic: fileName(selected.cards) ?? selected.title })}>
                <Layers size={16} /> Flashcards
              </button>
              <button onClick={() => onPractice(selected.questions ? { tab: "quiz", bank: fileName(selected.questions), start: true } : { tab: "quiz", topic: selected.title })}>
                <ListChecks size={16} /> Questions
              </button>
              <button onClick={() => startQuiz({ track, n: 5, topic: selected.title })}>
                <Bot size={16} /> Quick quiz
              </button>
              <button onClick={() => onPractice({ tab: "mistakes" })}>
                <AlertTriangle size={16} /> Mistakes
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="btn small primary" onClick={() => onAsk(`I'm starting "${selected.title}" on my learning path. Using only my files in this Track, tell me what to read first (file and page), the key ideas to look for, and one question to check myself afterwards. Don't teach the whole topic.`)}>
                <Bot size={13} /> What do I read first?
              </button>
              <button className="btn small" onClick={() => onAsk(`Make flashcards for "${selected.title}" from my notes in this Track. Save them in ${practiceDirs(track).flashcards}/${slug(selected.title)}.md (make the folder if needed) as "Q: ..." then "A: ..." lines with a blank line between cards, short answers, citing the source file. Show me first.`)}>
                <Layers size={13} /> Make flashcards
              </button>
              <button className="btn small" onClick={() => setStatus(selected.id, STATUS_NEXT[selected.status ?? "todo"])}>
                Next status
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
