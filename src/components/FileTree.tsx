import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, File, FileText, Folder, Image } from "lucide-react";
import { api, isImage, isMarkdown, type Entry } from "../api";

interface Props {
  root: string;
  activeRel?: string | null;
  refreshKey: number;
  onOpen: (rel: string) => void;
}

function Node({ e, depth, activeRel, onOpen }: { e: Entry; depth: number; activeRel?: string | null; onOpen: (r: string) => void }) {
  const [open, setOpen] = useState(depth < 1 || (!!activeRel && activeRel.startsWith(`${e.rel}/`)));
  const pad = { paddingLeft: 8 + depth * 14 };
  if (e.is_dir) {
    return (
      <>
        <button className="tree-row" style={pad} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <Folder size={14} />
          <span>{e.name}</span>
        </button>
        {open && e.children.map((c) => <Node key={c.rel} e={c} depth={depth + 1} activeRel={activeRel} onOpen={onOpen} />)}
      </>
    );
  }
  const Icon = isMarkdown(e.rel) ? FileText : isImage(e.rel) ? Image : File;
  return (
    <button className={`tree-row ${activeRel === e.rel ? "active" : ""}`} style={{ paddingLeft: 22 + depth * 14 }} onClick={() => onOpen(e.rel)}>
      <Icon size={14} />
      <span>{e.name.replace(/\.md$/i, "")}</span>
    </button>
  );
}

export default function FileTree({ root, activeRel, refreshKey, onOpen }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.listTree(root).then(setEntries).catch((e) => setError(String(e)));
  }, [root, refreshKey]);
  if (error) return <div className="error">{error}</div>;
  if (!entries) return <div className="empty">Loading…</div>;
  if (entries.length === 0) return <div className="empty">This folder is empty.</div>;
  return (
    <div className="tree">
      {entries.map((e) => (
        <Node key={e.rel} e={e} depth={0} activeRel={activeRel} onOpen={onOpen} />
      ))}
    </div>
  );
}
