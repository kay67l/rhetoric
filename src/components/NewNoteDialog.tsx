import { useState } from "react";

export default function NewNoteDialog({ folder, onCreate, onClose }: { folder: string; onCreate: (title: string) => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await onCreate(title);
          } catch (err) {
            setError(String(err));
          }
        }}
      >
        <h2>New note</h2>
        <div className="field">
          <label>Title (saved in {folder || "the vault root"})</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder="Integration by parts" />
        </div>
        {error && <div className="error">{error}</div>}
        <div className="row-end">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!title.trim()}>
            Create
          </button>
        </div>
      </form>
    </div>
  );
}
