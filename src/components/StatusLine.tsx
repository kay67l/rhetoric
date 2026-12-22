import { useEffect, useState } from "react";
import { Bot, FileText, FolderGit2, Timer } from "lucide-react";
import type { Track } from "../api";
import { secondsLeft, useTimer } from "./FocusTimer";

const mmss = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/** Editor-style status bar along the bottom. */
export default function StatusLine({ vaultPath, track, openRel, agentOpen, onAgent }: { vaultPath: string; track?: Track; openRel: string | null; agentOpen: boolean; onAgent: () => void }) {
  const t = useTimer();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const ext = openRel ? (/\.([^./]+)$/.exec(openRel)?.[1] ?? "").toUpperCase() : "";
  return (
    <div className="status-line">
      <span className="sl-item sl-accent">RHETORIC</span>
      <span className="sl-item" title={vaultPath}>
        <FolderGit2 size={12} /> {vaultPath.split("/").pop()}
      </span>
      {track && (
        <span className="sl-item">
          <span className="dot" style={{ background: track.colour, width: 7, height: 7 }} /> {track.rel || track.name}
        </span>
      )}
      {openRel && (
        <span className="sl-item">
          <FileText size={12} /> {openRel.split("/").pop()}
        </span>
      )}
      <span className="spacer" />
      {(t.s.endsAt || t.s.float) && (
        <span className="sl-item" style={{ color: t.s.endsAt ? "var(--accent)" : undefined }}>
          <Timer size={12} /> {t.s.phase} {mmss(secondsLeft(t.s))}
        </span>
      )}
      <button className="sl-item" onClick={onAgent}>
        <Bot size={12} /> agent {agentOpen ? "open" : "closed"}
      </button>
      {ext && <span className="sl-item">{ext === "MD" ? "Markdown" : ext}</span>}
      <span className="sl-item">UTF-8</span>
      <span className="sl-item">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
    </div>
  );
}
