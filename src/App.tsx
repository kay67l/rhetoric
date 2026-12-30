import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ArrowLeft, ArrowRight, BookOpen, Bot, Columns2, History as HistoryIcon, Menu, Pencil, Play, Search, Share2, X } from "lucide-react";
import { api, isMarkdown, prefixOf, stem, trackOf, type SimFile, type Track, type VaultInfo } from "./api";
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
import FriendNote from "./components/FriendNote";
import ShareDialog from "./components/ShareDialog";
import HistoryDialog from "./components/HistoryDialog";
import ChapterDone from "./components/ChapterDone";
import ExplainAloud from "./components/ExplainAloud";
import { GuessDialog } from "./components/GuessFirst";
import MockExam, { MockDialog, type MockWish } from "./components/MockExam";
import type { Studied } from "./chapter";
import UpdateCard from "./components/UpdateCard";
import type { SharedNote } from "./share";
import SettingsView from "./components/SettingsView";
import { FloatingTimer } from "./components/FocusTimer";
import StatusLine from "./components/StatusLine";
import ReviewReminder from "./components/ReviewReminder";
import { setViewing, watchSelection } from "./viewing";
import { followSection, openPlaces } from "./place";
import { pdfsChanged } from "./pdfDocs";
import { buddySay } from "./buddy";
import { watchDraft } from "./planner";
import { endSplash, holdArrival, playSplash } from "./splash";
import CheckIn from "./components/CheckIn";
import Maps from "./components/Maps";
import { mapFor, mapName, isMap } from "./maps";
import Meditation, { MeditatePage } from "./components/Meditation";
import { asksNow } from "./meditate";
import { parseQuiz, type Quiz } from "./mistakes";
import { watchGuesses } from "./guess";
import { countFor, watchBalance } from "./balance";
import type { ScheduleItem } from "./study";
import { beginQuiz, currentQuiz, openQuiz, useQuizRun, watchQuiz, type QuizWish } from "./quizRun";
import { clearOldPhotos, watchPhone } from "./snap";
import OpenFiles from "./components/OpenFiles";
import SafeArea from "./components/SafeArea";
import Edge, { useWidth } from "./components/Edge";
import { wantsBoard, withBoard } from "./board";
import { nameFor, simPrompt, writeHowTo, type SimPick, type SimWish } from "./sims";
import { useSims } from "./useSims";
import { TUTORIAL_DIR, partOfTutorial } from "./tutorial";
import SimTryout from "./components/SimTryout";
import { isVideo, startVideo, videoPrompt, type VideoWish } from "./video";
import type { Building } from "./components/SimStage";
import { DEFAULT_LOOK, applyLook, loadBackground, type Look } from "./appearance";
import Buddy from "./components/Buddy";

const SimStage = lazy(() => import("./components/SimStage"));

type View = "meditate" | "ink" | "skills" | "today" | "track" | "page" | "settings" | "practice" | "schedule" | "mind" | "toolkit" | "labs" | "tracks";

const TITLES: Record<string, string> = { meditate: "Meditate", ink: "Ink", skills: "Skills", today: "Today", settings: "Settings", practice: "Practice", schedule: "Schedule", mind: "Mind", toolkit: "Toolkit", labs: "Labs", tracks: "Choose Tracks" };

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
      const dark = theme === "terminal" || theme === "dark" || theme === "blackboard" || (theme === "system" && mq.matches); // "board" is light
      document.documentElement.dataset.look = theme === "terminal" ? "dev" : theme === "board" ? "board" : theme === "blackboard" ? "board-dark" : "classic";
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      applyLook(look, !!pic);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, look, pic]);
  return look.bgOn && pic ? pic : null;
}

/** Somewhere the reader has been, for Back and Forward. */
interface Stop {
  view: View;
  rel?: string;
  track?: string;
}
const MAX_OPEN = 12;
const openFilesKey = (vault: string) => `rhetoric.open:${vault}`;

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  // Quiet minutes: before the app opens (then it stays shut until they are over), or from the Meditate tab.
  const [calm, setCalmState] = useState<{ locked: boolean; minutes?: number } | null>(() => {
    const ask = asksNow(loadSettings());
    holdArrival(ask);
    return ask ? { locked: true } : null;
  });
  const setCalm = useCallback((c: { locked: boolean; minutes?: number } | null) => {
    setCalmState(c);
    if (!c) holdArrival(false);
  }, []);
  useEffect(() => {
    const f = (e: Event) => setCalm({ locked: false, minutes: (e as CustomEvent<number>).detail });
    window.addEventListener("rhetoric-meditate", f);
    return () => window.removeEventListener("rhetoric-meditate", f);
  }, [setCalm]);
  const [vault, setVault] = useState<VaultInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, showView] = useState<View>("today");
  const [trackId, setTrackId] = useState<string | null>(null);
  const [hist, setHist] = useState<{ stack: Stop[]; i: number }>({ stack: [{ view: "today" }], i: 0 });
  const [openRel, setOpenRel] = useState<string | null>(null);
  const [openFiles, setOpenFiles] = useState<string[]>([]);
  const content = useRef<HTMLDivElement>(null);
  const [pageWidth, setPageWidth] = useWidth("page"); // beside the board
  const [panelWidth, setPanelWidth] = useWidth("panel");
  const [mode, setMode] = useState<Mode>("read");
  const [agentOpen, setAgentOpen] = useState(false);
  const [inject, setInject] = useState<{ text: string; n: number } | null>(null);
  const [palette, setPalette] = useState(false);
  const [editTrack, setEditTrack] = useState<Track | null>(null);
  const [newNoteIn, setNewNoteIn] = useState<string | null>(null);
  const [friendNote, setFriendNote] = useState<SharedNote | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [pastOf, setPastOf] = useState<{ rel: string | null; prefix?: string } | null>(null); // the History window
  const [restored, setRestored] = useState(0);
  const [finished, setFinished] = useState<Studied | null>(null); // a chapter to check
  const [explaining, setExplaining] = useState<Studied | null>(null);
  const [guessing, setGuessing] = useState<Studied | null>(null);
  const [mocking, setMocking] = useState<MockWish | null>(null); // a mock exam to set up
  const run = useQuizRun();
  const sitting = !!run?.mock && run.stage === "answering";
  useEffect(() => {
    if (!sitting) return;
    setAgentOpen(false);
    setStage(null);
    setPalette(false);
  }, [sitting]);
  const [newTrack, setNewTrack] = useState(false);
  // What the agent shows beside itself: its whiteboard, or a simulation.
  const [stage, setStage] = useState<"board" | "sim" | null>(null);
  const board = stage !== null;
  const boardText = useBoardText(agentOpen || stage === "board");
  // The agent started writing on the board: open it.
  const lastBoard = useRef<string | null>(null);
  useEffect(() => {
    if (boardText === null) return;
    if (lastBoard.current !== null && boardText !== lastBoard.current && boardText.trim()) setStage("board");
    lastBoard.current = boardText;
  }, [boardText]);
  useEffect(() => {
    const f = () => setStage((s) => (s === "board" ? null : "board"));
    const o = () => setStage("board");
    const p = (e: Event) => {
      setSimPick((e as CustomEvent<SimPick>).detail);
      setStage("sim");
    };
    const t = () => setStage((s) => (s === "sim" ? null : "sim"));
    window.addEventListener("rhetoric-board", f);
    window.addEventListener("rhetoric-board-open", o);
    window.addEventListener("rhetoric-sim-open", p);
    window.addEventListener("rhetoric-sim-toggle", t);
    return () => {
      window.removeEventListener("rhetoric-board", f);
      window.removeEventListener("rhetoric-board-open", o);
      window.removeEventListener("rhetoric-sim-open", p);
      window.removeEventListener("rhetoric-sim-toggle", t);
    };
  }, []);
  // The agent saved a simulation: play it.
  const [simPick, setSimPick] = useState<SimPick>({});
  const [building, setBuilding] = useState<Building | null>(null);
  const [tryout, setTryout] = useState<SimFile | null>(null);
  // Beside an agent and a simulation, a page that isn't being read only takes room.
  const [pageWish, setNoPage] = useState<boolean | null>(null);
  const noPage = pageWish ?? (agentOpen && view !== "page" && window.innerWidth < 1700);
  const sims = useSims(vault?.path ?? null, (agentOpen || stage === "sim" || view === "labs"), (s) => {
    if (sitting) return;
    // one for a tutorial plays in its page; here it only runs once, out of sight, so that the agent hears how it went
    if (s.file !== building?.file && partOfTutorial(s.file)) return setTryout(s);
    setSimPick({ file: s.file });
    setStage("sim");
    setBuilding((b) => (b && s.saved > b.since ? null : b));
  });
  const [refreshKey, setRefreshKey] = useState(0);
  const [changed, setChanged] = useState<{ rels: string[]; n: number }>({ rels: [], n: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [exam, setExam] = useState<string | null>(null); // the exam open in Schedule
  const [practiceIntent, setPracticeIntent] = useState<PracticeIntent | null>(null);

  const look = settings.look ?? DEFAULT_LOOK;
  const [mindMode, setMindModeState] = useState<"brain" | "graph" | "maps">(() => (["graph", "maps"] as const).find((m) => m === localStorage.getItem("rhetoric.mindMode")) ?? "brain");
  const setMindMode = (m: "brain" | "graph" | "maps") => {
    localStorage.setItem("rhetoric.mindMode", m);
    setMindModeState(m);
  };
  const bgPic = useTheme(settings.theme, look);
  const setSettings = (s: Settings) => {
    setSettingsState(s);
    saveSettings(s);
  };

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
      openPlaces(info.path);
      setVault(info);
      clearOldPhotos(currentQuiz()?.rel ?? null);
      showView("today");
      setOpenRel(null);
      setTrackId(info.tracks[0]?.id ?? null);
      setHist({ stack: [{ view: "today" }], i: 0 });
      try {
        setOpenFiles(JSON.parse(localStorage.getItem(openFilesKey(info.path)) ?? "[]"));
      } catch {
        setOpenFiles([]);
      }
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
      setStarted(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Files changed on disk (Obsidian, the agent, Syncthing): refresh views.
  useEffect(() => {
    const un = listen<string[]>("vault://changed", (e) => {
      pdfsChanged(e.payload);
      setChanged((c) => ({ rels: e.payload, n: c.n + 1 }));
      setRefreshKey((k) => k + 1);
      api.rescan().then(setVault).catch(() => undefined);
    });
    return () => {
      void un.then((f) => f());
    };
  }, []);

  /** Show a place without adding it to the history. */
  const show = (s: Stop) => {
    if (s.track) setTrackId(s.track);
    if (s.rel) setOpenRel(s.rel);
    showView(s.view);
  };
  const visit = useCallback((s: Stop) => {
    show(s);
    setHist((h) => {
      const now = h.stack[h.i];
      if (now.view === s.view && now.rel === s.rel && now.track === s.track) return h;
      const stack = [...h.stack.slice(0, h.i + 1), s].slice(-100);
      return { stack, i: stack.length - 1 };
    });
  }, []);
  const setView = (v: View) => visit({ view: v });

  const openPage = useCallback(
    (rel: string) => {
      if (!vault) return;
      setOpenFiles((fs) => {
        if (fs.includes(rel)) return fs;
        return [...fs, rel].slice(-MAX_OPEN);
      });
      visit({ view: "page", rel, track: trackOf(vault.tracks, rel)?.id });
    },
    [vault, visit],
  );
  useEffect(() => {
    if (vault) localStorage.setItem(openFilesKey(vault.path), JSON.stringify(openFiles));
  }, [vault?.path, openFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeFile = (rel: string) => {
    const i = openFiles.indexOf(rel);
    const left = openFiles.filter((f) => f !== rel);
    setOpenFiles(left);
    if (view !== "page" || openRel !== rel) return;
    const next = left[Math.min(i, left.length - 1)];
    if (next) openPage(next);
    else visit(track ? { view: "track", track: track.id } : { view: "today" });
  };

  // A Track opens on the tab it was left on.
  const lastTab = useRef(new Map<string, Tab>());
  const goTrack = (id: string, tab?: Tab, intent?: Omit<PracticeIntent, "n">) => {
    if (tab) lastTab.current.set(id, tab);
    setPracticeIntent(intent ? { ...intent, n: Date.now() } : null);
    visit({ view: "track", track: id });
  };

  const openExam = (it: ScheduleItem | null) => {
    setExam(it?.id ?? null);
    if (it?.track) setTrackId(it.track); // so the agent beside it is that Track's
    setView("schedule");
  };

  const step = (by: number) => {
    const s = hist.stack[hist.i + by];
    if (!s) return;
    setHist((h) => ({ ...h, i: h.i + by }));
    show(s);
    if (s.view === "page" && s.rel) setOpenFiles((fs) => (fs.includes(s.rel!) ? fs : [...fs, s.rel!].slice(-MAX_OPEN)));
  };
  const back = () => step(-1);
  const forward = () => step(1);

  // Sections other than files keep their scroll position too.
  const [section, setSection] = useState("");
  useLayoutEffect(() => {
    if (view !== "track") setSection(view); // a Track says which of its tabs is showing, see onTab
  }, [view]);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el || !section || section === "page") return;
    return followSection(el, section);
  }, [section, vault?.path]);

  const askAgent = (raw: string, t?: Track) => {
    const demo = (window as unknown as { __rhetoricDemo?: boolean }).__rhetoricDemo;
    if (demo && /^Mark my (quiz|mock exam)/.test(raw)) void import("./demo/quizDemo").then((m) => m.markDemoQuiz());
    if (demo && wantsBoard(raw)) void import("./demo/boardDemo").then((m) => m.playDemoBoard());
    if (demo && (raw.includes(TUTORIAL_DIR) || raw.includes("path-split.txt"))) void import("./demo/tutorialDemo").then((m) => m.playDemoTutorial(raw));
    const text = withBoard(raw, vault?.path ?? "");
    if (t) setTrackId(t.id);
    setAgentOpen(true);
    if (demo && /^(Mark my|Write me a|Build me a|Change the) (quiz|mock exam|live simulation)/.test(raw)) return; // the preview has no agent to send it to
    if (demo && (raw.includes(TUTORIAL_DIR) || raw.includes("path-split.txt"))) return;
    if (demo && raw.startsWith("Question my map")) return void import("./demo/mapDemo").then((m) => m.playDemoMap(raw));
    setInject((p) => ({ text, n: (p?.n ?? 0) + 1 }));
  };

  // Simulations: asked for from any page, played beside the agent.
  const onSim = useRef<(w: SimWish) => void>(() => undefined);
  onSim.current = (w) => {
    if (!vault) return;
    const t = w.track ?? track;
    const file = w.change?.file ?? nameFor(w.topic, sims);
    setBuilding({ topic: w.topic, file, since: Date.now(), change: !!w.change });
    if (!w.change) setSimPick({});
    setStage("sim");
    void writeHowTo()
      .catch(() => undefined)
      .then(() => askAgent(simPrompt(vault.path, w, file), t));
    if ((window as unknown as { __rhetoricDemo?: boolean }).__rhetoricDemo) void import("./demo/simDemo").then((m) => m.playDemoSim(file, w));
  };
  const onVideo = useRef<(w: VideoWish) => void>(() => undefined);
  onVideo.current = (w) => vault && askAgent(videoPrompt(vault.path, { ...w, track: w.track ?? track }), w.track ?? track);
  useEffect(() => {
    const f = (e: Event) => onSim.current((e as CustomEvent<SimWish>).detail);
    const v = (e: Event) => onVideo.current((e as CustomEvent<VideoWish>).detail);
    window.addEventListener("rhetoric-sim", f);
    window.addEventListener("rhetoric-video", v);
    return () => {
      window.removeEventListener("rhetoric-sim", f);
      window.removeEventListener("rhetoric-video", v);
    };
  }, []);
  // A video the agent finished.
  const openNow = useRef(openPage);
  openNow.current = openPage;
  const watched = useRef(new Set<string>());
  const [newVideo, setNewVideo] = useState<string | null>(null);
  useEffect(() => {
    for (const rel of changed.rels.filter((r) => isVideo(r) && !watched.current.has(r))) {
      void api.listTree(rel.split("/").slice(0, -1).join("/")).then(
        (files) => {
          if (!files.some((f) => f.rel === rel)) return; // it was deleted
          watched.current.add(rel);
          setNewVideo(rel);
        },
        () => undefined,
      );
    }
  }, [changed]);

  // Quizzes: asked for from any page, answered in the Track's Practice tab.
  const onQuiz = useRef<(w: QuizWish) => void>(() => undefined);
  const [practiceAt, setPracticeAt] = useState<PracticeIntent | null>(null);
  useEffect(() => {
    if (view !== "practice") setPracticeAt(null);
  }, [view]);
  onQuiz.current = (w) => {
    if (!vault) return;
    const t = w.track ?? track;
    void beginQuiz(vault.path, { ...w, track: t }).then((prompt) => {
      if (view === "practice") setPracticeAt({ tab: "quiz", n: Date.now() }); // the page for all courses shows it itself
      else if (t) goTrack(t.id, "practice", { tab: "quiz" });
      askAgent(prompt, t);
      if ((window as unknown as { __rhetoricDemo?: boolean }).__rhetoricDemo) void import("./demo/quizDemo").then((m) => m.playDemoQuiz());
    });
  };
  const where = useRef(track);
  where.current = track;
  useEffect(() => {
    const on = (set: (s: Studied) => void) => (e: Event) => {
      const s = (e as CustomEvent<Studied>).detail;
      set({ ...s, track: s.track ?? where.current });
    };
    const [a, b, c] = [on(setFinished), on(setExplaining), on(setGuessing)];
    window.addEventListener("rhetoric-chapter", a);
    window.addEventListener("rhetoric-explain", b);
    window.addEventListener("rhetoric-guess", c);
    const mock = (e: Event) => setMocking((e as CustomEvent<MockWish>).detail);
    window.addEventListener("rhetoric-mock", mock);
    const map = (e: Event) => {
      const s = (e as CustomEvent<Studied>).detail;
      void mapFor({ ...s, track: s.track ?? where.current }).then((rel) => openNow.current(rel));
    };
    window.addEventListener("rhetoric-map", map);
    const stop = watchGuesses();
    return () => {
      window.removeEventListener("rhetoric-chapter", a);
      window.removeEventListener("rhetoric-explain", b);
      window.removeEventListener("rhetoric-guess", c);
      window.removeEventListener("rhetoric-mock", mock);
      window.removeEventListener("rhetoric-map", map);
      stop();
    };
  }, []);
  const vaultNow = useRef(vault);
  vaultNow.current = vault;
  const showQuiz = useRef<(q: Quiz, id: string) => void>(() => undefined);
  showQuiz.current = (q, id) => {
    openQuiz(q, id);
    goTrack(id, "practice", { tab: "quiz" });
  };
  useEffect(() => {
    const f = (e: Event) => onQuiz.current((e as CustomEvent<QuizWish>).detail);
    window.addEventListener("rhetoric-quiz", f);
    const stop = watchQuiz(() => vaultNow.current?.tracks ?? []);
    return () => {
      window.removeEventListener("rhetoric-quiz", f);
      stop();
    };
  }, []);
  const toSchedule = useRef(() => undefined as void);
  toSchedule.current = () => openExam(null);
  useEffect(() => {
    const f = () => toSchedule.current();
    window.addEventListener("rhetoric-schedule", f);
    return () => window.removeEventListener("rhetoric-schedule", f);
  }, []);
  // A quiz the agent wrote because the reader asked for one in the chat.
  const offered = useRef(new Set<string>());
  useEffect(() => {
    for (const rel of changed.rels.filter((r) => /\/quizzes\/[^/]+\.md$/i.test(r) && !offered.current.has(r) && r !== currentQuiz()?.rel)) {
      const t = vault && trackOf(vault.tracks, rel);
      if (!t) continue;
      void api.readText(rel).then((text) => {
        const q = parseQuiz(rel, text);
        if (!q.questions.length || q.questions.some((x) => x.mine || x.verdict) || offered.current.has(rel)) return;
        offered.current.add(rel);
        buddySay(`Your quiz is ready: ${q.questions.length} questions.`, "wow", 60_000, [{ label: "Answer it", run: () => showQuiz.current(q, t.id) }]);
      }, () => undefined);
    }
  }, [changed]); // eslint-disable-line react-hooks/exhaustive-deps

  const noteFolder = (t?: Track) => t?.notes ?? t?.rel ?? "";

  // Tell the agent what's on screen (.rhetoric/now-viewing.md).
  useEffect(() => watchSelection(), []);
  useEffect(() => watchBalance(), []);
  useEffect(() => watchPhone(), []);
  // Practice across all Tracks counts for none of them in particular.
  const counted = view === "track" || view === "page" ? (track?.rel ?? "") : "";
  useEffect(() => countFor(counted, settings.balance !== false), [counted, settings.balance]);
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

  // The start-up logo leaves once there is something behind it.
  const [started, setStarted] = useState(false); // we know whether there is a vault to open
  useEffect(() => playSplash(), []);
  useEffect(() => {
    if (!vault && !error && (!started || busy)) return;
    if (!vault) setCalm(null); // nothing to open yet: choosing a folder comes first
    endSplash();
  }, [vault, error, started, busy, setCalm]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-still", settings.motion === false);
  }, [settings.motion]);
  // Schedule drafts, whoever wrote them.
  const draftTracks = useRef<Track[]>([]);
  draftTracks.current = vault?.tracks ?? [];
  const hasVault = !!vault;
  useEffect(() => {
    if (hasVault) return watchDraft(() => draftTracks.current, (day) => (setExam(null), setView(day ? "today" : "schedule")));
  }, [hasVault]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <b>{isMap(openRel) ? mapName(openRel) : stem(openRel)}</b>
        </>
      );
    }
    return null;
  })();

  return (
    <>
    {calm && (
      <Meditation
        key={calm.locked ? "first" : "tab"}
        {...calm}
        firstTime={calm.locked && !settings.meditate}
        onNever={() => {
          setSettings({ ...settings, meditate: "never" });
          setCalm(null);
        }}
        onDone={() => {
          if (calm.locked && !settings.meditate) setSettings({ ...settings, meditate: "always" });
          setCalm(null);
        }}
      />
    )}
    <div inert={!!calm} className={`app ${navOpen ? "nav-open" : ""} ${board ? "board-mode" : ""} ${stage === "sim" && noPage ? "no-page" : ""}`}>
      <CheckIn tracks={vault.tracks} name={settings.name} daily={settings.checkin !== false} exam={sitting} onName={(name) => setSettings({ ...settings, name })} onPlanned={() => setView("today")} />
      <ReviewReminder tracks={vault.tracks} onOpenReview={() => setView("practice")} />
      {bgPic && <div className="app-bg" style={{ backgroundImage: `url("${bgPic}")`, filter: look.bgBlur ? `blur(${look.bgBlur}px)` : undefined }} />}
      <div className="nav-scrim" onClick={() => setNavOpen(false)} />
      <Sidebar
        onNavigate={() => setNavOpen(false)}
        vault={vault}
        activeTrack={trackId}
        view={view}
        agentOpen={agentOpen}
        onView={(v) => (setExam(null), setView(v as View))}
        onTrack={goTrack}
        onSearch={() => setPalette(true)}
        onAgent={() => setAgentOpen((a) => !a)}
        onChangeVault={pickVault}
        onNewTrack={() => setNewTrack(true)}
      />
      <main className="main" style={board && pageWidth ? { flexBasis: pageWidth } : undefined}>
        <div className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setNavOpen(true)} title="Menu">
            <Menu size={18} />
          </button>
          <button className="icon-btn" onClick={back} title="Back (Alt+Left)" disabled={hist.i <= 0}>
            <ArrowLeft size={17} />
          </button>
          <button className="icon-btn" onClick={forward} title="Forward (Alt+Right)" disabled={hist.i >= hist.stack.length - 1}>
            <ArrowRight size={17} />
          </button>
          <div className="crumbs">{crumbs}</div>
          <div className="spacer" />
          {view === "page" && openRel && isMarkdown(openRel) && (
            <div className="segmented page-mode" title="Read, Edit or Split. Ctrl+E switches Read and Edit">
              <button className={mode === "read" ? "on" : ""} onClick={() => setMode("read")}>
                <BookOpen size={14} /> <span>Read</span>
              </button>
              <button className={mode === "edit" ? "on" : ""} onClick={() => setMode("edit")}>
                <Pencil size={14} /> <span>Edit</span>
              </button>
              <button className={mode === "split" ? "on" : ""} onClick={() => setMode("split")}>
                <Columns2 size={14} /> <span>Split</span>
              </button>
            </div>
          )}
          {view === "page" && openRel && isMarkdown(openRel) && (
            <button className="btn small share-btn" onClick={() => setSharing(openRel)} title="Make a file of this note to send to a friend">
              <Share2 size={14} /> <span>Share</span>
            </button>
          )}
          {view === "page" && openRel && isMarkdown(openRel) && (
            <button className="icon-btn" onClick={() => setPastOf({ rel: openRel })} title="History: older versions of this note">
              <HistoryIcon size={17} />
            </button>
          )}
          <button className="icon-btn" onClick={() => setPalette(true)} title="Search (Ctrl+K)">
            <Search size={17} />
          </button>
          <button className="icon-btn" onClick={() => setAgentOpen((a) => !a)} title="Agent (Ctrl+J)">
            <Bot size={17} />
          </button>
        </div>
        <OpenFiles files={openFiles} current={view === "page" ? openRel : null} tracks={vault.tracks} onOpen={openPage} onClose={closeFile} />
        <div className="content" ref={content}>
          <SafeArea on={`${view}:${view === "page" ? openRel : trackId}`}>
          {view === "today" && (
            <Today vault={vault} refreshKey={refreshKey} onNewTrack={() => setNewTrack(true)} onTrack={(id) => goTrack(id)} onOpen={openPage} onPractice={() => setView("practice")} onSchedule={() => (setExam(null), setView("schedule"))} onExam={openExam} onAsk={(p) => askAgent(p)} />
          )}
          {view === "practice" && (
            <div className="page-wrap">
              <div className="hero">
                <div>
                  <h1>Practice</h1>
                  <p>One place for the practice from all your courses. It is the same practice as inside each course, with the same progress.</p>
                </div>
              </div>
              <PracticeTabs tracks={vault.tracks} intent={practiceAt} vaultPath={vault.path} refreshKey={refreshKey} onOpen={openPage} onAsk={askAgent} onTrack={(id, intent) => goTrack(id, "practice", intent)} />
            </div>
          )}
          {view === "schedule" && <Schedule tracks={vault.tracks} vaultPath={vault.path} refreshKey={refreshKey} onAsk={askAgent} exam={exam} onExam={openExam} onPractice={(id, intent) => goTrack(id, "practice", intent)} onOpen={openPage} />}
          {view === "mind" && (
            <div className={`graph-page ${mindMode === "brain" ? "" : "flat"}`}>
              <div className="segmented mind-mode">
                <button className={mindMode === "brain" ? "on" : ""} onClick={() => setMindMode("brain")}>
                  Brain
                </button>
                <button className={mindMode === "graph" ? "on" : ""} onClick={() => setMindMode("graph")}>
                  Graph
                </button>
                <button className={mindMode === "maps" ? "on" : ""} onClick={() => setMindMode("maps")} title="Maps you drew yourself">
                  My maps
                </button>
              </div>
              {mindMode === "maps" ? (
                <div className="page-wrap maps-page">
                  <Maps tracks={vault.tracks} refreshKey={refreshKey} onOpen={openPage} />
                </div>
              ) : mindMode === "brain" ? (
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
              <Ink tracks={vault.tracks} refreshKey={refreshKey} onAsk={askAgent} />
            </div>
          )}
          {view === "toolkit" && <Toolkit />}
          {view === "labs" && <Labs vaultPath={vault.path} track={track} sims={sims} refreshKey={refreshKey} onAsk={(p) => askAgent(p, track)} />}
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
              vaultPath={vault.path}
              key={track.id}
              initialTab={lastTab.current.get(track.id)}
              onTab={(t, folder) => {
                lastTab.current.set(track.id, t);
                setSection(`track:${track.id}:${t}:${folder}`);
              }}
              practiceIntent={practiceIntent}
              onToast={showToast}
              refreshKey={refreshKey}
              onAsk={askAgent}
              onOpen={openPage}
              onNewNote={() => setNewNoteIn(noteFolder(track))}
              onEdit={() => setEditTrack(track)}
              onAgent={() => setAgentOpen(true)}
              onDeleted={() => setPastOf({ rel: null, prefix: prefixOf(track) })}
            />
          )}
          {view === "page" && openRel && (
            <PageView
              key={`${openRel}:${restored}`}
              rel={openRel}
              track={track}
              mode={mode}
              changed={changed}
              onOpen={openPage}
              onAsk={askAgent}
              onSaved={() => setRefreshKey((k) => k + 1)}
              onHistory={() => setPastOf({ rel: openRel })}
            />
          )}
          {view === "meditate" && <MeditatePage settings={settings} onChange={setSettings} />}
          {view === "settings" && <SettingsView settings={settings} vaultPath={vault.path} onMeditate={() => setView("meditate")} onChange={setSettings} />}
          </SafeArea>
        </div>
        <StatusLine vaultPath={vault.path} track={view === "track" || view === "page" ? track : undefined} openRel={view === "page" ? openRel : null} agentOpen={agentOpen} onAgent={() => setAgentOpen((a) => !a)} />
        <UpdateCard />
        {board && <Edge side="right" min={260} max={() => window.innerWidth - (agentOpen ? 700 : 400)} onWidth={setPageWidth} />}
      </main>
      {stage === "board" && (
        <AgentBoard
          vaultPath={vault.path}
          text={boardText ?? ""}
          track={view === "schedule" && !exam ? undefined : track}
          onAsk={(p) => askAgent(p, track ?? undefined)}
          onClose={() => setStage(null)}
          onSim={() => setStage("sim")}
          onToast={showToast}
        />
      )}
      {stage === "sim" && (
        <Suspense fallback={<section className="agent-board sim-stage" />}>
          <SimStage
            sims={sims}
            pick={simPick}
            building={building}
            track={view === "schedule" && !exam ? undefined : track}
            pageOpen={view === "page" && !!openRel}
            agentOpen={agentOpen}
            noPage={noPage}
            onNoPage={setNoPage}
            onPick={setSimPick}
            onGiveUp={() => setBuilding(null)}
            onAgent={() => setAgentOpen(true)}
            onBoard={() => setStage("board")}
            onVideo={(topic) => startVideo({ topic, track })}
            onClose={() => (setStage(null), setNoPage(null))}
            onLabs={() => (setStage(null), setNoPage(null), setView("labs"))}
            onToast={showToast}
          />
        </Suspense>
      )}
      {agentOpen && (
        <AgentPanel
          stage={stage}
          width={panelWidth}
          onWidth={setPanelWidth}
          refreshKey={refreshKey}
          onAsk={askAgent}
          track={view === "schedule" && !exam ? undefined : track}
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
          onFriend={(note) => {
            setNewNoteIn(null);
            setFriendNote(note);
          }}
          onCreate={async (title) => {
            const rel = await api.createNote(newNoteIn, title);
            setNewNoteIn(null);
            setMode("edit");
            openPage(rel);
          }}
        />
      )}
      {friendNote && (
        <FriendNote
          note={friendNote}
          tracks={vault.tracks}
          trackId={track?.id}
          onClose={() => setFriendNote(null)}
          onKept={(rel) => {
            setFriendNote(null);
            setMode("read");
            setRefreshKey((k) => k + 1);
            openPage(rel);
            showToast(`Added to ${trackOf(vault.tracks, rel)?.name ?? "your notes"}`);
          }}
        />
      )}
      {finished && <ChapterDone studied={finished} onAsk={askAgent} onClose={() => setFinished(null)} />}
      {guessing && <GuessDialog studied={guessing} onAsk={askAgent} onClose={() => setGuessing(null)} />}
      {mocking && <MockDialog {...mocking} tracks={vault.tracks} vaultPath={vault.path} onClose={() => setMocking(null)} />}
      {sitting && (
        <MockExam
          run={run}
          track={vault.tracks.find((t) => t.id === run.trackId)}
          vaultPath={vault.path}
          onAsk={askAgent}
          onDone={() => run.trackId && goTrack(run.trackId, "practice", { tab: "quiz" })}
        />
      )}
      {explaining && <ExplainAloud studied={explaining} onAsk={askAgent} onOpen={openPage} onClose={() => setExplaining(null)} />}
      {pastOf && (
        <HistoryDialog
          rel={pastOf.rel}
          prefix={pastOf.prefix}
          onClose={() => setPastOf(null)}
          onRestored={(rel) => {
            setPastOf(null);
            setRestored((n) => n + 1); // read the page again
            setRefreshKey((k) => k + 1);
            if (pastOf.rel === null) openPage(rel);
            showToast(pastOf.rel === null ? "The note is back" : "The older version is back. The newer one is in History.");
          }}
        />
      )}
      {sharing && <ShareDialog rel={sharing} read={() => api.readText(sharing)} paper="note" onClose={() => setSharing(null)} />}
      <FloatingTimer />
      <Buddy />
      {toast && <div className="toast">{toast}</div>}
      {tryout && <SimTryout key={`${tryout.file}@${tryout.saved}`} sim={tryout} onDone={() => setTryout(null)} />}
      {newVideo && !toast && (
        <div className="toast ask" role="status">
          Your video is ready: {stem(newVideo).replace(/\.\w+$/, "").replace(/-/g, " ")}
          <button
            className="btn small primary"
            onClick={() => {
              setStage(null); // the page gets the room
              openPage(newVideo);
              setNewVideo(null);
            }}
          >
            <Play size={13} /> Watch it
          </button>
          <button className="icon-btn" onClick={() => setNewVideo(null)} title="Later" aria-label="Later">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
    </>
  );
}
