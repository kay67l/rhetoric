import { useEffect, useSyncExternalStore } from "react";
import { listen } from "@tauri-apps/api/event";
import { api } from "./api";

/** Photos of paper answers. The phone opens a small page from the laptop, takes the photo there
 *  and sends it straight to the question on screen. The photo is kept in `.rhetoric/snaps/` until
 *  the answer is marked, and then thrown away: what was written stays in the file as text. */

/** Which question a photo is for: "quiz|<file>|Q2" or "bank|<file>|Q2". */
export const snapId = (kind: "quiz" | "bank", rel: string, name: string) => `${kind}|${rel}|${name}`;

const KEY = "rhetoric.snaps";
const DAY = 86_400_000;
type Photos = Record<string, { rels: string[]; at: number }>;

let photos: Photos = read();
let phoneAt = 0; // when the phone's camera page was last heard
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

function read(): Photos {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "null") as Photos | null) ?? {};
  } catch {
    return {};
  }
}
function put(next: Photos) {
  photos = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  tell();
}

export const usePhotos = () => useSyncExternalStore(subscribe, () => photos);
export const photosOf = (id: string) => photos[id]?.rels ?? [];
const setPhotos = (id: string, rels: string[]) => {
  const { [id]: _, ...rest } = photos;
  put(rels.length ? { ...rest, [id]: { rels, at: Date.now() } } : rest);
};
export const addPhoto = (id: string, rel: string) => setPhotos(id, [...photosOf(id), rel]);
export function dropPhoto(id: string, rel: string) {
  setPhotos(id, photosOf(id).filter((r) => r !== rel));
  void api.clearSnaps([rel]).catch(() => undefined);
}
/** Throw away every photo of a quiz. */
export function dropPhotos(start: string) {
  const mine = Object.keys(photos).filter((id) => id.startsWith(start));
  if (!mine.length) return;
  const gone = mine.flatMap(photosOf);
  put(Object.fromEntries(Object.entries(photos).filter(([id]) => !mine.includes(id))));
  void api.clearSnaps(gone).catch(() => undefined);
}

/** What is left of an answer that was checked yesterday, or of a quiz that was left a week ago.
 *  A quiz that was left half done can be finished later, so its photos stay that long. */
export function clearOldPhotos(quiz: string | null) {
  put(Object.fromEntries(Object.entries(photos).filter(([id, p]) => (!!quiz && id.startsWith(`quiz|${quiz}|`)) || Date.now() - p.at < (id.startsWith("quiz|") ? 7 * DAY : DAY))));
  void api.clearSnaps(null, Object.values(photos).flatMap((p) => p.rels)).catch(() => undefined);
}

/* ---------- the phone ---------- */

const QUIET = 6000; // the page asks every 1.5 seconds while it is open
let timer = 0;
/** Is the camera page open on the phone right now? */
export const usePhone = () => useSyncExternalStore(subscribe, () => phoneAt > 0);

export function watchPhone() {
  const un = listen<{ type: string; id?: string; rel?: string }>("ink://phone", ({ payload: p }) => {
    if (p.type !== "camera" && p.type !== "photo") return;
    const was = phoneAt;
    phoneAt = Date.now();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => ((phoneAt = 0), tell()), QUIET);
    if (p.type === "photo" && p.id && p.rel) addPhoto(p.id, p.rel);
    else if (!was) tell();
  });
  return () => void un.then((f) => f());
}

/** A question in a few plain words, for the small screen. */
const plain = (md: string) => {
  const s = md.replace(/\$\$?([^$]+)\$\$?/g, (_, m: string) => (m.includes("\\") ? "…" : m)).replace(/!?\[\[?([^\]]*)\]\]?(\([^)]*\))?/g, "$1").replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim();
  return s.length > 150 ? `${s.slice(0, 149).trimEnd()}…` : s;
};

/** While this question is on screen, the phone sends its photos here. */
export function useSnapTarget(id: string | null, label: string, question: string) {
  const n = usePhotos()[id ?? ""]?.rels.length ?? 0;
  useEffect(() => {
    if (id) void api.snapTarget({ id, label, text: plain(question), photos: n }).catch(() => undefined);
  }, [id, label, question, n]);
  useEffect(() => () => void api.snapTarget(null).catch(() => undefined), []);
}

/* ---------- looking at a photo ---------- */

const toUrl = async (rel: string) => URL.createObjectURL(new Blob([await api.readBytes(rel)], { type: "image/jpeg" }));
export { toUrl as photoUrl };

/** Turn a photo a quarter to the right. It gets a new name, so nothing shows the old one. */
export async function turnPhoto(id: string, rel: string) {
  const url = await toUrl(rel);
  try {
    const pic = new Image();
    pic.src = url;
    await pic.decode();
    const c = document.createElement("canvas");
    c.width = pic.naturalHeight;
    c.height = pic.naturalWidth;
    const ctx = c.getContext("2d")!;
    ctx.translate(c.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(pic, 0, 0);
    const next = `.rhetoric/snaps/${Date.now()}.jpg`;
    await api.writeBase64(next, c.toDataURL("image/jpeg", 0.9).split(",")[1]);
    setPhotos(id, photosOf(id).map((r) => (r === rel ? next : r)));
    void api.clearSnaps([rel]).catch(() => undefined);
  } finally {
    URL.revokeObjectURL(url);
  }
}
