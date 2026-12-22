import { useEffect, useRef, useState } from "react";
import type { Track } from "../api";
import { drawShared, keepShared, type SharedNote } from "../share";

const folderOf = (t: Track) => t.notes ?? (t.rel ? `${t.rel}/notes` : "notes");

/** Look at a note a friend sent, choose a Track, and keep it there. */
export default function FriendNote({ note, tracks, trackId, onKept, onClose }: { note: SharedNote; tracks: Track[]; trackId?: string; onKept: (rel: string) => void; onClose: () => void }) {
  const [to, setTo] = useState(trackId ?? tracks[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page.current) void drawShared(note, page.current);
  }, [note]);
  const day = new Date(`${note.on}T12:00`).toLocaleDateString([], { day: "numeric", month: "long" });

  return (
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog friend-note"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          const t = tracks.find((x) => x.id === to);
          setBusy(true);
          try {
            onKept(await keepShared(note, t ? folderOf(t) : ""));
          } catch (err) {
            setError(String((err as Error).message ?? err));
            setBusy(false);
          }
        }}
      >
        <h2>{note.title}</h2>
        <p>{note.by ? `From ${note.by}, shared on ${day}.` : `Shared on ${day}.`} Read it before you add it.</p>
        <div className="friend-page" onClick={(e) => (e.target as HTMLElement).closest("a") && e.preventDefault()}>
          <div className="prose" ref={page} />
        </div>
        {tracks.length > 0 && (
          <div className="field">
            <label htmlFor="friend-track">Add it to the notes of</label>
            <select id="friend-track" value={to} onChange={(e) => setTo(e.target.value)}>
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {error && <div className="error">{error}</div>}
        <div className="row-end">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy} autoFocus>
            Add to my notes
          </button>
        </div>
      </form>
    </div>
  );
}
