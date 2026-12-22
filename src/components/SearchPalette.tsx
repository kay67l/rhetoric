import { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import { FileText, Search } from "lucide-react";
import { api, prefixOf, trackOf, type Hit, type Track } from "../api";

interface Props {
  tracks: Track[];
  current?: Track;
  onOpen: (rel: string) => void;
  onClose: () => void;
}

export default function SearchPalette({ tracks, current, onOpen, onClose }: Props) {
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"all" | "track">(current ? "track" : "all");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    const prefix = scope === "track" && current ? prefixOf(current) : "";
    let live = true;
    const t = window.setTimeout(async () => {
      const r = q.trim()
        ? await api.search(q, prefix).catch(() => [])
        : (await api.recent(prefix, 12).catch(() => [])).map((f) => ({ rel: f.rel, title: f.title, snippet: "" }));
      if (live) {
        setHits(r);
        setSel(0);
      }
    }, 90);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q, scope, current]);

  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter" && hits[sel]) {
      onOpen(hits[sel].rel);
      onClose();
    } else if (e.key === "Tab" && current) {
      e.preventDefault();
      setScope((s) => (s === "all" ? "track" : "all"));
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} onKeyDown={key}>
        <div className="palette-input">
          <Search size={18} color="var(--muted)" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes, wiki pages and sources…" />
          {current && (
            <div className="segmented">
              <button className={scope === "track" ? "on" : ""} onClick={() => setScope("track")}>
                {current.name}
              </button>
              <button className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>
                All
              </button>
            </div>
          )}
        </div>
        <div className="palette-list">
          {hits.length === 0 && <div className="empty">{q ? "No matches." : "No pages yet."}</div>}
          {hits.map((h, i) => {
            const t = trackOf(tracks, h.rel);
            return (
              <button
                key={h.rel}
                className={`palette-item ${i === sel ? "on" : ""}`}
                onMouseEnter={() => setSel(i)}
                onClick={() => {
                  onOpen(h.rel);
                  onClose();
                }}
              >
                <div className="t">
                  {t ? <span className="dot" style={{ background: t.colour }} /> : <FileText size={14} />}
                  {h.title}
                </div>
                <div className="p">{h.rel}</div>
                {h.snippet && <div className="s" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(h.snippet, { ALLOWED_TAGS: ["mark"] }) }} />}
              </button>
            );
          })}
        </div>
        <div className="palette-foot">
          <span>↑↓ move</span>
          <span>Enter open</span>
          {current && <span>Tab switch scope</span>}
          <span>Esc close</span>
        </div>
      </div>
    </div>
  );
}
