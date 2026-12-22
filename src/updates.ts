import { useSyncExternalStore } from "react";
import { Channel } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { api } from "./api";
import { loadSettings } from "./settings";
import { whenArrived } from "./splash";

/** New versions: Rhetoric looks when it is online, tells you, and does nothing until you press a button. */
export interface UpdateState {
  stage: "none" | "found" | "downloading" | "ready" | "installing";
  version: string;
  notes: string;
  kind: string;
  /** Share downloaded, 0 to 100. */
  share: number;
  error: string | null;
  /** The card is put away; the status bar still shows the update. */
  away: boolean;
}

const NONE: UpdateState = { stage: "none", version: "", notes: "", kind: "", share: 0, error: null, away: false };
const KEY = "rhetoric.update"; // { skip: version, later: time }
const HOURS = 3600_000;

let now = NONE;
const listeners = new Set<() => void>();
function set(p: Partial<UpdateState>) {
  now = { ...now, ...p };
  listeners.forEach((f) => f());
}
export const useUpdate = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => now,
  );

const memo = (): { skip?: string; later?: number } => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
};
const remember = (m: { skip?: string; later?: number }) => localStorage.setItem(KEY, JSON.stringify({ ...memo(), ...m }));

let last = 0;
/** Look for a new version. `asked` when the user pressed the button: then skipped ones count too. */
export async function lookForUpdate(asked = false): Promise<"found" | "newest" | "offline"> {
  if (now.stage !== "none" && now.stage !== "found") {
    if (asked) set({ away: false });
    return "found";
  }
  last = Date.now();
  let got;
  try {
    got = await api.updateCheck();
  } catch {
    last = 0; // try again when the connection is back
    return "offline";
  }
  if (!got) return "newest";
  if (!asked && (memo().skip === got.version || (memo().later ?? 0) > Date.now())) return "found";
  set({ ...NONE, stage: "found", version: got.version, notes: got.notes, kind: got.kind });
  return "found";
}

export async function download() {
  set({ stage: "downloading", share: 0, error: null });
  const progress = new Channel<number>();
  progress.onmessage = (share) => set({ share });
  try {
    await api.updateDownload(progress);
    set({ stage: "ready", away: false });
  } catch {
    set({ stage: "found", away: false, error: "The download stopped. Check your internet and press Update again." });
  }
}

export async function install() {
  set({ stage: "installing", error: null });
  window.dispatchEvent(new Event("rhetoric-flush")); // save what is being typed
  await new Promise((r) => window.setTimeout(r, 400));
  try {
    await api.updateInstall(); // the app restarts from here
  } catch (e) {
    const said = String((e as Error).message ?? e);
    set({ stage: "ready", away: false, error: said === "cancelled" ? "Nothing was changed, because the password window was closed." : `The update could not be installed.\n${said}` });
  }
}

/** Ask again tomorrow. */
export function notNow() {
  if (now.stage === "found") {
    remember({ later: Date.now() + 20 * HOURS });
    set(NONE);
  } else set({ away: true });
}

export function skipVersion() {
  remember({ skip: now.version });
  set(NONE);
}

export const showUpdate = () => set({ away: false });

/** Look a moment after the start, whenever the internet comes back, and a few times a day. Call once. */
export function watchForUpdates() {
  const look = () => {
    if (loadSettings().updates !== false && navigator.onLine && Date.now() - last > 6 * HOURS) void lookForUpdate();
  };
  let t = 0;
  const off = whenArrived(() => (t = window.setTimeout(look, 6000)));
  const online = () => window.setTimeout(look, 3000);
  window.addEventListener("online", online);
  const id = window.setInterval(look, HOURS / 2);
  return () => {
    off();
    window.clearTimeout(t);
    window.clearInterval(id);
    window.removeEventListener("online", online);
  };
}

export const appVersion = () => getVersion().catch(() => "");
