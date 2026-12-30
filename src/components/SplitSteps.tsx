import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Loader2, Split, X } from "lucide-react";
import { api, type Track } from "../api";
import { SPLIT_FILE, parseSplit, partsOfStep, splitPrompt, type Part, type Step } from "../path";
import { pathGuide } from "../skillGuide";

interface Props {
  track: Track;
  /** The steps that hold more than one topic. */
  big: Step[];
  /** Something hangs on this step already: a tutorial, marks or review days. */
  keeps: (s: Step) => boolean;
  vaultPath: string;
  onAsk: (prompt: string) => void;
  onSplit: (parts: Map<string, Part[]>) => void;
  onClose: () => void;
}

const lines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

/** One topic in each step. The first list comes from the title; the agent can make a finer one.
 *  Rhetoric changes the path itself, so that no tutorial or review gets lost. */
export default function SplitSteps({ track, big, keeps, vaultPath, onAsk, onSplit, onClose }: Props) {
  const [said, setSaid] = useState<Record<string, string>>(() => Object.fromEntries(big.map((s) => [s.id, partsOfStep(s).map((p) => p.title).join("\n")])));
  const [waiting, setWaiting] = useState(false);
  const [from, setFrom] = useState(0); // how many steps the agent's list has
  const why = useRef(new Map<string, string>());
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(async () => {
      const list = parseSplit(await api.readText(SPLIT_FILE).catch(() => ""));
      const got = big.filter((s) => (list.get(s.id)?.length ?? 0) > 1);
      if (!got.length) return;
      for (const s of got) for (const p of list.get(s.id)!) if (p.why) why.current.set(p.title, p.why);
      setSaid((old) => ({ ...old, ...Object.fromEntries(got.map((s) => [s.id, list.get(s.id)!.map((p) => p.title).join("\n")])) }));
      setFrom(got.reduce((n, s) => n + list.get(s.id)!.length, 0));
      // it may still be writing the other ones
      if (got.length === big.length) setWaiting(false);
    }, 1200);
    return () => window.clearInterval(id);
  }, [waiting, big]);
  const ready = useMemo(() => big.filter((s) => lines(said[s.id] ?? "").length > 1), [big, said]);
  const count = ready.reduce((n, s) => n + lines(said[s.id]).length, 0);
  const finer = async () => {
    setWaiting(true);
    setFrom(0);
    // an old list must not be taken for the new one
    await api.writeText(SPLIT_FILE, "").catch(() => undefined);
    onAsk(splitPrompt(vaultPath, track, big, await pathGuide(vaultPath, track)));
  };
  return (
    <section className="card static path-split" aria-label="Split into smaller steps">
      <div className="row-between" style={{ margin: 0 }}>
        <h3>
          <Split size={16} /> One topic in each step
        </h3>
        <button className="icon-btn" title="Close" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <p>Each line below becomes its own step, with its own full tutorial. Change the lines as you like.</p>
      {big.map((s, i) => (
        <label key={s.id} className="split-one">
          <b>{s.title}</b>
          <textarea placeholder="One topic on each line" autoFocus={i === 0} rows={Math.min(12, Math.max(3, lines(said[s.id] ?? "").length + 1))} value={said[s.id] ?? ""} onChange={(e) => setSaid({ ...said, [s.id]: e.target.value })} />
          <small>{keeps(s) ? "This step stays, behind the new ones, as the one that puts them together. Its tutorial, marks and review days stay with it." : "The new steps take its place."}</small>
        </label>
      ))}
      {waiting && (
        <div className="tut-writing">
          <Loader2 size={15} className="spin" />
          <span>Your agent looks in your outline, notes and good textbooks for what belongs in {big.length > 1 ? "each step" : "this step"}. Its list appears here.</span>
          <div className="spacer" />
          <button className="btn small ghost" onClick={() => setWaiting(false)}>
            Stop waiting
          </button>
        </div>
      )}
      {from > 0 && !waiting && <div className="ok-line">This is your agent's list, with {from} steps. Nothing on your path has changed yet.</div>}
      <div className="split-foot">
        <button
          className="btn primary"
          disabled={!ready.length || waiting}
          onClick={() => onSplit(new Map(ready.map((s) => [s.id, lines(said[s.id]).map((title) => ({ title, why: why.current.get(title) }))])))}
        >
          <Split size={14} /> Make {count || "the"} steps
        </button>
        {!waiting && (
          <button className="btn" onClick={() => void finer()} title="It adds what the title doesn't say. Your path only changes when you press the button beside this one">
            <Bot size={14} /> {from ? "Ask my agent again" : "Let my agent make a finer list"}
          </button>
        )}
      </div>
    </section>
  );
}
