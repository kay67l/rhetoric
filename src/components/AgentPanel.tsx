import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Bot, Box, EyeOff, GraduationCap, Presentation, Send, Sparkles, ChevronDown, MessageSquare, Pencil, PenLine, Play, Plus, RotateCcw, ShieldCheck, Square, Trash2, X } from "lucide-react";
import WebPane from "./WebPane";
import VoiceBar from "./VoiceBar";
import Ink from "./Ink";
import Edge from "./Edge";
import { chatCommand, groupChats, loadChats, saveChats, splitName, uuid, type Chat } from "../chats";
import { api, isPdf, stem, type Track } from "../api";
import { AGENT_HELP, type AgentDef } from "../settings";
import { agentReady, pasteToAgent } from "../agentSend";
import { COACH_OFF, COACH_ON, setCoach, wantsCoach } from "../coach";
import { NOW_FILE, agentHint } from "../viewing";
import { BOARD_DIR } from "../board";
import { SIM_DIR, startSim, writeHowTo } from "../sims";
import { ALL_SITES, goesOutside } from "../outside";
import { SPLIT_FILE } from "../path";
import { pathGuide } from "../skillGuide";
import { TUTORIAL_DIR } from "../tutorial";
import { isWindows, shq } from "../platform";
import { openLink } from "./Skills";
import { DRAFT_FILE } from "../planner";
import { startQuiz, useQuizRun } from "../quizRun";

const OLD_OK = "rhetoric.opencode1"; // they know, and stay with version 1
const NOTES_FILE = ".rhetoric/agent-notes.md";

interface Session {
  term: Terminal;
  fit: FitAddon;
  el: HTMLDivElement;
  running: boolean;
  started: boolean;
  lastOutput: number;
  startedAt: number;
  left: boolean; // the agent quit and a plain shell is showing
  failed: boolean; // it quit right after it was started: not installed, or not working
  version: number | null; // of OpenCode
  coach: boolean; // this conversation is in coach mode
}

// Terminals live outside React so switching Tracks keeps each conversation.
const sessions = new Map<string, Session>();
let listening = false;

function ensureListeners(onExit: (id: string) => void) {
  if (listening) return;
  listening = true;
  listen<{ id: string; data: string }>("pty://data", (e) => {
    const s = sessions.get(e.payload.id);
    if (!s) return;
    s.lastOutput = Date.now();
    s.term.write(e.payload.data);
  });
  listen<string>("pty://exit", (e) => {
    const s = sessions.get(e.payload);
    if (s) {
      s.running = false;
      s.term.write("\r\n\x1b[90m[session ended]\x1b[0m\r\n");
    }
    onExit(e.payload);
  });
}

function getSession(id: string): Session {
  let s = sessions.get(id);
  if (!s) {
    const term = new Terminal({
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", "Source Code Pro", "Noto Sans Mono", monospace',
      fontSize: 13,
      cursorBlink: true,
      allowProposedApi: true,
      scrollback: 5000,
      theme: { background: "#111114", foreground: "#e6e5ea", cursor: "#8fa6ff", selectionBackground: "#3a3f5c" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    const el = document.createElement("div");
    el.style.height = "100%";
    term.open(el);
    term.onData((d) => {
      if (sessions.get(id)?.running) void api.ptyWrite(id, d);
    });
    const made: Session = { term, fit, el, running: false, started: false, lastOutput: 0, startedAt: 0, left: false, failed: false, version: null, coach: false };
    // printed by the shell when the agent quits (see pty.rs)
    term.parser.registerOscHandler(777, (d) => {
      if (d === "rhetoric-agent-left") {
        made.left = true;
        made.failed = Date.now() - made.startedAt < 6000;
        if (made.failed) window.dispatchEvent(new Event("rhetoric-agent-failed"));
      }
      return true;
    });
    s = made;
    sessions.set(id, s);
  }
  return s;
}

interface Props {
  track?: Track;
  vaultPath: string;
  agents: AgentDef[];
  defaultAgent: string;
  openRel: string | null;
  inject: { text: string; n: number } | null;
  onAgentChange: (id: string) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
  stage: "board" | "sim" | null; // what is showing beside the agent
  width: number | null;
  onWidth: (w: number | null) => void;
  refreshKey: number;
  onAsk: (prompt: string, track?: Track) => void;
}

type Mode = "agent" | "gemini" | "ink";
const savedMode = () => (localStorage.getItem("rhetoric.agentMode") as Mode) ?? "agent";

export default function AgentPanel({ track, vaultPath, agents, defaultAgent, openRel, inject, onAgentChange, onClose, onToast, stage, width, onWidth, refreshKey, onAsk }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [agentId, setAgentId] = useState(defaultAgent);
  const [, force] = useState(0);
  const agent = agents.find((a) => a.id === agentId) ?? agents[0];
  const cwd = track?.rel ?? "";
  const scopeKey = `${track?.id ?? "vault"}::${agent.id}`;
  const [chats, setChats] = useState<Chat[]>([]);
  const [geminiHidden, setGeminiHidden] = useState(false);
  const picked = useRef("");

  /** Send the highlighted text, or else the open page, into the Gemini panel's message box. */
  const sendToGemini = async () => {
    const sel = picked.current;
    picked.current = "";
    let body = sel;
    const name = openRel ? openRel.split("/").pop()!.replace(/\.md$/i, "") : "";
    if (!body) {
      if (!openRel || !/\.(md|markdown|txt|csv|tex|py|js|ts|c|cpp|java|m)$/i.test(openRel)) {
        onToast("Open a note (or highlight some text) first, then press Send this page.");
        return;
      }
      body = (await api.readText(openRel)).replace(/^---\n[\s\S]*?\n---\n/, "").trim();
    }
    const MAX = 30000;
    if (body.length > MAX) body = body.slice(0, MAX) + "\n\n[cut here: the page is longer]";
    const text = `${sel ? `From my notes${name ? ` (${name})` : ""}:` : `My notes: ${name}`}\n\n${body}\n\n`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard may be unavailable */
    }
    let put = false;
    try {
      put = await api.embedInsertText(`embed-gemini-${track?.id ?? "vault"}`, text);
    } catch {
      put = false;
    }
    onToast(put ? `${sel ? "Highlighted text" : "Page"} put in Gemini's box (also copied, so Ctrl+V works if Gemini wasn't ready). Add your question and press Enter.` : "Copied. Click Gemini's message box and paste (Ctrl+V).");
  };
  const [chatId, setChatIdState] = useState<string | null>(() => localStorage.getItem(`rhetoric.chat.${scopeKey}`));
  const [picker, setPicker] = useState(false);
  const [oldOk, setOldOk] = useState(() => localStorage.getItem(OLD_OK) === "1");
  const [mode, setModeState] = useState<Mode>(savedMode);
  useEffect(() => {
    const f = () => setModeState(savedMode());
    window.addEventListener("rhetoric-agent-mode", f);
    return () => window.removeEventListener("rhetoric-agent-mode", f);
  }, []);
  const setMode = (m: Mode) => {
    localStorage.setItem("rhetoric.agentMode", m);
    setModeState(m);
  };
  useEffect(() => {
    loadChats().then(setChats);
  }, []);
  useEffect(() => {
    setChatIdState(localStorage.getItem(`rhetoric.chat.${scopeKey}`));
  }, [scopeKey]);
  const setChatId = (id: string | null) => {
    if (id) localStorage.setItem(`rhetoric.chat.${scopeKey}`, id);
    else localStorage.removeItem(`rhetoric.chat.${scopeKey}`);
    setChatIdState(id);
  };
  const mine = chats.filter((c) => c.track === (track?.id ?? "vault") && c.agent === agent.id);
  const chat = mine.find((c) => c.id === chatId) ?? null;
  const updateChats = async (next: Chat[]) => {
    setChats(next);
    await saveChats(next);
  };
  const sid = chat ? `chat::${chat.id}` : scopeKey;
  const session = getSession(sid);
  const lastInject = useRef(0);
  // The agent's window would give away a mock exam's questions.
  const quiz = useQuizRun();
  const [peek, setPeek] = useState("");
  const curtain = quiz?.mock && (quiz.stage === "writing" || quiz.stage === "ready") && session.started && peek !== quiz.rel;

  useEffect(() => ensureListeners(() => force((n) => n + 1)), []);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    window.addEventListener("rhetoric-agent-failed", f);
    return () => window.removeEventListener("rhetoric-agent-failed", f);
  }, []);

  // Show this Track's terminal and keep it sized to the panel.
  useEffect(() => {
    const h = host.current;
    if (!h) return;
    h.replaceChildren(session.el);
    const fitNow = () => {
      try {
        session.fit.fit();
        if (session.running) void api.ptyResize(sid, session.term.cols, session.term.rows);
      } catch {
        /* not visible yet */
      }
    };
    fitNow();
    const ro = new ResizeObserver(fitNow);
    ro.observe(h);
    session.term.focus();
    return () => ro.disconnect();
  }, [sid, session]);

  // When the Track's rules or wiki live higher up (a shared concepts/ or SCHEMA.md),
  // let Claude Code read the whole vault too.
  const shared = !!track?.rel && [track.wiki, track.schema, track.log].some((r) => r && !r.startsWith(`${track.rel}/`));
  const isOpenCode = agent.id === "opencode" || /(^|[\s/\\])opencode(\.exe)?(\s|$)/.test(agent.command ?? "");
  const readsNotes = agent.id === "claude" || agent.id === "antigravity" || isOpenCode; // from the moment they start
  const command = (online: boolean, version: number | null) => {
    if (!agent.command) return null;
    const sq = shq;
    let c = agent.command;
    const second = isOpenCode && (version ?? 0) > 1;
    // OpenCode 2 shares one server between all its windows. A server that already runs never hears what is
    // said below, so it gets one of its own; its chats and sign-ins stay the same.
    if (second && !/--(standalone|server)\b/.test(c)) c += " --standalone";
    if (shared && agent.id === "claude" && !c.includes("--add-dir")) c += ` --add-dir ${sq(vaultPath)}`;
    // let Claude see what's open in the app (.rhetoric/now-viewing.md)
    if (agent.id === "claude" && !c.includes("--append-system-prompt")) c += ` --add-dir ${sq(`${vaultPath}/.rhetoric`)} --append-system-prompt ${sq(agentHint(vaultPath, wantsCoach()))}`;
    // Board steps, quizzes, checks and schedule drafts are saved without asking each time (only those places).
    if (agent.id === "claude" && !isWindows && !c.includes("--allowedTools")) c += ` --allowedTools ${sq([`${BOARD_DIR}/**`, `${SIM_DIR}/**`, `${TUTORIAL_DIR}/**`, DRAFT_FILE, SPLIT_FILE, "**/questions/quizzes/**", "**/questions/guesses/**", "**/questions/explained/**", "**/questions/past-papers.md", "**/questions/more-*.md", "**/maps/*-questions.md"].map((p) => `Edit(/${vaultPath}/${p})`).concat(online ? ["WebSearch", ...ALL_SITES.map((s) => `WebFetch(domain:${s})`)] : []).join(","))}`;
    // OpenCode reads the same notes through an extra instructions file.
    if (isOpenCode && !c.includes("OPENCODE_CONFIG_CONTENT")) {
      const cfg = sq(
        JSON.stringify({
          instructions: [`${vaultPath}/${NOTES_FILE}`],
          // the board and "what is open" live beside the Track folder: no permission question for them
          // (and version 2 asks before it goes anywhere else, as version 1 did)
          permission: { external_directory: { ...(second ? { "*": "ask" } : {}), [`${vaultPath}/.rhetoric/**`]: "allow", [`${vaultPath}/.claude/skills/**`]: "allow" }, ...(online ? { webfetch: "allow", websearch: "allow" } : {}) },
        }),
      );
      c = isWindows ? `$env:OPENCODE_CONFIG_CONTENT=${cfg}; ${c}` : `OPENCODE_CONFIG_CONTENT=${cfg} ${c}`;
      // older versions only search the web when this is set; it needs no key
      if (online) c = isWindows ? `$env:OPENCODE_ENABLE_EXA="1"; ${c}` : `OPENCODE_ENABLE_EXA=1 ${c}`;
    }
    return c;
  };

  const start = async () => {
    await writeHowTo().catch(() => undefined);
    await pathGuide(vaultPath, track).catch(() => undefined);
    // Agents other than Claude Code learn about the open page and the board from this file.
    await api.writeText(NOTES_FILE, `# Notes for AI agents working in Rhetoric\n\n${agentHint(vaultPath, wantsCoach())}\n`).catch(() => undefined);
    if (agent.id === "antigravity" && track?.rel) {
      const rel = `${track.rel}/AGENTS.md`;
      const has = await api.readText(rel).catch(() => null);
      if (has === null) await api.writeText(rel, `# Agent notes\n\nRead ${vaultPath}/${NOTES_FILE} first: it says what the user has open in the Rhetoric app and how to use its live whiteboard and simulations.\n`).catch(() => undefined);
    }
    session.version = isOpenCode ? await api.agentVersion(agent.command).catch(() => null) : null;
    session.term.reset();
    session.left = session.failed = false;
    const at = (session.startedAt = Date.now());
    session.fit.fit();
    // tutorials may look online for what the course leaves out, unless the user has switched that off
    const base = command(await goesOutside().catch(() => false), session.version);
    await api.ptySpawn(sid, cwd, base === null ? null : chatCommand(base, agent.id, chat), session.term.cols, session.term.rows);
    if (chat) void updateChats(chats.map((c) => (c.id === chat.id ? { ...c, used: agent.id === "claude" || c.used, last: Date.now() } : c)));
    session.running = true;
    session.started = true;
    session.coach = readsNotes && wantsCoach();
    session.term.focus();
    force((n) => n + 1);
    return at;
  };

  const stop = async () => {
    await api.ptyKill(sid);
    session.running = false;
    force((n) => n + 1);
  };

  /** Type a request into the agent. True once it is on its way. */
  const send = async (text: string): Promise<boolean> => {
    const no = (why: string) => (onToast(why), false);
    if (!agent.command) return no("Pick an agent first: a plain terminal can't answer questions.");
    const write = (d: string) => api.ptyWrite(sid, d);
    // Never type a question into the plain shell an agent leaves behind when it quits.
    const fresh = !session.running || session.left;
    if (fresh) {
      const at = await start();
      const ok = await agentReady(session, at, isWindows);
      if (session.left || !session.running) return no(`${agent.label} didn't start. The reason is in the agent window.`);
      if (!ok) return no(`${agent.label} is taking long to start. Try again when its text box shows.`);
    }
    // An agent that doesn't read the notes hears about coach mode with the first request.
    const coach = fresh && wantsCoach() && !session.coach && text !== COACH_ON;
    // No Enter unless the question is in the box: Enter could answer something else, like a sign-in or permission question.
    const sent = await pasteToAgent(session, coach ? `${COACH_ON}\n\nMy first request: ${text}` : text, write, fresh ? 3 : 1);
    if (sent) await write("\r");
    else onToast(`${agent.label} isn't ready for a question: it may be asking you something first. Answer it in the agent window, then try again.`);
    if (sent && coach) session.coach = true;
    session.term.focus();
    return sent;
  };

  // Coach mode belongs to a conversation; a new one starts the way the switch was left.
  const live = session.running && !session.left;
  const coached = live ? session.coach : wantsCoach();
  const toggleCoach = async () => {
    const on = !coached;
    if (live && !(await send(on ? COACH_ON : COACH_OFF))) return;
    session.coach = on;
    setCoach(on);
    force((n) => n + 1);
  };

  useEffect(() => {
    if (inject && inject.n !== lastInject.current) {
      lastInject.current = inject.n;
      setMode("agent"); // show the answer
      void send(inject.text);
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const prepare = async () => {
    if (!track) return;
    const made = await api.prepareAgent(track.rel, track.schema, track.sources).catch((e) => {
      onToast(String(e));
      return null;
    });
    if (made) onToast(made.length ? `Created ${made.join(" and ")}` : "This Track is already set up");
  };

  const pageRel = openRel && track && (track.rel === "" || openRel.startsWith(`${track.rel}/`)) ? openRel : null;
  const local = (rel: string) => (track?.rel ? rel.slice(track.rel.length + 1) : rel);
  const quick = [
    track?.sources && { label: "Ingest newest source", text: `Ingest the newest file in ${local(track.sources)}/ into the wiki, following the track's rules. Show me what you will change first.` },
    track?.wiki && { label: "Check the wiki", text: "Run a health check on this track's wiki: contradictions, orphan pages, missing links and concepts without a page. List the problems before fixing anything." },
    pageRel && { label: "Simulate this page", text: "", run: () => startSim({ track, page: true, topic: `the main idea on the page I have open (${local(pageRel)})` }) },
    pageRel && { label: "Quiz me on this page", text: "", run: () => startQuiz({ track, n: 5, topic: stem(pageRel).replace(/\.[a-z]+$/i, ""), from: `about ${local(pageRel)}${isPdf(pageRel) ? `, on the pages around the one I have open (${vaultPath.replace(/\/$/, "")}/${NOW_FILE} says which page that is)` : ""}, from easy to hard, each one in a different form, some of them multiple choice` }) },
    pageRel && { label: "Explain what I'm looking at", text: `Read ${vaultPath.replace(/\/$/, "")}/${NOW_FILE} to see the page I have open and anything I highlighted, then explain that part simply and point me to where it comes from.` },
  ].filter(Boolean) as { label: string; text: string; run?: () => void }[];

  return (
    <aside className="agent" style={width ? { width } : undefined}>
      <Edge side="left" min={320} max={() => window.innerWidth * 0.7} onWidth={onWidth} />
      <div className="agent-head">
        <div className="agent-title">
          <Bot size={17} />
          Agent
          {track && (
            <>
              <span className="dot" style={{ background: track.colour }} /> <span className="agent-track">{track.name}</span>
            </>
          )}
          <div className="spacer" />
          <button className={`btn small ${stage === "sim" ? "primary" : ""}`} onClick={() => window.dispatchEvent(new Event("rhetoric-sim-toggle"))} title="Name a topic and the agent builds it as a live 3D simulation">
            <Box size={13} /> Simulate
          </button>
          <button className={`btn small ${stage === "board" ? "primary" : ""}`} onClick={() => window.dispatchEvent(new Event("rhetoric-board"))} title="A whiteboard where the agent writes its working, equations and diagrams as it explains">
            <Presentation size={13} /> Board
          </button>
          <button className="icon-btn" onClick={onClose} title="Close (Ctrl+J)">
            <X size={16} />
          </button>
        </div>
        <div className="segmented agent-mode">
          <button className={mode === "agent" ? "on" : ""} onClick={() => setMode("agent")}>
            <Bot size={13} /> Agent
          </button>
          <button className={mode === "gemini" ? "on" : ""} onClick={() => setMode("gemini")}>
            <Sparkles size={13} /> Gemini
          </button>
          <button className={mode === "ink" ? "on" : ""} onClick={() => setMode("ink")} title="Write by hand beside what you're reading">
            <PenLine size={13} /> Ink
          </button>
        </div>
        {mode === "gemini" && (
          <div className="agent-row">
            <button className="btn small" onClick={() => void api.embedReload(`embed-gemini-${track?.id ?? "vault"}`, "https://gemini.google.com/app")} title="New chat">
              <RotateCcw size={13} /> New chat
            </button>
            <button
              className="btn small primary"
              onMouseDown={(e) => {
                e.preventDefault(); // keep the highlight
                picked.current = window.getSelection()?.toString().trim() ?? "";
              }}
              onClick={() => void sendToGemini()}
              title="Put the open page (or the part you highlighted) into Gemini's message box"
            >
              <Send size={13} /> Send this page
            </button>
            <button className="btn small ghost" onClick={() => setGeminiHidden(true)} title="Use the Gemini menu on the Track page to bundle notes to attach">
              Attach my notes…
            </button>
          </div>
        )}
        {mode === "agent" && <div className="agent-row">
          <select
            value={agent.id}
            onChange={(e) => {
              setAgentId(e.target.value);
              onAgentChange(e.target.value);
            }}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          {session.running ? (
            <>
              <button className="btn small" onClick={start} title="Restart">
                <RotateCcw size={14} /> Restart
              </button>
              <button className="btn small" onClick={stop}>
                <Square size={13} /> Stop
              </button>
            </>
          ) : (
            <button className="btn small primary" onClick={start}>
              <Play size={14} /> Start
            </button>
          )}
          <button className="btn small chat-btn" onClick={() => setPicker((p) => !p)} title="Named chats you can come back to">
            <MessageSquare size={13} /> <span>{chat ? chat.name : "Quick chat"}</span> <ChevronDown size={13} />
          </button>
          {agent.command && (
            <button className={`btn small ${coached ? "primary" : ""}`} aria-pressed={coached} onClick={() => void toggleCoach()} title={coached ? "Coach mode is on. Press to get direct answers again" : "Coach mode: the agent asks what you think first and gives hints, not answers"}>
              <GraduationCap size={14} /> Coach
            </button>
          )}
          {track && (track.schema || track.sources) && agent.id === "claude" && (
            <button className="btn small ghost" onClick={prepare} title="Create CLAUDE.md pointing at the track rules, and stop the agent editing sources">
              <ShieldCheck size={14} /> Set up track
            </button>
          )}
        </div>}
        {mode === "agent" && agent.command && coached && (
          <div className="coach-line">
            <span>Coach mode is on: hints first. Say "show me" when you want the full answer.</span>
            <button className="linkish" onClick={() => void toggleCoach()}>
              Turn it off
            </button>
          </div>
        )}
        {mode === "agent" && agent.command && session.started && (session.failed || (session.version === 1 && !oldOk)) && (
          <div className="coach-line">
            <span>{session.failed ? `${agent.label} didn't start.` : "This is OpenCode 1. Its free models have stopped: they need version 2."}</span>
            <button className="linkish" onClick={() => openLink(AGENT_HELP)}>
              {session.failed ? "How to set it up" : "How to update"}
            </button>
            {!session.failed && (
              <button className="linkish" onClick={() => (localStorage.setItem(OLD_OK, "1"), setOldOk(true))}>
                It works for me
              </button>
            )}
          </div>
        )}
        {mode === "agent" && agent.command && <VoiceBar vaultPath={vaultPath} onSay={send} />}
      </div>
      {mode === "ink" && (
        <div className="agent-ink">
          <Ink
            key={track?.id ?? "vault"}
            track={track}
            refreshKey={refreshKey}
            onAsk={onAsk}
            beside={openRel ? ` I was working from what is open in Rhetoric now; ${vaultPath.replace(/[\\/]$/, "")}/${NOW_FILE} shows it.` : ""}
          />
        </div>
      )}
      {mode === "gemini" && (
        <div className="agent-body">
          {geminiHidden ? (
            <div className="agent-idle">
              <p>
                To give Gemini your notes, open this Track's page and use <b>Gemini → Bundle this Track's notes</b>, then attach the file with Gemini's <b>+</b> button.
              </p>
              <button className="btn primary" onClick={() => setGeminiHidden(false)}>
                Back to Gemini
              </button>
            </div>
          ) : (
            <WebPane label={`embed-gemini-${track?.id ?? "vault"}`} url="https://gemini.google.com/app" hidden={picker} />
          )}
        </div>
      )}
      {mode === "agent" && picker && (
        <ChatPicker
          chats={mine}
          current={chat?.id ?? null}
          canResume={agent.id === "claude"}
          onPick={(id) => {
            setChatId(id);
            setPicker(false);
          }}
          onCreate={async (name) => {
            const c: Chat = { id: uuid(), name, track: track?.id ?? "vault", agent: agent.id, created: Date.now(), last: Date.now(), used: false };
            await updateChats([...chats, c]);
            setChatId(c.id);
            setPicker(false);
          }}
          onRename={(id, name) => void updateChats(chats.map((c) => (c.id === id ? { ...c, name } : c)))}
          onDelete={(id) => {
            void updateChats(chats.filter((c) => c.id !== id));
            void api.ptyKill(`chat::${id}`);
            if (chatId === id) setChatId(null);
          }}
        />
      )}
      <div className="agent-body" style={mode !== "agent" ? { display: "none" } : undefined}>
        <div className="agent-term" ref={host} style={{ visibility: session.started && !curtain ? "visible" : "hidden" }} />
        {curtain && (
          <div className="agent-idle">
            <EyeOff size={30} />
            <div>{quiz.stage === "writing" ? "Your mock exam is being written" : "Your mock exam is ready"}</div>
            <p>The agent window is covered, so that you don't see the questions before you start.</p>
            <button className="btn small" onClick={() => setPeek(quiz.rel)} title="For example if the agent is asking for permission">
              Show it anyway
            </button>
          </div>
        )}
        {!session.started && (
          <div className="agent-idle">
            <Bot size={34} />
            <div>
              {chat ? (
                <>
                  {chat.used && agent.id === "claude" ? "Continue" : "Start"} <b>{chat.name}</b>
                </>
              ) : (
                <>
                  Start {agent.label} in <b>{track?.name ?? "the vault"}</b>
                </>
              )}
            </div>
            <p>
              It runs in this Track's folder, so it can read every source, wiki page and note here. {agent.note}{" "}
              {agent.command && (
                <button className="linkish" onClick={() => openLink(AGENT_HELP)}>
                  Not installed yet? Step by step
                </button>
              )}
            </p>
            <button className="btn primary" onClick={start}>
              <Play size={15} /> {chat?.used && agent.id === "claude" ? "Resume chat" : `Start ${agent.label}`}
            </button>
            {!chat && (
              <button className="btn small ghost" onClick={() => setPicker(true)}>
                <MessageSquare size={13} /> Or name a chat to come back to later
              </button>
            )}
          </div>
        )}
      </div>
      {mode === "agent" && quick.length > 0 && (
        <div className="agent-foot">
          {quick.map((q) => (
            <button key={q.label} className="btn small" onClick={() => (q.run ? q.run() : void send(q.text))}>
              {q.label}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}

function ChatPicker({ chats, current, canResume, onPick, onCreate, onRename, onDelete }: { chats: Chat[]; current: string | null; canResume: boolean; onPick: (id: string | null) => void; onCreate: (name: string) => void; onRename: (id: string, name: string) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const create = () => {
    const n = name.trim().replace(/\s*\/\s*/g, " / ");
    if (n) onCreate(n);
    setName("");
  };
  return (
    <div className="chat-picker">
      <div className="cp-new">
        <input ref={input} autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} placeholder="New chat: Linear algebra / Echelon form" />
        <button className="btn small primary" disabled={!name.trim()} onClick={create}>
          <Plus size={13} /> New
        </button>
      </div>
      <p className="cp-help">Use "/" for topics: Subject / topic. {canResume ? "Each chat keeps its own conversation, so you can pick it up later." : "This agent can't reopen old conversations; names keep your terminals apart."}</p>
      <div className="cp-list">
        <button className={`cp-item ${current === null ? "on" : ""}`} onClick={() => onPick(null)}>
          <MessageSquare size={13} /> <span>Quick chat</span> <small>not saved</small>
        </button>
        {groupChats(chats).map(([topic, list]) => (
          <div key={topic || "_"} className="cp-group">
            {topic && (
              <div className="cp-topic">
                {topic}
                <button
                  className="icon-btn"
                  title={`New chat under ${topic}`}
                  onClick={() => {
                    setName(`${topic} / `);
                    input.current?.focus();
                  }}
                >
                  <Plus size={12} />
                </button>
              </div>
            )}
            {list.map((c) =>
              editing?.id === c.id ? (
                <div key={c.id} className="cp-item on">
                  <input
                    autoFocus
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && editing.name.trim()) {
                        onRename(c.id, editing.name.trim());
                        setEditing(null);
                      } else if (e.key === "Escape") setEditing(null);
                    }}
                    onBlur={() => {
                      if (editing.name.trim()) onRename(c.id, editing.name.trim());
                      setEditing(null);
                    }}
                  />
                </div>
              ) : (
                <div key={c.id} className={`cp-item ${current === c.id ? "on" : ""} ${topic ? "sub" : ""}`} onClick={() => onPick(c.id)}>
                  <MessageSquare size={13} />
                  <span>{topic ? splitName(c.name)[1] : c.name}</span>
                  <small>{new Date(c.last).toLocaleDateString()}</small>
                  <button className="icon-btn" title="Rename" onClick={(e) => (e.stopPropagation(), setEditing({ id: c.id, name: c.name }))}>
                    <Pencil size={12} />
                  </button>
                  <button
                    className={`icon-btn ${sure === c.id ? "danger-icon" : ""}`}
                    title={sure === c.id ? "Click again to delete" : "Delete"}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (sure === c.id) onDelete(c.id);
                      else setSure(c.id);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
