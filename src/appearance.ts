/** Theme colour and background picture. The picture is kept in IndexedDB (it can be
 *  several MB, too big for localStorage) and shown dimmed behind the whole app. */

export interface Look {
  accent: string | null; // null = the theme's own colour
  bgOn: boolean;
  bgDim: number; // 0.3 (picture shows a lot) .. 0.92 (barely)
  bgBlur: number; // px
}

export const DEFAULT_LOOK: Look = { accent: null, bgOn: false, bgDim: 0.72, bgBlur: 0 };

export const ACCENTS = [
  { name: "Mint", c: "#3ddc97" },
  { name: "Cyan", c: "#4cc9f0" },
  { name: "Blue", c: "#5b8cff" },
  { name: "Violet", c: "#a78bfa" },
  { name: "Pink", c: "#f472b6" },
  { name: "Red", c: "#f87171" },
  { name: "Orange", c: "#fb923c" },
  { name: "Gold", c: "#facc15" },
];

const DB = "rhetoric-look";
function db(): Promise<IDBDatabase> {
  return new Promise((ok, bad) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  });
}

export async function saveBackground(file: Blob | null) {
  const d = await db();
  await new Promise<void>((ok, bad) => {
    const tx = d.transaction("files", "readwrite");
    if (file) tx.objectStore("files").put(file, "bg");
    else tx.objectStore("files").delete("bg");
    tx.oncomplete = () => ok();
    tx.onerror = () => bad(tx.error);
  });
  window.dispatchEvent(new Event("rhetoric-bg"));
}

export async function loadBackground(): Promise<Blob | null> {
  try {
    const d = await db();
    return await new Promise((ok) => {
      const r = d.transaction("files").objectStore("files").get("bg");
      r.onsuccess = () => ok((r.result as Blob) ?? null);
      r.onerror = () => ok(null);
    });
  } catch {
    return null;
  }
}

const SURFACES = ["--bg", "--panel", "--sidebar", "--code-bg"];

/** Apply colour and see-through panels. Call after the theme's data attributes are set. */
export function applyLook(look: Look, hasPicture: boolean) {
  const root = document.documentElement;
  for (const v of [...SURFACES, "--accent", "--hover", "--select", "--good"]) root.style.removeProperty(v);
  if (look.accent) {
    root.style.setProperty("--accent", look.accent);
    root.style.setProperty("--hover", `color-mix(in srgb, ${look.accent} 8%, transparent)`);
    root.style.setProperty("--select", `color-mix(in srgb, ${look.accent} 15%, transparent)`);
    if (root.dataset.look === "dev") root.style.setProperty("--good", look.accent);
  }
  const on = look.bgOn && hasPicture;
  root.dataset.bg = on ? "on" : "off";
  if (on) {
    const cs = getComputedStyle(root);
    const pct = Math.round(look.bgDim * 100);
    for (const v of SURFACES) {
      const solid = cs.getPropertyValue(v).trim();
      if (solid) root.style.setProperty(v, `color-mix(in srgb, ${solid} ${pct}%, transparent)`);
    }
    root.style.setProperty("--bg-solid", cs.getPropertyValue("--bg").trim());
  }
}
