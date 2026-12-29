import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bot, CheckCheck, CheckCircle2, Circle, CircleDot, FileText, GraduationCap, Layers, ListChecks, Map as MapIcon, Mic, Pencil, Plus, RefreshCw, RotateCcw, Save, Trash2, Wand2, X, Waypoints } from "lucide-react";
import type { PracticeIntent } from "./PracticeTabs";
import { api, type Entry, type Track } from "../api";
import { offerCheck, offerExplain, type Studied } from "../chapter";
import { offerMap } from "../maps";
import type { Level } from "../exams";
import { BLOCK, askPrompt, draftFromRoadmap, parsePath, pathFile, pathRel, writeBack, type Step, type StepStatus } from "../path";
import Md from "./Md";
import TeachingStyle, { Beyond } from "./TeachingStyle";
import Tutorial from "./Tutorial";
import { practiceDirs, slug, today } from "../practiceFiles";
import { startQuiz } from "../quizRun";
import { TOPIC_LEVEL, markFinishedTopic, quizAgain, topicViews, type TopicView } from "../topics";
import { beginTutorial, extraAfter, loadProgress, pagePrompt, progressKey, readTutorial, setWriting, topicKey, trackKey, type Progress } from "../tutorial";

/* ---------- layout ---------- */

const W = 216;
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

const STATUS_ICON = { todo: Circle, learning: CircleDot, done: CheckCircle2 };
const STATUS_LABEL = { todo: "Not started", learning: "Learning", done: "Done" };

/** The topic whose tutorial is open in each Track, for when the reader comes back from another page. */
const reading = new Map<string, string>();

interface Props {
  track: Track;
  tracks: Track[];
  vaultPath: string;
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

export default function PathView({ track, tracks, vaultPath, refreshKey, onOpen, onAsk, onPractice }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const rel = pathRel(track);
  const [text, setText] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [roadmap, setRoadmap] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [tutorial, setTutorial] = useState<string | null>(reading.get(track.id) ?? null);
  const [written, setWritten] = useState<Map<string, number>>(new Map()); // topics with a tutorial, and its pages
  const [read, setRead] = useState<Record<string, Progress>>({});
  const [views, setViews] = useState<Map<string, TopicView>>(new Map());
  useEffect(() => {
    if (tutorial) reading.set(track.id, tutorial);
    else reading.delete(track.id);
  }, [tutorial, track.id]);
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
  const steps = useMemo(() => parsed?.data?.steps ?? [], [parsed]);
  const lay = useMemo(() => layout(steps), [steps]);
  const fit = Math.max(0.45, Math.min(1, boxW / Math.max(1, lay.width)));
  const z = zoom ?? fit;
  const selected = steps.find((s) => s.id === sel);
  const done = steps.filter((s) => s.status === "done").length;
  const next = steps.find((s) => s.status !== "done" && (s.after ?? []).every((a) => steps.find((x) => x.id === a)?.status === "done"));

  useEffect(() => {
    if (tutorial || !steps.length) return;
    let alive = true;
    void topicViews(track, tracks, steps).then((v) => alive && setViews(v));
    void api.listTutorials(trackKey(track)).then((l) => alive && setWritten(new Map(l.map((x) => [x.id, x.pages]))), () => undefined);
    void loadProgress().then((p) => alive && setRead(p));
    return () => {
      alive = false;
    };
  }, [track.id, steps, refreshKey, tutorial]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = async (id: string, status: StepStatus) => {
    if (!text || !parsed?.data) return;
    const step = steps.find((s) => s.id === id);
    if (step) await markFinishedTopic(track, step, status === "done").catch(() => undefined);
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
  const pagesOf = (s: Step) => written.get(topicKey(s)) ?? 0;
  /** Open the tutorial of a topic; the agent only starts when there is none yet. */
  const learn = async (s: Step) => {
    setTutorial(s.id);
    if (pagesOf(s)) return;
    if ((s.status ?? "todo") === "todo") await setStatus(s.id, "learning");
    if ((await readTutorial(track, s).catch(() => [])).length) return;
    void beginTutorial(vaultPath, track, s, steps, onAsk, { tracks });
  };
  /** Something that was left out when the topic was explained becomes a page of its tutorial. */
  const teachGap = async (s: Step, gap: string) => {
    const pages = await readTutorial(track, s).catch(() => []);
    if (!pages.length) return onAsk(`When I explained "${s.title}" from memory, this was missing or wrong: ${gap} Teach me only that part, from my own files in this Track, with one small example. [on-board]`);
    const last = pages[pages.length - 1].file;
    const extra = extraAfter(last, pages.map((p) => p.file));
    setWriting(track, s, { since: Date.now(), extra, about: gap.replace(/[*_`$]/g, "").slice(0, 90) });
    setTutorial(s.id);
    onAsk(await pagePrompt(vaultPath, track, s, last, extra, { ask: `when I explained this topic from memory, this was missing or wrong: ${gap} Teach me only that part.` }));
  };
  const cardsPrompt = (s: Step) => `Make flashcards for "${s.title}" from my notes in this Track. Save them in ${practiceDirs(track).flashcards}/${slug(s.title)}.md (make the folder if needed) as "Q: ..." then "A: ..." lines with a blank line between cards, short answers, citing the source file. Show me first.`;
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

  const learning = steps.find((s) => s.id === tutorial);
  if (learning)
    return (
      <Tutorial
        key={learning.id}
        track={track}
        step={learning}
        steps={steps}
        tracks={tracks}
        vaultPath={vaultPath}
        onAsk={onAsk}
        onOpen={onOpen}
        onBack={() => {
          setTutorial(null);
          setSel(learning.id);
        }}
        onQuiz={() => startQuiz({ track, n: 5, topic: learning.title })}
        onCards={() => onAsk(cardsPrompt(learning))}
        onExplain={() => offerExplain(studied(learning))}
        onDone={() => void setStatus(learning.id, "done")}
      />
    );

  const now = today();
  const back = steps.map((s) => views.get(s.id)?.due).filter((d) => !!d && d.due <= now);
  const count = (l: Level) => steps.filter((s) => views.get(s.id)?.level === l).length;
  const view = selected && views.get(selected.id);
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
          <span className="path-levels">
            {(["strong", "coming", "weak"] as Level[]).map(
              (l) =>
                count(l) > 0 && (
                  <span key={l} className={`topic-level ${l}`} title={LEVEL_WHY[l]}>
                    {count(l)} {TOPIC_LEVEL[l].toLowerCase()}
                  </span>
                ),
            )}
          </span>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn small" onClick={() => onAsk(`Update path.md in this Track: re-read my notes, roadmap and question banks, add missing topics, fix the order, and keep my id and status values (tutorials and reviews are found by the id). Show me what changes first.`)}>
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
      {back.length > 0 && (
        <div className="path-back">
          <RotateCcw size={15} />
          <span>{back.length === 1 ? "A finished topic is back" : "Finished topics are back"} for a short quiz, before you forget {back.length === 1 ? "it" : "them"}:</span>
          {back.map((d) => (
            <button key={d!.step.id} className="btn small" onClick={() => quizAgain(d!)} title="Four questions, written by your agent">
              {d!.step.title}
            </button>
          ))}
        </div>
      )}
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
              const v = views.get(s.id);
              const level = v && v.level !== "new" ? v.level : null;
              const isBack = !!v?.due && v.due.due <= now;
              return (
                <button
                  key={s.id}
                  className={`path-node ${st} ${sel === s.id ? "sel" : ""} ${next?.id === s.id ? "next" : ""}`}
                  style={{ left: p.x, top: p.y, width: W, height: H, ["--c" as string]: track.colour }}
                  onClick={() => setSel(sel === s.id ? null : s.id)}
                  title={s.why ? `${s.title}: ${s.why}` : s.title}
                >
                  <Icon size={15} className="pn-icon" />
                  <span className="pn-title">{s.title}</span>
                  {(s.group || level) && (
                    <small>
                      {s.group && <span>{s.group}</span>}
                      {level && <em className={`topic-level ${level}`}>{TOPIC_LEVEL[level]}</em>}
                    </small>
                  )}
                  {isBack && (
                    <i className="pn-back" title="Back for a short quiz">
                      <RotateCcw size={11} />
                    </i>
                  )}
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
            <TutorialButton pages={pagesOf(selected)} progress={read[progressKey(track, selected)]} onClick={() => void learn(selected)} />
            {!pagesOf(selected) && (
              <div className="teach-with">
                <TeachingStyle track={track} onOpen={onOpen} onAsk={onAsk} />
                <Beyond />
              </div>
            )}
            {view?.due && view.due.due <= now && (
              <button className="btn path-again" onClick={() => quizAgain(view.due!)}>
                <RotateCcw size={14} /> Short quiz: do you still know it?
              </button>
            )}
            <div className="segmented">
              {(["todo", "learning", "done"] as StepStatus[]).map((k) => (
                <button key={k} className={(selected.status ?? "todo") === k ? "on" : ""} onClick={() => setStatus(selected.id, k)}>
                  {STATUS_LABEL[k]}
                </button>
              ))}
            </div>
            {view && (view.level !== "new" || !!view.due) && (
              <div className="path-known">
                {view.level !== "new" && <span className={`topic-level ${view.level}`}>{TOPIC_LEVEL[view.level]}</span>}
                {view.facts.length > 0 && <p>{view.facts.join(". ")}.</p>}
                {view.due && view.due.due > now && <p>Comes back for a short quiz on {new Date(`${view.due.due}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long" })}.</p>}
                {view.mistakes > 0 && (
                  <button className="linkish" onClick={() => onPractice({ tab: "mistakes" })}>
                    See the mistakes
                  </button>
                )}
              </div>
            )}
            {view?.gaps && view.gaps.left.length + view.gaps.wrong.length > 0 && (
              <div className="path-gaps">
                <b>
                  <AlertTriangle size={13} /> Gaps from when you explained it
                </b>
                {[...view.gaps.wrong, ...view.gaps.left].slice(0, 6).map((g) => (
                  <div key={g}>
                    <Md text={g} />
                    <button className="btn small" onClick={() => void teachGap(selected, g)}>
                      Teach me this
                    </button>
                  </div>
                ))}
                <button className="linkish" onClick={() => onOpen(view.gaps!.rel)}>
                  See the whole check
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
              <button onClick={() => startQuiz({ track, n: 5, topic: selected.title })}>
                <Bot size={16} /> Quick quiz
              </button>
              <button onClick={() => onPractice(selected.questions ? { tab: "quiz", bank: fileName(selected.questions), start: true } : { tab: "quiz", topic: selected.title })}>
                <ListChecks size={16} /> Questions
              </button>
              <button onClick={() => onPractice({ tab: "cards", topic: fileName(selected.cards) ?? selected.title })}>
                <Layers size={16} /> Flashcards
              </button>
              <button onClick={() => offerExplain(studied(selected))} title="Teach it to your agent from memory, by voice or by typing. It marks what you left out">
                <Mic size={16} /> Explain it back
              </button>
              <button onClick={() => offerMap(studied(selected))} title="Draw how the ideas of this topic hang together. Your agent asks about the weak links">
                <Waypoints size={16} /> Draw a map
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="btn small" onClick={() => onAsk(`I'm starting "${selected.title}" on my learning path. Using only my files in this Track, tell me what to read first (file and page), the key ideas to look for, and one question to check myself afterwards. Don't teach the whole topic.`)}>
                <Bot size={13} /> What do I read first?
              </button>
              <button className="btn small" onClick={() => onAsk(cardsPrompt(selected))}>
                <Layers size={13} /> Make flashcards
              </button>
              {selected.status === "done" && (
                <button className="btn small" onClick={() => offerCheck(studied(selected))} title="Your agent makes a quiz and flashcards in one go">
                  <CheckCheck size={13} /> Quiz and flashcards
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const LEVEL_WHY: Record<Level, string> = {
  new: "",
  strong: "Most of your answers in quizzes, question banks and tutorials were right",
  coming: "Some right, some not, or not enough answers yet to be sure",
  weak: "Fewer than half of your answers were right",
};

/** The first thing to do with a topic. */
function TutorialButton({ pages, progress, onClick }: { pages: number; progress?: Progress; onClick: () => void }) {
  return (
    <button className="btn primary path-learn" onClick={onClick}>
      <GraduationCap size={18} />
      <span>
        <b>{!pages ? "Start the tutorial" : progress?.finished ? "Read the tutorial again" : "Continue the tutorial"}</b>
        <small>{!pages ? "From your own books, with a live simulation for every point" : `${pages} ${pages === 1 ? "page" : "pages"}, ready to read`}</small>
      </span>
    </button>
  );
}
