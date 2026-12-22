import { listen } from "@tauri-apps/api/event";
import { api, trackOf, type Track } from "./api";
import { buddySay } from "./buddy";
import { PRACTICE_RULES, practiceDirs, today } from "./practiceFiles";
import { loadSettings, type AgentDef } from "./settings";

/** Agents that can work in the background without a window. Any other agent gets the job in its panel. */
export const BACKGROUND_AGENTS = ["claude", "opencode", "antigravity"];
const PICK = "rhetoric.practiceAgent";

/** Agents you can pick for practice (everything except the plain terminal). */
export function practiceAgents(): AgentDef[] {
  return loadSettings().agents.filter((a) => a.command.trim());
}
export function practiceAgent(): AgentDef {
  const list = practiceAgents();
  const want = localStorage.getItem(PICK) ?? loadSettings().defaultAgent;
  return list.find((a) => a.id === want) ?? list[0];
}
export const setPracticeAgent = (id: string) => localStorage.setItem(PICK, id);

/** "Make practice from my new notes": for each Track with notes added or changed since the
 *  last press, the chosen agent (in the background, or in its panel) adds questions (question only) and flashcards. */
const KEY = "rhetoric.practiceBuilder";
const SKIP = /\/(questions|ink|past-questions|sources|raw)\//;

export function lastBuilt(vaultPath: string): number | null {
  const s = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, number>;
  return s[vaultPath] ?? null;
}

export async function buildPractice(tracks: Track[], vaultPath: string, only?: Track, ask?: (prompt: string, t?: Track) => void): Promise<string> {
  const agent = practiceAgent();
  const background = !!agent && BACKGROUND_AGENTS.includes(agent.id);
  const state = JSON.parse(localStorage.getItem(KEY) || "{}") as Record<string, number>;
  const since = state[vaultPath] ?? Date.now() - 7 * 86400000; // first time: the last week
  const startedAt = Date.now();
  const g = await api.graph("");
  const changed = new Map<string, string[]>();
  for (const n of g.nodes) {
    if (n.kind !== "note" || n.mtime <= since || n.rel.startsWith(".") || SKIP.test(`/${n.rel}`)) continue;
    const tr = trackOf(tracks, n.rel);
    if (!tr || tr.rel === "" || (only && tr.id !== only.id)) continue;
    const list = changed.get(tr.id) ?? [];
    list.push(n.rel.slice(tr.rel.length + 1));
    changed.set(tr.id, list);
  }
  if (!only) {
    state[vaultPath] = startedAt;
    localStorage.setItem(KEY, JSON.stringify(state));
  }
  if (!changed.size) return "No new or changed notes since last time.";

  const promptFor = (tr: Track, files: string[]) => {
    const d = practiceDirs(tr);
    return (
      `Practice builder for this Track (${today()}). These notes were added or changed recently: ${files.slice(0, 12).join(", ")}. ` +
      `For each, read it (and the sources it cites) and add: 2-4 practice questions to the right question bank in ${d.questions}/ (follow the bank format and SCHEMA.md: "### Qn", status:: unsolved, difficulty, source; the question only, never an attempt or solution), ` +
      `and 3-6 flashcards in ${d.flashcards}/<topic>.md. Don't duplicate questions or cards that already exist. Don't change anything else. ${PRACTICE_RULES} Finish with one line: what you added.`
    );
  };
  if (!background) {
    // Agents without a background mode: hand the job to the agent panel.
    const entries = [...changed];
    const first = tracks.find((x) => x.id === entries[0][0])!;
    if (entries.length === 1) ask?.(promptFor(first, entries[0][1]), first);
    else
      ask?.(
        entries
          .map(([id, files]) => {
            const tr = tracks.find((x) => x.id === id)!;
            return `In ${tr.rel}/: ${promptFor(tr, files)}`;
          })
          .join("\n\n"),
      );
    return `Sent the job to ${agent?.label ?? "the agent"} in the agent panel.`;
  }
  const pending = new Set<string>();
  const done: string[] = [];
  const un = await listen<{ tag: string; ok: boolean; text: string }>("auto-practice://done", (e) => {
    if (!pending.delete(e.payload.tag)) return;
    if (e.payload.ok) done.push(e.payload.tag);
    else buddySay(`Couldn't make practice for ${e.payload.tag}: is ${agent?.label ?? "the agent"} installed and signed in?`, "think", 10000);
    if (!pending.size) {
      un();
      if (done.length) buddySay(`New practice is ready for ${done.join(", ")}. It shows up in Practice.`, "happy", 10000);
    }
  });
  for (const [id, files] of changed) {
    const tr = tracks.find((x) => x.id === id)!;
    const prompt = promptFor(tr, files);
    pending.add(tr.name);
    try {
      await api.agentHeadless(tr.rel, prompt, tr.name, agent.id, agent.command);
    } catch {
      pending.delete(tr.name);
    }
  }
  const names = [...changed.keys()].map((id) => tracks.find((x) => x.id === id)!.name);
  buddySay(`Making practice from your new notes in ${names.join(", ")}… this takes a minute or two.`, "think", 9000);
  return `Working on ${names.length} Track${names.length > 1 ? "s" : ""}: ${names.join(", ")}. Bit will tell you when it's ready.`;
}
