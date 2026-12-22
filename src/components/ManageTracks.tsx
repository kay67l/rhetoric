import { useEffect, useMemo, useState } from "react";
import { Folder, Search, Wand2 } from "lucide-react";
import { api, type VaultInfo } from "../api";

interface Props {
  vault: VaultInfo;
  onDone: (v: VaultInfo) => void;
}

/** Pick exactly which folders are Tracks, or go back to automatic detection. */
export default function ManageTracks({ vault, onDone }: Props) {
  const [dirs, setDirs] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set(vault.tracks.map((t) => t.rel)));
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.listDirs().then(setDirs).catch(() => setDirs([]));
  }, []);

  const shown = useMemo(() => {
    const f = filter.toLowerCase();
    // Folders inside a chosen Track (its notes/, sources/…) only show when filtering.
    const inTrack = (d: string) => vault.tracks.some((t) => t.rel && d.startsWith(`${t.rel}/`));
    return dirs.filter((d) => (f ? d.toLowerCase().includes(f) : !inTrack(d)));
  }, [dirs, filter, vault]);

  const toggle = (d: string) => {
    const n = new Set(chosen);
    if (n.has(d)) n.delete(d);
    else n.add(d);
    setChosen(n);
  };

  const save = async (list: string[] | null) => {
    setBusy(true);
    try {
      onDone(await api.setTracks(list));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-wrap" style={{ maxWidth: 760 }}>
      <div className="hero">
        <div>
          <h1>Choose Tracks</h1>
          <p>
            Each Track is one course or subject with its own agent. {vault.custom ? "You picked these folders yourself." : "These were found automatically."}
          </p>
        </div>
      </div>
      <div className="row-end" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
        <div className="graph-search" style={{ display: "flex", alignItems: "center", gap: 6, flex: 1 }}>
          <Search size={14} color="var(--muted)" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter folders" style={{ border: 0, outline: "none", background: "none", flex: 1 }} />
        </div>
        <button className="btn" disabled={busy} onClick={() => void save(null)} title="Find course folders by their notes/, sources/, questions/ folders">
          <Wand2 size={15} /> Detect automatically
        </button>
        <button className="btn primary" disabled={busy || chosen.size === 0} onClick={() => void save(dirs.filter((d) => chosen.has(d)))}>
          Use {chosen.size} folders
        </button>
      </div>
      <div className="list dir-list">
        {shown.map((d) => {
          const depth = d.split("/").length - 1;
          const inside = [...chosen].some((c) => c !== d && d.startsWith(`${c}/`));
          return (
            <label key={d} className={`list-row ${inside ? "dim" : ""}`} style={{ paddingLeft: 14 + depth * 18 }}>
              <input type="checkbox" checked={chosen.has(d)} onChange={() => toggle(d)} />
              <Folder size={14} color="var(--muted)" />
              <span>{d.split("/").pop()}</span>
              {inside && <span className="meta">inside a Track</span>}
            </label>
          );
        })}
        {shown.length === 0 && <div className="empty">No folders.</div>}
      </div>
    </div>
  );
}
