import Logo from "./Logo";
import { FolderOpen } from "lucide-react";

export default function Welcome({ onPick, error, busy }: { onPick: () => void; error: string | null; busy: boolean }) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <Logo size={64} />
        <h1>Rhetoric</h1>
        <p>
          Open your Obsidian vault or any folder of Markdown files. Each subject folder becomes a Track, and its agent can read every source, wiki page and note inside it.
        </p>
        <button className="btn primary" onClick={onPick} disabled={busy} style={{ padding: "10px 18px", fontSize: 15 }}>
          <FolderOpen size={17} /> {busy ? "Opening…" : "Open a vault"}
        </button>
        <p className="saved">
          Starting fresh? Make an empty folder (for example "Uni") and open it. Rhetoric walks you through making your first Track.
        </p>
        <p className="saved">Your files stay where they are. Obsidian keeps working on the same folder.</p>
        {error && <div className="error">{error}</div>}
      </div>
    </div>
  );
}
