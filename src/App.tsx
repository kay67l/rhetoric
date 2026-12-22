import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ArrowLeft, ArrowRight, BookOpen, Bot, Columns2, Menu, Pencil, Search } from "lucide-react";
import { api, isMarkdown, stem, trackOf, type Track, type VaultInfo } from "./api";
import { loadSettings, saveSettings, type Settings } from "./settings";
import Sidebar from "./components/Sidebar";
import Welcome from "./components/Welcome";
import Today from "./components/Today";
import NewTrackDialog from "./components/NewTrackDialog";
import AgentBoard, { useBoardText } from "./components/AgentBoard";
import PracticeTabs, { type PracticeIntent } from "./components/PracticeTabs";
import Schedule from "./components/Schedule";
import MindGraph from "./components/MindGraph";
import MindBrain from "./components/MindBrain";
import Toolkit from "./components/Toolkit";
import Skills from "./components/Skills";
import Ink from "./components/Ink";
import Labs from "./components/Labs";
import ManageTracks from "./components/ManageTracks";
import TrackHome, { type Tab } from "./components/TrackHome";
import PageView, { type Mode } from "./components/PageView";
import SearchPalette from "./components/SearchPalette";
import AgentPanel from "./components/AgentPanel";
import TrackDialog from "./components/TrackDialog";
import NewNoteDialog from "./components/NewNoteDialog";
import SettingsView from "./components/SettingsView";
import { FloatingTimer } from "./components/FocusTimer";
import StatusLine from "./components/StatusLine";
import ReviewReminder from "./components/ReviewReminder";
import { setViewing, watchSelection } from "./viewing";
import { ON_BOARD, onBoard } from "./board";
import { DEFAULT_LOOK, applyLook, loadBackground, type Look } from "./appearance";
import Buddy from "./components/Buddy";

type View = "ink" | "skills" | "today" | "track" | "page" | "settings" | "practice" | "schedule" | "mind" | "toolkit" | "labs" | "tracks";

const TITLES: Record<string, string> = { ink: "Ink", skills: "Skills", today: "Today", settings: "Settings", practice: "Practice", schedule: "Schedule", mind: "Mind", toolkit: "Toolkit", labs: "Labs", tracks: "Choose Tracks" };

function useTheme(theme: Settings["theme"], look: Look) {
  const [pic, setPic] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    const load = () =>
      void loadBackground().then((b) => {
        if (url) URL.revokeObjectURL(url);
        url = b ? URL.createObjectURL(b) : null;
        setPic(url);
      });
    load();
    window.addEventListener("rhetoric-bg", load);
    return () => window.removeEventListener("rhetoric-bg", load);
  }, []);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "terminal" || theme === "dark" || (theme === "system" && mq.matches); // "board" is light
      document.documentElement.dataset.look = theme === "terminal" ? "dev" : theme === "board" ? "board" : "classic";
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      applyLook(look, !!pic);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, look, pic]);
  return look.bgOn && pic ? pic : null;
}

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("today");
  const [trackId, setTrackId] = useState<string | null>(null);
  const [trackTab, setTrackTab] = useState<Tab>("overview");
  const [hist, setHist] = useState<{ stack: string[]; i: number }>({ stack: [], i: -1 });
  const [mode, setMode] = useState<Mode>("read");
  const [agentOpen, setAgentOpen] = useState(false);
  const [inject, setInject] = useState<{ text: string; n: number } | null>(null);
  const [palette, setPalette] = useState(false);
  const [editTrack, setEditTrack] = useState<Track | null>(null);
  const [newNoteIn, setNewNoteIn] = useState<string | null>(null);
  const [newTrack, setNewTrack] = useState(false);
  const [board, setBoard] = useState(false);
  const boardText = useBoardText(agentOpen || board);
  // The agent started writing on the board: open it.
  const lastBoard = useRef<string | null>(null);
  useEffect(() => {
    if (boardText === null) return;
    if (lastBoard.current !== null && boardText !== lastBoard.current && boardText.trim()) setBoard(true);
    lastBoard.current = boardText;
  }, [boardText]);
  useEffect(() => {
    const f = () => setBoard((b) => !b);
    const o = () => setBoard(true);
    window.addEventListener("rhetoric-board", f);
    window.addEventListener("rhetoric-board-open", o);
    return () => {
      window.removeEventListener("rhetoric-board", f);
      window.removeEventListener("rhetoric-board-open", o);
    };
  }, []);
  const [refreshKey, setRefreshKey] = useState(0);
  const [changed, setChanged] = useState<{ rels: string[]; n: number }>({ rels: [], n: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [practiceIntent, setPracticeIntent] = useState<PracticeIntent | null>(null);

  const look = settings.look ?? DEFAULT_LOOK;
  const [mindMode, setMindModeState] = useState<"brain" | "graph">(() => (localStorage.getItem("rhetoric.mindMode") === "graph" ? "graph" : "brain"));
  const setMindMode = (m: "brain" | "graph") => {
    localStorage.setItem("rhetoric.mindMode", m);
    setMindModeState(m);
  };
  const bgPic = useTheme(settings.theme, look);
  const setSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  };

  const openRel = hist.i >= 0 ? hist.stack[hist.i] : null;
  const track = useMemo(() => vault?.tracks.find((t) => t.id === trackId), [vault, trackId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const openVault = useCallback(async (path: string) => {
    setBusy(true);
    setError(null);
    try {
      const info = await api.openVault(path);
      setVault(info);
      setView("today");
      setTrackId(info.tracks[0]?.id ?? null);
      setHist({ stack: [], i: -1 });
      setSettingsState((s) => {
        const next = { ...s, lastVault: path };
        saveSettings(next);
        return next;
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const pickVault = async () => {
    const dir = await openDialog({ directory: true, multiple: false, title: "Choose your vault folder" });
    if (typeof dir === "string") await openVault(dir);
  };

  // Reopen the last vault on start.
  useEffect(() => {
    api.startupVault().then((arg) => {
      const path = arg ?? settings.lastVault;
      if (path) void openVault(path);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Files changed on disk (Obsidian, the agent, Syncthing): refresh views.
  useEffect(() => {
    const un = listen<string[]>("vault://changed", (e) => {
      setChanged((c) => ({ rels: e.payload, n: c.n + 1 }));
      setRefreshKey((k) => k + 1);
      api.rescan().then(setVault).catch(() => undefined);
    });
    return () => {
      void un.then((f) => f());
    };
  }, []);

  const openPage = useCallback(
    (rel: string) => {
      if (!vault) return;
      const t = trackOf(vault.tracks, rel);
      if (t) setTrackId(t.id);
      setHist((h) => {
        const stack = [...h.stack.slice(0, h.i + 1), rel];
        return { stack, i: stack.length - 1 };
      });
      setView("page");
    },
    [vault],
  );

  const goTrack = (id: string, tab: Tab = "overview", intent?: Omit<PracticeIntent, "n">) => {
    setTrackId(id);
    setTrackTab(tab);
    setPracticeIntent(intent ? { ...intent, n: Date.now() } : null);
    setView("track");
  };

  const back = () => {
    if (view === "page" && hist.i > 0) setHist((h) => ({ ...h, i: h.i - 1 }));
    else if (view === "page") setView(track ? "track" : "today");
  };
  const forward = () => {
    if (hist.i < hist.stack.length - 1) {
      setHist((h) => ({ ...h, i: h.i + 1 }));
      setView("page");
    }
  };

  const askAgent = (raw: string, t?: Track) => {
    const demo = (window as unknown as { __rhetoricDemo?: boolean }).__rhetoricDemo;
    if (demo && raw.includes(ON_BOARD)) void import("./demo/boardDemo").then((m) => m.playDemoBoard());
    const text = raw.split(ON_BOARD).join(vault ? onBoard(vault.path) : "");
    if (t) setTrackId(t.id);
    setAgentOpen(true);
    setInject((p) => ({ text, n: (p?.n ?? 0) + 1 }));
  };

  const noteFolder = (t?: Track) => t?.notes ?? t?.rel ?? "";

  // Tell the agent what's on screen (.rhetoric/now-viewing.md).
  useEffect(() => watchSelection(), []);
  useEffect(() => setViewing({ rel: view === "page" ? openRel : null }), [view, openRel]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (ctrl && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAgentOpen((a) => !a);
      } else if (ctrl && e.key.toLowerCase() === "e" && view === "page") {
        e.preventDefault();
        setMode((m) => (m === "read" ? "edit" : "read"));
      } else if (ctrl && e.key.toLowerCase() === "n" && vault) {
        e.preventDefault();
        setNewNoteIn(noteFolder(track));
      } else if (e.altKey && e.key === "ArrowLeft") {
        back();
      } else if (e.altKey && e.key === "ArrowRight") {
        forward();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!vault) return <Welcome onPick={pickVault} error={error} busy={busy} />;

  const crumbs = (() => {
    if (TITLES[view]) return <b>{TITLES[view]}</b>;
    if (view === "track" && track) return <b>{track.name}</b>;
    if (view === "page" && openRel) {
      const local = track?.rel ? openRel.slice(track.rel.length + 1) : openRel;
      const parts = local.split("/");
      return (
        <>
          {track && (
            <button className="btn ghost small" onClick={() => goTrack(track.id)}>
              <span className="dot" style={{ background: track.colour }} /> {track.name}
            </button>
          )}
          {parts.slice(0, -1).map((p, i) => (
            <span key={i}>{p} /</span>
          ))}
          <b>{stem(openRel)}</b>
        </>
      );
    }
    return null;
  })();

  return (
    <div className={`app ${navOpen ? "nav-open" : ""} ${board ? "board-mode" : ""}`}>
      <ReviewReminder tracks={vault.tracks} onOpenReview={() => setView("practice")} />
      {bgPic && <div className="app-bg" style={{ backgroundImage: `url("${bgPic}")`, filter: look.bgBlur ? `blur(${look.bgBlur}px)` : undefined }} />}
      <div className="nav-scrim" onClick={() => setNavOpen(false)} />
      <Sidebar
        onNavigate={() => setNavOpen(false)}
        vault={vault}
        activeTrack={trackId}
        view={view}
        agentOpen={agentOpen}
        onView={(v) => setView(v as View)}
        onTrack={goTrack}
        onSearch={() => setPalette(true)}
        onAgent={() => setAgentOpen((a) => !a)}
        onChangeVault={pickVault}
        onNewTrack={() => setNewTrack(true)}
      />
      <main className="main">
        <div className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setNavOpen(true)} title="Menu">
            <Menu size={18} />
          </button>
          <button className="icon-btn" onClick={back} title="Back (Alt+Left)">
            <ArrowLeft size={17} />
          </button>
          <button className="icon-btn" onClick={forward} title="Forward (Alt+Right)" disabled={hist.i >= hist.stack.length - 1}>
            <ArrowRight size={17} />
          </button>
          <div className="crumbs">{crumbs}</div>
          <div className="spacer" />
          {view === "page" && openRel && isMarkdown(openRel) && (
            <div className="segmented" title="Ctrl+E switches Read and Edit">
              <button className={mode === "read" ? "on" : ""} onClick={() => setMode("read")}>
                <BookOpen size={14} /> Read
              </button>
              <button className={mode === "edit" ? "on" : ""} onClick={() => setMode("edit")}>
                <Pencil size={14} /> Edit
              </button>
              <button className={mode === "split" ? "on" : ""} onClick={() => setMode("split")}>
                <Columns2 size={14} /> Split
              </button>
            </div>
          )}
          <button className="icon-btn" onClick={() => setPalette(true)} title="Search (Ctrl+K)">
            <Search size={17} />
          </button>
          <button className="icon-btn" onClick={() => setAgentOpen((a) => !a)} title="Agent (Ctrl+J)">
            <Bot size={17} />
          </button>
        </div>
        <div className="content">
          {view === "today" && (
            <Today vault={vault} refreshKey={refreshKey} onNewTrack={() => setNewTrack(true)} onTrack={(id) => goTrack(id)} onOpen={openPage} onPractice={() => setView("practice")} onSchedule={() => setView("schedule")} />
          )}
          {view === "practice" && (
            <div className="page-wrap">
              <div className="hero">
                <div>
                  <h1>Practice</h1>
                  <p>Review, flashcards, quizzes and mistakes across all your Tracks.</p>
                </div>
              </div>
              <PracticeTabs tracks={vault.tracks} refreshKey={refreshKey} onOpen={openPage} onAsk={askAgent} onTrack={(id, intent) => goTrack(id, "practice", intent)} />
            </div>
          )}
          {view === "schedule" && <Schedule tracks={vault.tracks} vaultPath={vault.path} refreshKey={refreshKey} onAsk={(p) => askAgent(p)} />}
          {view === "mind" && (
            <div className="graph-page">
              <div className="segmented mind-mode">
                <button className={mindMode === "brain" ? "on" : ""} onClick={() => setMindMode("brain")}>
                  Brain
                </button>
                <button className={mindMode === "graph" ? "on" : ""} onClick={() => setMindMode("graph")}>
                  Graph
                </button>
              </div>
              {mindMode === "brain" ? (
                <MindBrain tracks={vault.tracks} refreshKey={refreshKey} onOpen={openPage} />
              ) : (
                <MindGraph tracks={vault.tracks} focusRel={openRel ?? undefined} refreshKey={refreshKey} onOpen={openPage} />
              )}
            </div>
          )}
          {view === "skills" && (
            <div className="page-wrap">
              <Skills tracks={vault.tracks} refreshKey={refreshKey} onOpen={openPage} onAsk={askAgent} />
            </div>
          )}
          {view === "ink" && (
            <div className="page-wrap wide">
              <Ink refreshKey={refreshKey} onAsk={askAgent} />
            </div>
          )}
          {view === "toolkit" && <Toolkit />}
          {view === "labs" && <Labs />}
          {view === "tracks" && (
            <ManageTracks
              vault={vault}
              onDone={(v) => {
                setVault(v);
                if (!v.tracks.some((t) => t.id === trackId)) setTrackId(v.tracks[0]?.id ?? null);
                setView("today");
                showToast(`${v.tracks.length} Tracks`);
              }}
            />
          )}
          {view === "track" && track && (
            <TrackHome
              track={track}
              tracks={vault.tracks}
              initialTab={trackTab}
              practiceIntent={practiceIntent}
              onToast={showToast}
              refreshKey={refreshKey}
              onAsk={askAgent}
              onOpen={openPage}
              onNewNote={() => setNewNoteIn(noteFolder(track))}
              onEdit={() => setEditTrack(track)}
              onAgent={() => setAgentOpen(true)}
            />
          )}
          {view === "page" && openRel && (
            <PageView
              rel={openRel}
              track={track}
              mode={mode}
              changed={changed}
              onOpen={openPage}
              onAsk={askAgent}
              onSaved={() => setRefreshKey((k) => k + 1)}
            />
          )}
          {view === "settings" && <SettingsView settings={settings} vaultPath={vault.path} onChange={setSettings} />}
        </div>
        <StatusLine vaultPath={vault.path} track={view === "track" || view === "page" ? track : undefined} openRel={view === "page" ? openRel : null} agentOpen={agentOpen} onAgent={() => setAgentOpen((a) => !a)} />
      </main>
      {board && (
        <AgentBoard
          vaultPath={vault.path}
          text={boardText ?? ""}
          track={view === "schedule" ? undefined : track}
          onAsk={(p) => askAgent(p, track ?? undefined)}
          onClose={() => setBoard(false)}
          onToast={showToast}
        />
      )}
      {agentOpen && (
        <AgentPanel
          boardOpen={board}
          track={view === "schedule" ? undefined : track}
          vaultPath={vault.path}
          agents={settings.agents}
          defaultAgent={settings.defaultAgent}
          openRel={view === "page" ? openRel : null}
          inject={inject}
          onAgentChange={(id) => setSettings({ ...settings, defaultAgent: id })}
          onClose={() => setAgentOpen(false)}
          onToast={showToast}
        />
      )}
      {palette && <SearchPalette tracks={vault.tracks} current={view === "track" || view === "page" ? track : undefined} onOpen={openPage} onClose={() => setPalette(false)} />}
      {editTrack && (
        <TrackDialog
          track={editTrack}
          onClose={() => setEditTrack(null)}
          onSave={async (s) => {
            setVault(await api.saveTrackSettings(editTrack.id, s));
            setEditTrack(null);
          }}
        />
      )}
      {newTrack && (
        <NewTrackDialog
          tracks={vault.tracks}
          onClose={() => setNewTrack(false)}
          onCreate={async (name, group) => {
            const [rel, info] = await api.createTrack(name, group);
            setVault(info);
            setNewTrack(false);
            const t = info.tracks.find((x) => x.rel === rel);
            if (t) goTrack(t.id);
            showToast(`${name.trim()} is ready. Add your books and PDFs next.`);
          }}
        />
      )}
      {newNoteIn !== null && (
        <NewNoteDialog
          folder={newNoteIn}
          onClose={() => setNewNoteIn(null)}
          onCreate={async (title) => {
            const rel = await api.createNote(newNoteIn, title);
            setNewNoteIn(null);
            setMode("edit");
            openPage(rel);
          }}
        />
      )}
      <FloatingTimer />
      <Buddy />
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
