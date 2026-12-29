import Logo from "./Logo";
import { useEffect, useState } from "react";
import { newLabCount } from "./LabSuggestions";
import { Bot, CalendarDays, ChevronDown, ChevronRight, FlaskConical, Flower2, FolderCog, FolderOpen, Plus, GraduationCap, PenLine, Layers, Network, Search, Settings as Cog, Sun, Wrench } from "lucide-react";
import type { Track, VaultInfo } from "../api";
import { groupLabel, groupTracks } from "./Today";
import { TimerNavButton } from "./FocusTimer";

interface Props {
  vault: VaultInfo;
  activeTrack: string | null;
  view: string;
  agentOpen: boolean;
  onView: (v: string) => void;
  onTrack: (id: string) => void;
  onSearch: () => void;
  onAgent: () => void;
  onChangeVault: () => void;
  onNewTrack: () => void;
  onNavigate?: () => void;
}

export function TrackDot({ track, size = 10 }: { track: Track; size?: number }) {
  return <span className="dot" style={{ background: track.colour, width: size, height: size }} />;
}

const NAV = [
  { id: "today", label: "Today", icon: Sun },
  { id: "practice", label: "Practice", icon: Layers },
  { id: "schedule", label: "Schedule", icon: CalendarDays },
  { id: "mind", label: "Mind", icon: Network },
  { id: "ink", label: "Ink", icon: PenLine },
  { id: "skills", label: "Skills", icon: GraduationCap },
  { id: "toolkit", label: "Toolkit", icon: Wrench },
  { id: "labs", label: "Labs", icon: FlaskConical },
];

export default function Sidebar(p: Props) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [labsNew, setLabsNew] = useState(newLabCount);
  useEffect(() => {
    const f = () => setLabsNew(newLabCount());
    window.addEventListener("rhetoric-labs", f);
    return () => window.removeEventListener("rhetoric-labs", f);
  }, []);
  const groups = groupTracks(p.vault.tracks);
  const onTrackView = p.view === "track" || p.view === "page";
  return (
    <aside className="sidebar" onClick={(e) => (e.target as HTMLElement).closest(".nav-item") && p.onNavigate?.()}>
      <div className="brand">
        <Logo size={32} />
        <div>
          rhetoric
          <small>{p.vault.name}</small>
        </div>
      </div>
      {NAV.map((n) => (
        <button key={n.id} className={`nav-item ${p.view === n.id ? "active" : ""}`} onClick={() => p.onView(n.id)}>
          <n.icon size={16} /> {n.label}
          {n.id === "labs" && labsNew > 0 && <span className="new-badge">{labsNew} new</span>}
        </button>
      ))}
      <button className="nav-item" onClick={p.onSearch}>
        <Search size={16} /> Search <span className="kbd">Ctrl K</span>
      </button>
      <button className={`nav-item ${p.agentOpen ? "active" : ""}`} onClick={p.onAgent}>
        <Bot size={16} /> Agent <span className="kbd">Ctrl J</span>
      </button>
      <TimerNavButton />
      <button className={`nav-item ${p.view === "meditate" ? "active" : ""}`} onClick={() => p.onView("meditate")}>
        <Flower2 size={16} /> Meditate
      </button>

      <div className="nav-section">
        Tracks
        <button className="icon-btn" title="New Track" onClick={p.onNewTrack}>
          <Plus size={14} />
        </button>
        <button className="icon-btn" title="Choose which folders are Tracks" onClick={() => p.onView("tracks")}>
          <FolderCog size={14} />
        </button>
      </div>
      {p.vault.tracks.length === 0 && (
        <div className="empty">
          No Tracks yet.{" "}
          <button className="link-btn" onClick={p.onNewTrack}>
            Make your first one
          </button>
        </div>
      )}
      {groups.map(([g, list]) => {
        const isClosed = closed.has(g);
        return (
          <div key={g}>
            {g && groups.length > 0 && (
              <button
                className="nav-group"
                onClick={() => {
                  const n = new Set(closed);
                  if (isClosed) n.delete(g);
                  else n.add(g);
                  setClosed(n);
                }}
              >
                {isClosed ? <ChevronRight size={13} /> : <ChevronDown size={13} />} {groupLabel(g)}
              </button>
            )}
            {!isClosed &&
              list.map((t) => (
                <button
                  key={t.id}
                  className={`nav-item ${p.activeTrack === t.id && onTrackView ? "active" : ""}`}
                  onClick={() => p.onTrack(t.id)}
                  title={t.rel || p.vault.name}
                >
                  <TrackDot track={t} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                </button>
              ))}
          </div>
        );
      })}

      <div className="sidebar-foot">
        <button className={`nav-item ${p.view === "settings" ? "active" : ""}`} onClick={() => p.onView("settings")}>
          <Cog size={16} /> Settings
        </button>
        <button className="nav-item" onClick={p.onChangeVault}>
          <FolderOpen size={16} /> Open another vault
        </button>
        <div className="vault-name" title={p.vault.path}>
          {p.vault.path}
        </div>
      </div>
    </aside>
  );
}
