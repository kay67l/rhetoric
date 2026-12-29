import { isWindows } from "./platform";
import type { Look } from "./appearance";

export type Theme = "terminal" | "board" | "blackboard" | "system" | "light" | "dark";

export interface AgentDef {
  id: string;
  label: string;
  /** Command run in the Track folder; empty = a plain terminal. */
  command: string;
  note: string;
}

export interface Settings {
  lastVault: string | null;
  theme: Theme;
  agents: AgentDef[];
  defaultAgent: string;
  look?: Look;
  /** What Rhetoric calls you. */
  name?: string;
  /** The daily "how much energy do you have" question; on unless turned off. */
  checkin?: boolean;
  /** Look for new versions when online; on unless turned off. Installing always asks. */
  updates?: boolean;
  /** Meditate before Rhetoric opens. Not there: never asked yet, so it is offered. */
  meditate?: "always" | "daily" | "never";
  /** Count the time spent on theory and on practice; on unless turned off. */
  balance?: boolean;
  /** Animations; on unless turned off. */
  motion?: boolean;
}

export const DEFAULT_AGENTS: AgentDef[] = [
  {
    id: "claude",
    label: "Claude Code",
    command: "claude",
    note: "Signs in with your Claude plan (Pro or higher). Install: " + (isWindows ? "irm https://claude.ai/install.ps1 | iex (in PowerShell; needs Git for Windows)" : "curl -fsSL https://claude.ai/install.sh | bash"),
  },
  {
    id: "antigravity",
    label: "Antigravity CLI",
    command: "agy",
    note: "Google's agent, which replaced Gemini CLI. Signs in with your Google account.",
  },
  {
    id: "opencode",
    label: "OpenCode",
    command: "opencode",
    note: "Open-source agent that works with many models, including free ones through OpenRouter (set your key inside OpenCode with /connect; Rhetoric never stores it). Install: " + (isWindows ? "npm i -g opencode-ai" : "curl -fsSL https://opencode.ai/install | bash"),
  },
  {
    id: "shell",
    label: "Terminal",
    command: "",
    note: "A plain terminal in the Track folder.",
  },
];

const KEY = "rhetoric.settings.v1";

export function loadSettings(): Settings {
  const base: Settings = { lastVault: null, theme: "terminal", agents: DEFAULT_AGENTS, defaultAgent: "claude" };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const s = JSON.parse(raw) as Partial<Settings>;
    // 0.5.0: the developer look became the default once
    if (!localStorage.getItem("rhetoric.look.v5")) {
      localStorage.setItem("rhetoric.look.v5", "1");
      s.theme = "terminal";
    }
    // add agents that newer versions ship (e.g. OpenCode in 0.5.0) without touching edited ones
    const agents = s.agents?.length ? [...s.agents] : [...DEFAULT_AGENTS];
    for (const d of DEFAULT_AGENTS) if (!agents.some((a) => a.id === d.id)) agents.splice(Math.max(0, agents.length - (agents[agents.length - 1]?.id === "shell" ? 1 : 0)), 0, d);
    return { ...base, ...s, agents };
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}
