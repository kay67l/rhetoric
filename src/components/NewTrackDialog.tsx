import { useState } from "react";
import type { Track } from "../api";
import { groupLabel } from "./Today";

/** Make a new Track: a course folder with sources/, notes/ and questions/ inside. */
export default function NewTrackDialog({ tracks, onCreate, onClose }: { tracks: Track[]; onCreate: (name: string, group: string) => Promise<void>; onClose: () => void }) {
  const groups = [...new Set(tracks.map((t) => t.group).filter(Boolean))];
  const [name, setName] = useState("");
  const [group, setGroup] = useState(groups[0] ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onCreate(name, group);
          } catch (err) {
            setError(String(err));
            setBusy(false);
          }
        }}
      >
        <h2>New Track</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          A Track is one course or subject. Rhetoric makes its folder with <code>sources/</code> for books and PDFs, <code>notes/</code>, <code>questions/</code> and <code>past-questions/</code>.
        </p>
        <div className="field">
          <label>Course or subject name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="MATH 140 Algebra" />
        </div>
        <div className="field">
          <label>Semester or group (optional)</label>
          <input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Sem 1" list="track-groups" />
          <datalist id="track-groups">
            {groups.map((g) => (
              <option key={g} value={g}>
                {groupLabel(g)}
              </option>
            ))}
          </datalist>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="row-end">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim() || busy}>
            {busy ? "Creating…" : "Create Track"}
          </button>
        </div>
      </form>
    </div>
  );
}
