import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { History, RotateCcw, X } from "lucide-react";
import { api, type Version } from "../api";
import { diffRows } from "../diff";
import Preview from "./Preview";

const BY: Record<Version["by"], string> = {
  you: "Before you edited it",
  other: "Before the agent or another program changed it",
  restore: "Before you brought back an older version",
  deleted: "Before it was deleted",
};

export function when(at: number) {
  const d = new Date(at);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(new Date()) - day(d)) / 86_400_000);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (ago === 0) return `Today, ${time}`;
  if (ago === 1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short", ...(ago > 300 ? { year: "numeric" as const } : {}) })}, ${time}`;
}

interface Props {
  /** The note, or null for the notes deleted under `prefix`. */
  rel: string | null;
  prefix?: string;
  onRestored: (rel: string) => void;
  onClose: () => void;
}

/** Older versions of a note: what changed since, and a way back. */
export default function HistoryDialog({ rel, prefix = "", onRestored, onClose }: Props) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [now, setNow] = useState("");
  const [sel, setSel] = useState<Version | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [whole, setWhole] = useState(rel === null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.dispatchEvent(new Event("rhetoric-flush")); // save what is being typed first
    let alive = true;
    const t = window.setTimeout(async () => {
      try {
        const [v, n] = await Promise.all([rel === null ? api.historyDeleted(prefix) : api.history(rel), rel === null ? "" : api.readText(rel).catch(() => "")]);
        if (!alive) return;
        setNow(n);
        setVersions(v);
        setSel(v[0] ?? null);
      } catch (e) {
        if (alive) setError(String(e));
      }
    }, 120);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => {
      alive = false;
      window.clearTimeout(t);
      window.removeEventListener("keydown", esc, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sel) return;
    let alive = true;
    setText(null);
    api.historyText(sel.id).then((t) => alive && setText(t)).catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [sel]);

  const rows = useMemo(() => (text === null || whole ? [] : diffRows(text, now)), [text, now, whole]);
  const changed = rows.some((r) => r.kind === "old" || r.kind === "new");

  const restore = async () => {
    if (!sel) return;
    setBusy(true);
    try {
      onRestored(await api.historyRestore(sel.id));
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return createPortal(
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog history-dialog" role="dialog" aria-label={rel === null ? "Deleted notes" : "History"} onMouseDown={(e) => e.stopPropagation()}>
        <div className="history-head">
          <h2>
            <History size={18} /> {rel === null ? "Deleted notes" : "History"}
          </h2>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>
        {versions?.length === 0 && (
          <p>
            {rel === null
              ? "No deleted notes here. A note you delete can be brought back for about six months."
              : "No older versions yet. From now on Rhetoric keeps the note as it was before each change, also when the agent makes it."}
          </p>
        )}
        {!!versions?.length && (
          <div className="history-body">
            <div className="history-list">
              {versions.map((v) => (
                <button key={v.id} className={sel?.id === v.id ? "on" : ""} onClick={() => setSel(v)}>
                  <b>{rel === null ? v.title : when(v.at)}</b>
                  <small>{rel === null ? `Deleted ${when(v.at).replace(/^[TY]/, (c) => c.toLowerCase())}` : BY[v.by]}</small>
                </button>
              ))}
            </div>
            <div className="history-view">
              {rel !== null && (
                <div className="history-bar">
                  <div className="segmented">
                    <button className={whole ? "" : "on"} onClick={() => setWhole(false)}>
                      What changed since
                    </button>
                    <button className={whole ? "on" : ""} onClick={() => setWhole(true)}>
                      The whole version
                    </button>
                  </div>
                  {!whole && changed && (
                    <span className="history-key">
                      <i className="old">only in this version</i> <i className="new">only in the note now</i>
                    </span>
                  )}
                </div>
              )}
              <div className="history-text">
                {text === null ? (
                  <div className="empty">Loading…</div>
                ) : whole ? (
                  <Preview text={text} rel={sel!.rel} onOpenLink={() => undefined} />
                ) : !changed ? (
                  <div className="empty">This version is the same as the note now.</div>
                ) : (
                  rows.map((r, i) =>
                    r.kind === "gap" ? (
                      <div key={i} className="dl gap">
                        {r.lines} lines are the same
                      </div>
                    ) : r.kind === "same" ? (
                      <div key={i} className="dl">
                        {r.text || " "}
                      </div>
                    ) : (
                      <div key={i} className={`dl ${r.kind}`}>
                        {r.words.map((w, k) => (w.kind === "same" ? <span key={k}>{w.text}</span> : <mark key={k}>{w.text || " "}</mark>))}
                      </div>
                    ),
                  )
                )}
              </div>
            </div>
          </div>
        )}
        {error && <div className="error">{error}</div>}
        {!!versions?.length && (
          <div className="row-end">
            {rel !== null && <small className="history-note">What the note says now is kept in the list too.</small>}
            <button className="btn primary" disabled={!sel || text === null || busy || (rel !== null && text.trimEnd() === now.trimEnd())} onClick={() => void restore()}>
              <RotateCcw size={15} /> {rel === null ? "Bring this note back" : "Bring this version back"}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
