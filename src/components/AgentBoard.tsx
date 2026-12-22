import { useEffect, useRef, useState } from "react";
import { Contrast, Eraser, PenLine, Presentation, Save, Sparkles, X } from "lucide-react";
import { api, type Track } from "../api";
import { ON_BOARD } from "../board";
import { turnBoard, useBoardFace } from "../boardFace";
import { renderMarkdown } from "../markdown";
import { NOW_FILE } from "../viewing";

let mermaidReady: Promise<typeof import("mermaid").default> | null = null;
function loadMermaid() {
  mermaidReady ??= import("mermaid").then((m) => {
    m.default.initialize({ startOnLoad: false, theme: "neutral", look: "handDrawn", fontFamily: "Caveat Variable, cursive", securityLevel: "strict" });
    return m.default;
  });
  return mermaidReady;
}
let diagramN = 0;

/** Watches the board while `on`; returns its text (null until first read). */
export function useBoardText(on: boolean) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const tick = () =>
      api
        .readBoard()
        .then((t) => alive && setText((old) => (old === t ? old : t)))
        .catch(() => alive && setText((old) => (old === "" ? old : "")));
    void tick();
    const id = window.setInterval(tick, 700);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [on]);
  return text;
}

interface Props {
  text: string;
  vaultPath: string;
  track?: Track;
  onAsk: (prompt: string) => void;
  onClose: () => void;
  onToast: (m: string) => void;
}

export default function AgentBoard({ text, vaultPath, track, onAsk, onClose, onToast }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<{ text: string; n: number }>({ text: "", n: 0 });
  const face = useBoardFace();
  const [hand, setHand] = useState(() => localStorage.getItem("rhetoric.boardHand") !== "off");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const old = prev.current.text;
    const grew = !!old && text.startsWith(old.slice(0, Math.max(0, old.length - 40)));
    const keep = grew ? prev.current.n : 0;
    el.innerHTML = renderMarkdown(text).html;
    const kids = [...el.children] as HTMLElement[];
    // Animate only what is new since the last read, so the board "writes" as the agent goes.
    let k = 0;
    kids.forEach((c, i) => {
      if (i >= keep) {
        c.classList.add("ink-in");
        c.style.animationDelay = `${k++ * 140}ms`;
      }
    });
    prev.current = { text, n: kids.length };
    const blocks = el.querySelectorAll<HTMLElement>("pre > code.language-mermaid");
    if (blocks.length)
      void loadMermaid().then(async (m) => {
        for (const code of blocks) {
          const pre = code.parentElement!;
          const box = document.createElement("div");
          box.className = "board-diagram";
          try {
            const { svg } = await m.render(`board-d${++diagramN}`, code.textContent ?? "");
            box.innerHTML = svg;
          } catch {
            box.textContent = "This diagram has a mistake in it. Ask the agent to fix it.";
          }
          box.className = `${box.className} ${pre.className}`;
          pre.replaceWith(box);
        }
      });
    el.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [text]);

  const save = async () => {
    const title = /^#\s+(.+)$/m.exec(text)?.[1]?.replace(/[\\/:*?"<>|#^[\]]/g, "").trim() || "Board";
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "");
    const dir = track?.notes ?? (track?.rel ? `${track.rel}/notes` : "notes");
    const rel = `${dir}/${title} (${stamp}).md`;
    await api.writeText(rel, text);
    onToast(`Saved to ${rel.split("/").slice(-2).join("/")}`);
  };

  return (
    <section className={`agent-board ${face} ${hand ? "hand" : ""}`}>
      <div className="board-head">
        <Presentation size={16} /> <b>Board</b>
        <span className="board-live" title="Updates as the agent writes">
          live
        </span>
        <div className="spacer" />
        <button
          className={`icon-btn ${hand ? "on" : ""}`}
          title="Handwriting"
          onClick={() => {
            localStorage.setItem("rhetoric.boardHand", hand ? "off" : "on");
            setHand(!hand);
          }}
        >
          <PenLine size={15} />
        </button>
        <button className="icon-btn" title={face === "black" ? "Turn it into a whiteboard" : "Turn it into a blackboard"} onClick={turnBoard}>
          <Contrast size={15} />
        </button>
        <button className="icon-btn" title="Save this board to your notes" disabled={!text.trim()} onClick={() => void save()}>
          <Save size={15} />
        </button>
        <button className="icon-btn" title="Clear the board" disabled={!text.trim()} onClick={() => void api.clearBoard()}>
          <Eraser size={15} />
        </button>
        <button className="icon-btn" title="Close the board" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="board-paper">
        {!text.trim() && (
          <div className="board-empty">
            <p>The agent writes here while it explains: working step by step, equations, diagrams and sketches.</p>
            <p>
              Try: <i>"Solve question 2 on the board"</i> or <i>"Draw how Kirchhoff's laws work"</i>.
            </p>
            <button className="btn small primary" onClick={() => onAsk(`Read ${vaultPath.replace(/[\\/]$/, "")}/${NOW_FILE} to see what I have open and anything I highlighted, then explain it to me step by step.${ON_BOARD}`)}>
              <Sparkles size={13} /> Explain what I'm reading on the board
            </button>
          </div>
        )}
        <div ref={ref} className="prose board-ink" />
      </div>
    </section>
  );
}
