import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bot, CheckCircle2, ChevronRight, Circle, CircleDot, GraduationCap, RotateCcw } from "lucide-react";
import type { Track } from "../api";
import type { Step } from "../path";
import { byChapter, chaptersPrompt, LOOSE, titleUnder, whichPrompt, type StepHit } from "../pathList";
import { LEVEL, type Level } from "../rating";
import Md from "./Md";

const STATUS_ICON = { todo: Circle, learning: CircleDot, done: CheckCircle2 };

export interface StepFacts {
  level: Level | null;
  pages: number;
  /** Back for a short quiz. */
  back: boolean;
}
interface Props {
  track: Track;
  steps: Step[];
  sel: string | null;
  next?: string;
  /** Set while the reader looks for something. */
  hits: StepHit[] | null;
  asked: string;
  facts: (s: Step) => StepFacts;
  onSelect: (id: string | null) => void;
  onAsk: (prompt: string) => void;
  /** Everything about the selected step, shown under its line. */
  children: ReactNode;
}

/** Which chapters are open in each Track, for when the reader comes back. */
const opened = new Map<string, Set<string>>();

/** The path as chapters that open and close, or as what a search found. */
export default function PathList({ track, steps, sel, next, hits, asked, facts, onSelect, onAsk, children }: Props) {
  const chapters = useMemo(() => byChapter(steps), [steps]);
  const chapterOf = (id?: string | null) => chapters.find((c) => c.steps.some((s) => s.id === id))?.name;
  const [open, setOpen] = useState<Set<string>>(() => opened.get(track.id) ?? new Set([chapterOf(next) ?? chapters[0]?.name ?? ""]));
  useEffect(() => void opened.set(track.id, open), [track.id, open]);
  const chosen = useRef<HTMLLIElement>(null);
  // the step may have been chosen somewhere else: open its chapter and bring it into view
  const home = chapterOf(sel);
  useEffect(() => {
    if (home) setOpen((o) => (o.has(home) ? o : new Set([...o, home])));
  }, [sel, home]);
  const visible = !!home && open.has(home);
  useEffect(() => {
    if (sel && (hits || visible)) chosen.current?.scrollIntoView({ block: "nearest" });
  }, [sel, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (name: string) => setOpen((o) => (o.has(name) ? new Set([...o].filter((x) => x !== name)) : new Set([...o, name])));
  const row = (s: Step, chapter: string, hit?: StepHit) => {
    const st = s.status ?? "todo";
    const Icon = STATUS_ICON[st];
    const f = facts(s);
    const on = sel === s.id;
    return (
      <li key={s.id} className={`pl-step ${st} ${on ? "on" : ""}`} ref={on ? chosen : undefined}>
        <button className="pl-row" aria-expanded={on} onClick={() => onSelect(on ? null : s.id)}>
          <Icon size={16} className="pl-icon" />
          <span className="pl-title">
            <b>{hit ? s.title : titleUnder(chapter, s)}</b>
            {hit?.inside ? (
              <small className="pl-inside">
                In its tutorial: <Md text={hit.inside} />
              </small>
            ) : (
              s.why && !on && <small>{s.why}</small>
            )}
            {hit && <small className="pl-where">{chapter}</small>}
          </span>
          <span className="pl-facts">
            {next === s.id && <em className="pl-next">Next</em>}
            {f.back && (
              <i title="Back for a short quiz">
                <RotateCcw size={13} />
              </i>
            )}
            {f.level && <em className={`topic-level ${f.level}`}>{LEVEL[f.level]}</em>}
            {f.pages > 0 && (
              <span title={`A tutorial with ${f.pages} pages`}>
                <GraduationCap size={14} /> {f.pages}
              </span>
            )}
          </span>
        </button>
        {on && children}
      </li>
    );
  };

  if (hits)
    return (
      <div className="path-list" style={{ ["--c" as string]: track.colour }}>
        {hits.length ? (
          <>
            <p className="saved pl-found">
              {hits.length === 1 ? "One step" : `${hits.length} steps`} for “{asked.trim()}”
            </p>
            <ol>{hits.map((h) => row(h.step, h.chapter, h))}</ol>
          </>
        ) : (
          <div className="pl-none">
            <p>No step names “{asked.trim()}”. It may go by another name, or be missing from your path.</p>
            <button className="btn small" onClick={() => onAsk(whichPrompt(asked))}>
              <Bot size={13} /> Ask my agent which step it is
            </button>
          </div>
        )}
      </div>
    );
  return (
    <div className="path-list" style={{ ["--c" as string]: track.colour }}>
      {chapters.length === 1 && chapters[0].name === LOOSE && steps.length > 12 && (
        <div className="pl-none">
          <p>The steps on this path have no chapters yet. With chapters you find them faster.</p>
          <button className="btn small" onClick={() => onAsk(chaptersPrompt)} title="It only adds the names of the chapters. Your steps, tutorials and marks stay as they are">
            <Bot size={13} /> Let my agent sort them into chapters
          </button>
        </div>
      )}
      {chapters.map((c) => {
        const done = c.steps.filter((s) => s.status === "done").length;
        const weak = c.steps.filter((s) => facts(s).level === "weak").length;
        const on = open.has(c.name);
        return (
          <section key={c.name} className={`pl-chapter ${on ? "on" : ""}`}>
            <button className="pl-head" aria-expanded={on} onClick={() => flip(c.name)}>
              <ChevronRight size={16} />
              <b>{c.name}</b>
              {c.within && <small>{c.within}</small>}
              <span className="pl-facts">
                {!on && c.steps.some((s) => s.id === next) && <em className="pl-next">Next</em>}
                {weak > 0 && <em className="topic-level weak">{weak} {LEVEL.weak.toLowerCase()}</em>}
                <span>
                  {done} of {c.steps.length} done
                </span>
                <i className="progress">
                  <i style={{ width: `${(100 * done) / c.steps.length}%`, background: track.colour }} />
                </i>
              </span>
            </button>
            {on && <ol>{c.steps.map((s) => row(s, c.name))}</ol>}
          </section>
        );
      })}
    </div>
  );
}
