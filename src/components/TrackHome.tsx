import { useEffect, useLayoutEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Archive, Upload, Folder, MessageCircleQuestion, Shapes, Waypoints, BookOpen, Bot, FilePlus2, FileText, Library, ListChecks, Pencil, ScrollText, Settings2, Trash2 } from "lucide-react";
import { api, prefixOf, type Entry, type FileRef, type Track } from "../api";
import Balance from "./Balance";
import FileTree from "./FileTree";
import Skills from "./Skills";
import PracticeTabs, { type PracticeIntent } from "./PracticeTabs";
import MindGraph from "./MindGraph";
import Maps from "./Maps";
import PathView from "./PathView";
import GeminiMenu from "./GeminiMenu";
import Ink from "./Ink";

interface Props {
  track: Track;
  tracks: Track[];
  vaultPath: string;
  refreshKey: number;
  onAsk: (prompt: string, track?: Track) => void;
  initialTab?: Tab;
  /** Called when another tab or folder is shown. */
  onTab?: (tab: Tab, folder: string) => void;
  practiceIntent?: PracticeIntent | null;
  onOpen: (rel: string) => void;
  onNewNote: () => void;
  onEdit: () => void;
  onAgent: () => void;
  onToast?: (m: string) => void;
  /** Show the notes that were deleted in this Track. */
  onDeleted: () => void;
}

function ago(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export type Tab = "overview" | "ink" | "path" | "skills" | "practice" | "mind" | "files";

const TRACK_MIND = "rhetoric.trackMind";
const lastFolder = new Map<string, string>();

export default function TrackHome({ track, tracks, vaultPath, refreshKey, onAsk, onOpen, onNewNote, onEdit, onAgent, initialTab, onTab, practiceIntent, onToast, onDeleted }: Props) {
  const [intent, setIntent] = useState<PracticeIntent | null>(practiceIntent ?? null);
  useEffect(() => setIntent(practiceIntent ?? null), [practiceIntent]);
  const [tab, setTab] = useState<Tab>(initialTab ?? "overview");
  const [mind, setMindState] = useState<"graph" | "maps">(() => (localStorage.getItem(TRACK_MIND) === "maps" ? "maps" : "graph"));
  const setMind = (m: "graph" | "maps") => {
    localStorage.setItem(TRACK_MIND, m);
    setMindState(m);
  };
  const [folder, setFolder] = useState<string>(lastFolder.get(track.id) ?? track.rel);
  const [recent, setRecent] = useState<FileRef[]>([]);
  const [top, setTop] = useState<Entry[]>([]);
  const [bump, setBump] = useState(0);
  const [deleted, setDeleted] = useState(0);
  const [stats, setStats] = useState<{ pages: number; log: string[] }>({ pages: 0, log: [] });

  useLayoutEffect(() => {
    lastFolder.set(track.id, folder);
    onTab?.(tab, folder);
  }, [track.id, tab, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (practiceIntent) setTab("practice");
  }, [practiceIntent]);

  useEffect(() => {
    const prefix = prefixOf(track);
    api.recent(prefix, 8).then(setRecent).catch(() => setRecent([]));
    api.trackStats(prefix, track.log).then(setStats).catch(() => undefined);
    api.historyDeleted(prefix).then((d) => setDeleted(d.length)).catch(() => setDeleted(0));
    api.listTree(track.rel).then(setTop).catch(() => setTop([]));
  }, [track, refreshKey, bump]);

  // Every folder that is really in the Track, with a note for the usual ones.
  const KNOWN: Record<string, { icon: typeof BookOpen; help: string }> = {
    notes: { icon: Pencil, help: "Notes and summaries." },
    sources: { icon: Library, help: "Books, slides and PDFs. Never edited by the agent." },
    raw: { icon: Library, help: "Raw sources. Never edited by the agent." },
    "past-questions": { icon: Archive, help: "Past papers and their worked solutions. Never edited by the agent." },
    questions: { icon: ListChecks, help: "Your question banks. You attempt first." },
    maps: { icon: Waypoints, help: "How a topic hangs together, drawn by you." },
    reading: { icon: Shapes, help: "What you sorted and wrote while reading, by chapter." },
    queries: { icon: MessageCircleQuestion, help: "Answers to questions you asked the agent, kept as pages." },
    concepts: { icon: BookOpen, help: "Concept pages your agent keeps linked." },
    wiki: { icon: BookOpen, help: "Pages your agent writes and keeps linked." },
    practice: { icon: ListChecks, help: "Questions and flashcards." },
  };
  const countFiles = (e: Entry): number => (e.is_dir ? (e.children ?? []).reduce((n, c) => n + countFiles(c), 0) : 1);
  const folders = top.filter((e) => e.is_dir && !e.name.startsWith("."));
  const courseFiles = top.filter((e) => !e.is_dir && !e.name.startsWith(".") && e.rel !== track.index && e.rel !== track.schema);
  const pretty = (n: string) => n.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

  const openFolder = (rel: string) => {
    setFolder(rel);
    setTab("files");
  };

  return (
    <div className="page-wrap" style={{ ["--track" as string]: track.colour }}>
      <div className="hero">
        <div className="hero-badge" style={{ background: track.colour }} title={track.rel}>
          {courseTag(track)}
        </div>
        <div>
          <h1>{track.name}</h1>
          <p>
            {stats.pages} pages{track.rel ? ` · ${track.rel}` : ""}
          </p>
        </div>
        <div className="spacer" />
        <div className="hero-actions">
        <button
          className="btn"
          title="Copy books, slides and PDFs from your computer into this Track's sources folder"
          onClick={async () => {
            const picked = await openDialog({ multiple: true, title: "Add books, slides or PDFs" }).catch(() => null);
            const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
            if (!paths.length) return;
            const dest = track.sources ?? (track.rel ? `${track.rel}/sources` : "sources");
            const added = await api.importFiles(dest, paths.map(String));
            setBump((b) => b + 1);
            onToast?.(`Added ${added.length} file${added.length === 1 ? "" : "s"} to ${dest.split("/").pop()}/`);
          }}
        >
          <Upload size={15} /> Add books &amp; PDFs
        </button>
        <button className="btn" onClick={onNewNote}>
          <FilePlus2 size={15} /> New note
        </button>
        <GeminiMenu track={track} onOpen={onOpen} onToast={(m) => onToast?.(m)} onPanel={onAgent} />
        <button className="btn primary" onClick={onAgent}>
          <Bot size={15} /> Ask the agent
        </button>
        <button className="icon-btn" onClick={onEdit} title="Track name and colour">
          <Settings2 size={17} />
        </button>
        </div>
      </div>

      <div className="tabs">
        <button className={tab === "overview" ? "on" : ""} onClick={() => setTab("overview")}>
          Overview
        </button>
        <button className={tab === "path" ? "on" : ""} onClick={() => setTab("path")}>
          Path
        </button>
        <button className={tab === "ink" ? "on" : ""} onClick={() => setTab("ink")}>
          Ink
        </button>
        <button className={tab === "skills" ? "on" : ""} onClick={() => setTab("skills")}>
          Skills
        </button>
        <button className={tab === "practice" ? "on" : ""} onClick={() => setTab("practice")}>
          Practice
        </button>
        <button className={tab === "mind" ? "on" : ""} onClick={() => setTab("mind")}>
          Mind
        </button>
        <button className={tab === "files" ? "on" : ""} onClick={() => openFolder(track.rel)}>
          All files
        </button>
      </div>

      {tab === "ink" && <Ink key={track.id} track={track} refreshKey={refreshKey} onAsk={onAsk} />}
      {tab === "path" && <PathView
          key={track.id}
          track={track}
          tracks={tracks}
          vaultPath={vaultPath}
          refreshKey={refreshKey}
          onOpen={onOpen}
          onAsk={(p) => onAsk(p, track)}
          onPractice={(i) => {
            setIntent({ ...i, n: Date.now() });
            setTab("practice");
          }}
        />}
      {tab === "skills" && <Skills track={track} tracks={tracks} refreshKey={refreshKey} onOpen={onOpen} onAsk={onAsk} />}
      {tab === "practice" && <PracticeTabs tracks={tracks} track={track} vaultPath={vaultPath} refreshKey={refreshKey} intent={intent} onOpen={onOpen} onAsk={onAsk} />}
      {tab === "mind" && (
        <div className="track-mind">
          <div className="segmented mind-mode">
            <button className={mind === "graph" ? "on" : ""} onClick={() => setMind("graph")} title="Your pages and the links between them">
              Graph
            </button>
            <button className={mind === "maps" ? "on" : ""} onClick={() => setMind("maps")} title="Maps you draw yourself of how the ideas hang together">
              My maps
            </button>
          </div>
          {mind === "maps" ? (
            <Maps tracks={tracks} track={track} refreshKey={refreshKey} onOpen={onOpen} />
          ) : (
            <div className="graph-inline">
              <MindGraph tracks={tracks} current={track} refreshKey={refreshKey} onOpen={onOpen} />
            </div>
          )}
        </div>
      )}
      {tab === "ink" || tab === "path" || tab === "skills" || tab === "practice" || tab === "mind" ? null : tab === "overview" ? (
        <>
          <div className="grid">
            {track.index && (
              <button className="card" onClick={() => onOpen(track.index!)}>
                <h3>
                  <ScrollText size={16} color={track.colour} /> Index
                </h3>
                <p>The catalogue of every wiki page. Start here.</p>
              </button>
            )}
            {folders.map((f) => {
              const k = KNOWN[f.name.toLowerCase()];
              const Icon = k?.icon ?? Folder;
              const n = countFiles(f);
              return (
                <button key={f.rel} className="card" onClick={() => openFolder(f.rel)} title={f.rel}>
                  <h3>
                    <Icon size={16} color={track.colour} /> {pretty(f.name)}
                    <span className="badge">{n} {n === 1 ? "file" : "files"}</span>
                  </h3>
                  <p>{k?.help ?? `The ${f.name} folder.`}</p>
                </button>
              );
            })}
            {track.schema && (
              <button className="card" onClick={() => onOpen(track.schema!)}>
                <h3>
                  <FileText size={16} color={track.colour} /> Agent rules
                </h3>
                <p>{track.schema.split("/").pop()}: how this Track's agent should work.</p>
              </button>
            )}
          </div>

          <Balance rel={track.rel} refreshKey={refreshKey} onPractice={() => setTab("practice")} />

          {courseFiles.length > 0 && (
            <>
              <div className="section-title">Course files</div>
              <div className="list">
                {courseFiles.map((f) => (
                  <button key={f.rel} className="list-row" onClick={() => onOpen(f.rel)}>
                    <FileText size={15} color="var(--muted)" />
                    <span>{f.name.replace(/\.md$/, "")}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="section-title">Recently changed</div>
          <div className="list">
            {recent.length === 0 && <div className="empty">No pages yet. Create a note or ask the agent to ingest a source.</div>}
            {recent.map((r) => (
              <button key={r.rel} className="list-row" onClick={() => onOpen(r.rel)}>
                <FileText size={15} color="var(--muted)" />
                <span>{r.title}</span>
                <span className="meta">{ago(r.mtime)}</span>
              </button>
            ))}
          </div>

          {track.log && (
            <>
              <div className="section-title">Latest from the log</div>
              <div className="list">
                {stats.log.length === 0 && <div className="empty">The log is empty.</div>}
                {stats.log.map((l, i) => (
                  <button key={i} className="list-row" onClick={() => onOpen(track.log!)}>
                    <span>{l}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="card static" style={{ padding: 8 }}>
          {folder !== track.rel && (
            <div className="crumbs" style={{ padding: "4px 8px 8px" }}>
              <button className="btn ghost small" onClick={() => setFolder(track.rel)}>
                {track.name}
              </button>
              / <b>{folder.slice(track.rel ? track.rel.length + 1 : 0)}</b>
            </div>
          )}
          <FileTree root={folder} refreshKey={refreshKey} onOpen={onOpen} />
          {deleted > 0 && (
            <button className="btn ghost small deleted-link" onClick={onDeleted}>
              <Trash2 size={13} /> {deleted === 1 ? "1 deleted note" : `${deleted} deleted notes`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** "math-140-algebra" -> "MATH 140"; falls back to the first letters of the name. */
function courseTag(t: { name: string; rel: string }): string {
  const leaf = (t.rel.split("/").pop() || t.name).toLowerCase();
  const m = leaf.match(/^([a-z]{2,5})[-_ ]?(\d{2,4})/);
  if (m) return `${m[1].toUpperCase()} ${m[2]}`;
  return t.name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase() || "?";
}
