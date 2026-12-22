import { useRef, useState } from "react";
import { Inbox } from "lucide-react";
import { readShared, type SharedNote } from "../share";

export default function NewNoteDialog({ folder, onCreate, onFriend, onClose }: { folder: string; onCreate: (title: string) => Promise<void>; onFriend: (note: SharedNote) => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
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
          <button type="button" className="btn ghost friend-pick" title="Open a file a friend made with Share, or any Markdown note" onClick={() => file.current?.click()}>
            <Inbox size={15} /> Add a note from a friend
          </button>
          <input
            ref={file}
            type="file"
            accept=".html,.htm,.md,.markdown,.txt"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) readShared(f).then(onFriend, (err) => setError(String((err as Error).message ?? err)));
            }}
          />
          <span className="spacer" />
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
