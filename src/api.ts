import { invoke, type Channel } from "@tauri-apps/api/core";

export interface Track {
  id: string;
  name: string;
  rel: string;
  colour: string;
  icon: string;
  sources: string | null;
  wiki: string | null;
  notes: string | null;
  practice: string | null;
  schema: string | null;
  index: string | null;
  log: string | null;
  group: string;
}

export interface VaultInfo {
  path: string;
  name: string;
  tracks: Track[];
  custom: boolean;
}

export interface Card {
  id: string;
  rel: string;
  line: number;
  question: string;
  answer: string;
}

export interface Skill {
  rel: string;
  folder: string;
  name: string;
  description: string;
  scope: "vault" | "track";
}

export interface Graph {
  nodes: { rel: string; title: string; mtime: number; kind: "note" | "attachment" | "unresolved" }[];
  edges: [string, string][];
}

/** One page of a topic's tutorial, written by the agent. */
export interface TutorialPage {
  file: string;
  text: string;
  saved: number;
}

export interface Entry {
  name: string;
  rel: string;
  is_dir: boolean;
  children: Entry[];
}

export interface Hit {
  rel: string;
  title: string;
  snippet: string;
}

export interface FileRef {
  rel: string;
  title: string;
  mtime: number;
}

/** A note as it was before a change. */
export interface Version {
  id: number;
  rel: string;
  /** When it was replaced. */
  at: number;
  by: "you" | "other" | "restore" | "deleted";
  title: string;
  words: number;
}

export interface SimFile {
  file: string; // in .rhetoric/sims/
  title: string;
  saved: number;
}

export interface TrackSettings {
  name?: string | null;
  colour?: string | null;
  icon?: string | null;
  sources?: string | null;
  wiki?: string | null;
  notes?: string | null;
  practice?: string | null;
  schema?: string | null;
  index?: string | null;
  log?: string | null;
}

/** Prefix used to filter index queries to one Track ("" = whole vault). */
export const prefixOf = (t: Track) => (t.rel ? `${t.rel}/` : "");

export const api = {
  openVault: (path: string) => invoke<VaultInfo>("open_vault", { path }),
  rescan: () => invoke<VaultInfo>("rescan"),
  createTrack: (name: string, group: string) => invoke<[string, VaultInfo]>("create_track", { name, group }),
  importFiles: (dest: string, paths: string[]) => invoke<string[]>("import_files", { dest, paths }),
  listDirs: () => invoke<string[]>("list_dirs"),
  setTracks: (tracks: string[] | null) => invoke<VaultInfo>("set_tracks", { tracks }),
  cards: (dirs: string[]) => invoke<Card[]>("cards", { dirs }),
  graph: (prefix: string) => invoke<Graph>("graph", { prefix }),
  saveTrackSettings: (id: string, settings: TrackSettings) =>
    invoke<VaultInfo>("save_track_settings", { id, settings }),
  listTree: (rel: string) => invoke<Entry[]>("list_tree", { rel }),
  readText: (rel: string) => invoke<string>("read_text", { rel }),
  writeText: (rel: string, content: string) => invoke<void>("write_text", { rel, content }),
  history: (rel: string) => invoke<Version[]>("history", { rel }),
  historyText: (id: number) => invoke<string>("history_text", { id }),
  historyDeleted: (prefix: string) => invoke<Version[]>("history_deleted", { prefix }),
  historyRestore: (id: number) => invoke<string>("history_restore", { id }),
  createNote: (dir: string, title: string) => invoke<string>("create_note", { dir, title }),
  search: (query: string, prefix?: string) => invoke<Hit[]>("search", { query, prefix }),
  backlinks: (rel: string) => invoke<FileRef[]>("backlinks", { rel }),
  resolveLink: (target: string, from: string) =>
    invoke<string | null>("resolve_link", { target, from }),
  recent: (prefix: string, limit = 8) => invoke<FileRef[]>("recent", { prefix, limit }),
  trackStats: (prefix: string, log: string | null) =>
    invoke<{ pages: number; log: string[] }>("track_stats", { prefix, log }),
  prepareAgent: (trackRel: string, schema: string | null, sources: string | null) =>
    invoke<string[]>("prepare_agent", { trackRel, schema, sources }),
  openExternal: (rel: string) => invoke<void>("open_external", { rel }),
  startupVault: () => invoke<string | null>("startup_vault"),
  absPath: (rel: string) => invoke<string>("abs_path", { rel }),
  readBytes: (rel: string) => invoke<ArrayBuffer>("read_bytes", { rel }),
  convertOffice: (rel: string) => invoke<string>("convert_office", { rel }),
  listSkills: (trackRel: string) => invoke<Skill[]>("list_skills", { trackRel }),
  deleteSkill: (rel: string) => invoke<void>("delete_skill", { rel }),
  openTimerWindow: () => invoke<void>("open_timer_window"),
  openWebWindow: (label: string, url: string, title: string) => invoke<void>("open_web_window", { label, url, title }),
  embedWeb: (label: string, url: string, r: { x: number; y: number; w: number; h: number }) => invoke<void>("embed_web", { label, url, ...r }),
  embedBounds: (label: string, r: { x: number; y: number; w: number; h: number }) => invoke<void>("embed_bounds", { label, ...r }),
  embedHide: () => invoke<void>("embed_hide"),
  embedReload: (label: string, url: string) => invoke<void>("embed_reload", { label, url }),
  embedInsertText: (label: string, text: string) => invoke<boolean>("embed_insert_text", { label, text }),
  /** The major version of an agent's program; null when it is not installed. */
  agentVersion: (command: string) => invoke<number | null>("agent_version", { command }),
  agentHeadless: (cwd: string, prompt: string, tag: string, agent?: string, command?: string) => invoke<void>("agent_headless", { cwd, prompt, tag, agent, command }),
  inkServerStart: () => invoke<string>("ink_server_start"),
  inkServerStop: () => invoke<void>("ink_server_stop"),
  /** The question the phone's camera page takes a photo for; null when none is open. */
  snapTarget: (target: { id: string; label: string; text: string; photos: number } | null) => invoke<void>("snap_target", { target }),
  /** Throw away photos: these ones, or (null) everything older than a day that isn't kept. */
  clearSnaps: (these: string[] | null, keep: string[] = []) => invoke<void>("clear_snaps", { these, keep }),
  writeBase64: (rel: string, data: string) => invoke<void>("write_base64", { rel, data }),
  clearReading: () => invoke<void>("clear_reading"),
  clearDraft: () => invoke<void>("clear_draft"),
  /** Asks where to save; null when the user closed the window. */
  saveShared: (name: string, html: string) => invoke<string | null>("save_shared", { name, html }),
  updateCheck: () => invoke<{ version: string; notes: string; kind: string } | null>("update_check"),
  updateDownload: (progress: Channel<number>) => invoke<void>("update_download", { progress }),
  updateInstall: () => invoke<void>("update_install"),
  readExternal: (path: string) => invoke<string>("read_external", { path }),
  ptySpawn: (id: string, cwd: string, command: string | null, cols: number, rows: number) =>
    invoke<void>("pty_spawn", { id, cwd, command, cols, rows }),
  ptyWrite: (id: string, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: string, cols: number, rows: number) =>
    invoke<void>("pty_resize", { id, cols, rows }),
  ptyKill: (id: string) => invoke<void>("pty_kill", { id }),
  readBoard: () => invoke<string>("read_board"),
  clearBoard: () => invoke<void>("clear_board"),
  /** Simulations the agent wrote, the newest first. */
  listSims: () => invoke<SimFile[]>("list_sims"),
  tutorialPages: (track: string, topic: string) => invoke<TutorialPage[]>("tutorial_pages", { track, topic }),
  listTutorials: (track: string) => invoke<{ id: string; pages: number }[]>("list_tutorials", { track }),
  deleteTutorial: (track: string, topic: string) => invoke<void>("delete_tutorial", { track, topic }),
  deleteSim: (file: string) => invoke<void>("delete_sim", { file }),
  voiceStatus: () => invoke<{ ready: boolean; path: string }>("voice_status"),
  voiceDownload: () => invoke<void>("voice_download"),
  voiceStart: (long = false) => invoke<void>("voice_start", { long }),
  voiceCancel: () => invoke<void>("voice_cancel"),
  voiceStop: () => invoke<void>("voice_stop"),
  voiceSpeak: (text: string) => invoke<void>("voice_speak", { text }),
  voiceQuiet: () => invoke<void>("voice_quiet"),
  voiceSpeaking: () => invoke<boolean>("voice_speaking"),
};

export const isMarkdown = (rel: string) => /\.(md|markdown|txt)$/i.test(rel);
export const extOf = (rel: string) => (/\.([^./]+)$/.exec(rel)?.[1] ?? "").toLowerCase();
export const isPdf = (rel: string) => extOf(rel) === "pdf";
export const isOffice = (rel: string) => ["docx", "doc", "pptx", "ppt", "xlsx", "xls", "odt", "odp", "ods", "rtf"].includes(extOf(rel));
export const isMedia = (rel: string) => ["mp4", "webm", "mov", "mkv", "mp3", "wav", "ogg", "m4a", "flac"].includes(extOf(rel));
export const isCode = (rel: string) =>
  ["py", "js", "ts", "c", "h", "cpp", "java", "m", "json", "yaml", "yml", "toml", "csv", "tsv", "html", "css", "sh", "v", "vhd", "tex", "ino", "rs", "go", "sql", "xml", "log", "base", "canvas"].includes(extOf(rel));
export const isImage = (rel: string) => /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(rel);
export const baseName = (rel: string) => rel.split("/").pop() ?? rel;
export const stem = (rel: string) => baseName(rel).replace(/\.(md|markdown|txt)$/i, "");

/** The Track a vault-relative path belongs to (longest matching folder). */
export function trackOf(tracks: Track[], rel: string): Track | undefined {
  return [...tracks]
    .sort((a, b) => b.rel.length - a.rel.length)
    .find((t) => t.rel === "" || rel === t.rel || rel.startsWith(`${t.rel}/`));
}

/** Read a JSON file in the vault, or `fallback` if it is missing or broken. */
export async function readJson<T>(rel: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await api.readText(rel)) as T;
  } catch {
    return fallback;
  }
}

export const writeJson = (rel: string, value: unknown) => api.writeText(rel, JSON.stringify(value, null, 2));

/** Folders to look for practice cards in: practice, notes and the Track itself. */
export const practiceDirs = (t: Track) => [t.rel];

/** True inside the desktop app (not the browser preview). */
export const inTauri = () => "__TAURI_INTERNALS__" in window && !import.meta.env.VITE_DEMO;
