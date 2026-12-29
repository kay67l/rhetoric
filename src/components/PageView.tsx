import { ON_BOARD, openBoard } from "../board";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, Layers, Lightbulb, Mic, X } from "lucide-react";
import { api, isMarkdown, type FileRef, type Track } from "../api";
import MarkdownEditor from "./MarkdownEditor";
import Preview from "./Preview";
import FileView from "./FileView";
import MapEditor from "./MapEditor";
import { isMap } from "../maps";
import { GUESSES } from "../guess";
import { followNote } from "../place";
import { askedFor, cardsRequest, EXPLAINED, LEFT_OUT, offerExplain } from "../chapter";

export type Mode = "read" | "edit" | "split";

interface Props {
  rel: string;
  track?: Track;
  mode: Mode;
  changed: { rels: string[]; n: number };
  onOpen: (rel: string) => void;
  onAsk: (prompt: string) => void;
  onSaved: () => void;
  onHistory: () => void;
}

function headings(text: string) {
  const out: { level: number; text: string }[] = [];
  let inCode = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) inCode = !inCode;
    const m = !inCode && /^(#{1,4})\s+(.+)/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, "") });
  }
  return out;
}

const topicOf = (text: string) => /^#\s+Explained aloud:\s*(.+)$/m.exec(text)?.[1].trim() ?? "";

export default function PageView({ rel, track, mode, changed, onOpen, onAsk, onSaved, onHistory }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"saved" | "editing" | "saving">("saved");
  const [backlinks, setBacklinks] = useState<FileRef[]>([]);
  const [ask, setAsk] = useState<{ x: number; y: number; text: string } | null>(null);
  const [outside, setOutside] = useState(false); // another program changed it while it was open
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<string>("");
  const readRef = useRef<HTMLDivElement>(null);
  const md = isMarkdown(rel);
  const explained = EXPLAINED.test(rel);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    setStatus("saving");
    await api.writeText(rel, latest.current);
    dirty.current = false;
    setStatus("saved");
    onSaved();
  }, [rel, onSaved]);

  // Load the file when it changes.
  useEffect(() => {
    setText(null);
    setError(null);
    dirty.current = false;
    if (md) {
      api.readText(rel).then((t) => {
        latest.current = t;
        setText(t);
      }).catch((e) => setError(String(e)));
    }
    api.backlinks(rel).then(setBacklinks).catch(() => setBacklinks([]));
  }, [rel, md]);

  // Save pending edits before switching away.
  useEffect(() => {
    const now = () => void flush();
    window.addEventListener("rhetoric-flush", now); // the app is about to restart
    return () => {
      window.removeEventListener("rhetoric-flush", now);
      now();
    };
  }, [flush]);

  // Reload if another program (Obsidian, the agent) changed this file.
  useEffect(() => {
    if (changed.n === 0) return;
    api.backlinks(rel).then(setBacklinks).catch(() => undefined);
    if (!changed.rels.includes(rel)) return;
    if (md && !dirty.current) {
      api.readText(rel).then((t) => {
        if (!dirty.current && t !== latest.current) {
          latest.current = t;
          setText(t);
          setOutside(!explained && !GUESSES.test(rel)); // there the agent is meant to write
        }
      }).catch(() => undefined);
    }
  }, [changed.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const onChange = (v: string) => {
    latest.current = v;
    dirty.current = true;
    setText(v);
    setStatus("editing");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 700);
  };

  const openLink = async (target: string) => {
    const r = await api.resolveLink(target, rel);
    if (r) onOpen(r);
    else {
      // Obsidian creates the page on click; do the same, next to this file.
      const dir = rel.split("/").slice(0, -1).join("/");
      const made = await api.createNote(dir, target.split("/").pop() ?? target).catch(() => null);
      if (made) onOpen(made);
    }
  };

  const onMouseUp = () => {
    const sel = window.getSelection();
    const t = sel?.toString().trim() ?? "";
    if (!sel || t.length < 3 || !readRef.current?.contains(sel.anchorNode)) {
      setAsk(null);
      return;
    }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    setAsk({ x: r.left + r.width / 2, y: r.top - 6, text: t });
  };

  // The two buttons go when the marked words do.
  useEffect(() => {
    if (!ask) return;
    const f = () => !window.getSelection()?.toString().trim() && setAsk(null);
    document.addEventListener("selectionchange", f);
    return () => document.removeEventListener("selectionchange", f);
  }, [ask]);

  const askAbout = (kind: "explain" | "simpler") => {
    if (!ask) return;
    const passage = ask.text.replace(/\s+/g, " ").slice(0, 1200);
    const how = kind === "explain" ? "Explain this passage" : "Explain this passage more simply, with an example";
    openBoard();
    onAsk(`${how} from ${rel}, using this track's wiki and sources and citing pages: "${passage}".${ON_BOARD}`);
    setAsk(null);
    window.getSelection()?.removeAllRanges();
  };

  // Read mode scrolls the page area; Split scrolls its own half.
  const loaded = text !== null;
  useEffect(() => {
    if (!md || !loaded || mode === "edit") return;
    const el = mode === "split" ? readRef.current : readRef.current?.closest<HTMLElement>(".page-main");
    if (el) return followNote(el, rel);
  }, [md, loaded, mode, rel]);

  const outline = useMemo(() => (text ? headings(text) : []), [text]);

  const askFloat = ask && (
    <div className="ask-float" style={{ left: ask.x, top: ask.y }} onMouseDown={(e) => e.preventDefault()}>
      <button className="btn small primary" onClick={() => askAbout("explain")}>
        <Bot size={14} /> Ask the agent
      </button>
      <button className="btn small" onClick={() => askAbout("simpler")}>
        <Lightbulb size={14} /> Simpler
      </button>
    </div>
  );

  if (isMap(rel)) return <MapEditor rel={rel} track={track} onAsk={onAsk} />;
  if (!md) {
    return (
      <div ref={readRef} onMouseUp={onMouseUp} style={{ height: "100%" }}>
        <FileView rel={rel} track={track} onAsk={onAsk} onOpen={onOpen} />
        {askFloat}
      </div>
    );
  }

  if (error) return <div className="page-wrap error">{error}</div>;
  if (text === null) return <div className="page-wrap empty">Loading…</div>;

  const read = (
    <div ref={readRef} onMouseUp={onMouseUp}>
      <Preview text={text} rel={rel} onOpenLink={openLink} />
    </div>
  );
  const edit = <MarkdownEditor key={rel} rel={rel} value={text} onChange={onChange} />;

  return (
    <div className="page-layout" style={{ ["--track" as string]: track?.colour }}>
      <div className="page-main" data-mode={mode}>
        {explained && (
          <div className="outside-note explained-bar">
            {LEFT_OUT.test(text) ? (
              <button className="btn small primary" onClick={() => onAsk(cardsRequest({ track, title: topicOf(text) }, "", ` about what is under "### Left out" and "### Not right" in ${rel}`))}>
                <Layers size={13} /> Make flashcards from what I left out
              </button>
            ) : (
              <>
                <span>What you left out appears below when your agent has compared it, and is read aloud if voice is on.</span>
                <button className="btn small" onClick={() => void askedFor(rel).then(onAsk)} title="If the agent wasn't ready, or didn't answer">
                  <Bot size={13} /> Ask it again
                </button>
              </>
            )}
            <button className="btn small" onClick={() => offerExplain({ track, title: topicOf(text) })}>
              <Mic size={13} /> Explain it again
            </button>
          </div>
        )}
        {outside && (
          <div className="outside-note">
            <span>The agent or another program changed this note.</span>
            <button className="btn small" onClick={() => { setOutside(false); onHistory(); }}>
              See what changed
            </button>
            <button className="icon-btn" title="Hide" onClick={() => setOutside(false)}>
              <X size={13} />
            </button>
          </div>
        )}
        {mode === "read" && read}
        {mode === "edit" && edit}
        {mode === "split" && (
          <div className="page-split">
            {edit}
            {read}
          </div>
        )}
      </div>
      <aside className="page-side">
        <div className="saved" style={{ marginBottom: 14 }}>
          {status === "saved" ? "All changes saved" : status === "saving" ? "Saving…" : "Editing…"}
        </div>
        {outline.length > 1 && (
          <>
            <h4>On this page</h4>
            {outline.map((h, i) => (
              <div key={i} className="side-link outline-link" style={{ ["--lvl" as string]: h.level - 1 }}>
                {h.text}
              </div>
            ))}
            <div style={{ height: 16 }} />
          </>
        )}
        <h4>Linked from</h4>
        {backlinks.length === 0 && <div className="saved">No pages link here yet.</div>}
        {backlinks.map((b) => (
          <button key={b.rel} className="side-link" onClick={() => onOpen(b.rel)}>
            {b.title}
            <small>{b.rel}</small>
          </button>
        ))}
      </aside>
      {askFloat}
    </div>
  );
}
