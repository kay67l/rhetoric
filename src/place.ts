/** Remembers where you were: in every file (kept between sessions) and in every
 *  section of the app (until it closes), so that coming back never means
 *  finding your page again. */
export interface Place {
  page?: number; // PDF page, from 1
  y?: number; // how far into that page, 0 to 1; or pixels in a section of the app
  x?: number; // sideways, 0 to 1 of the page's width
  line?: number; // note: source line at the top of the screen, from 0
  cursor?: number; // note: where the cursor was
  part?: number; // other documents: share of the whole, 0 to 1
  time?: number; // audio and video: seconds
}

const LIMIT = 500;
let store = "";
let files = new Map<string, Place>();
const sections = new Map<string, Place>();
let timer: number | undefined;

function save() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!store) return;
  try {
    localStorage.setItem(store, JSON.stringify([...files].slice(-LIMIT)));
  } catch {
    /* storage full or blocked: places last until the app closes */
  }
}
window.addEventListener("pagehide", save);

/** Call when a vault opens: each vault has its own places. */
export function openPlaces(vaultPath: string) {
  if (timer !== undefined) save();
  sections.clear();
  store = `rhetoric.places:${vaultPath}`;
  try {
    files = new Map(JSON.parse(localStorage.getItem(store) ?? "[]") as [string, Place][]);
  } catch {
    files = new Map();
  }
}

export const placeIn = (rel: string): Place | undefined => files.get(rel);

export function keepPlace(rel: string, p: Place) {
  const old = files.get(rel);
  files.delete(rel); // newest last, so that the oldest are dropped first
  files.set(rel, { ...old, ...p });
  if (timer === undefined) timer = window.setTimeout(save, 500);
}

interface Follow {
  /** Where the reader is now. */
  read: () => Place;
  /** Go there. */
  show: (p: Place) => void;
  start?: Place;
  keep: (p: Place) => void;
}

/** Puts a scrolling area back where it was, then follows it.
 *  Contents often arrive in pieces (lists, pictures), so it keeps its aim while
 *  the page is still growing, until the reader scrolls. When the area gets
 *  narrower or wider (the board or the agent opens), the same lines stay put. */
export function followScroll(el: HTMLElement, { read, show, start, keep }: Follow): () => void {
  let place = start;
  let settling = !!start;
  let width = el.clientWidth;
  let frame = 0;
  const settle = () => {
    settling = false;
  };
  const onScroll = () => {
    if (settling || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!el.isConnected || settling || el.clientWidth !== width) return;
      place = read();
      keep(place);
    });
  };
  const ro = new ResizeObserver(() => {
    const changed = el.clientWidth !== width;
    width = el.clientWidth;
    if (place && (settling || changed)) show(place);
  });
  ro.observe(el);
  for (const c of el.children) ro.observe(c);
  if (start) show(start);
  const done = window.setTimeout(settle, 5000);
  const acts = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  acts.forEach((a) => el.addEventListener(a, settle, { passive: true }));
  el.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    window.clearTimeout(done);
    cancelAnimationFrame(frame);
    ro.disconnect();
    acts.forEach((a) => el.removeEventListener(a, settle));
    el.removeEventListener("scroll", onScroll);
  };
}

/** A section of the app (Practice, a Track's Files tab, …). */
export const followSection = (el: HTMLElement, name: string) => {
  const start = sections.get(name);
  if (!start) el.scrollTop = 0;
  return followScroll(el, {
    start,
    read: () => ({ y: el.scrollTop }),
    show: (p) => (el.scrollTop = p.y ?? 0),
    keep: (p) => sections.set(name, p),
  });
};

/** A document without pages (Word, slides as text, code). */
export const followDocument = (el: HTMLElement, rel: string) =>
  followScroll(el, {
    start: placeIn(rel) ?? { part: 0 },
    read: () => ({ part: el.scrollTop / Math.max(1, el.scrollHeight) }),
    show: (p) => (el.scrollTop = (p.part ?? 0) * el.scrollHeight),
    keep: (p) => keepPlace(rel, p),
  });

/** A rendered note. Its blocks carry the source line they came from (data-line),
 *  which stays right when the text is rewrapped, and matches the editor. */
export function followNote(el: HTMLElement, rel: string) {
  const blocks = () => [...el.querySelectorAll<HTMLElement>(".prose > [data-line]")];
  const line = (b: HTMLElement | undefined, or: number) => (b ? Number(b.dataset.line) : or);
  const top = (b: HTMLElement) => b.getBoundingClientRect().top;
  const span = (all: HTMLElement[], i: number) => {
    const next = all[i + 1];
    const from = top(all[i]);
    return { from, height: Math.max(1, (next ? top(next) : all[i].getBoundingClientRect().bottom) - from), first: line(all[i], 0), lines: Math.max(1, line(next, line(all[i], 0) + 1) - line(all[i], 0)) };
  };
  return followScroll(el, {
    start: placeIn(rel),
    keep: (p) => keepPlace(rel, p),
    read: () => {
      if (el.scrollTop < 4) return { line: 0 };
      const all = blocks();
      const edge = top(el);
      let lo = -1;
      for (let hi = all.length; hi - lo > 1; ) {
        const mid = (lo + hi) >> 1;
        if (top(all[mid]) <= edge) lo = mid;
        else hi = mid;
      }
      if (lo < 0) return { line: 0 };
      const s = span(all, lo);
      return { line: s.first + Math.min(0.999, (edge - s.from) / s.height) * s.lines };
    },
    show: (p) => {
      const all = blocks();
      const want = p.line ?? 0;
      let i = all.length - 1;
      while (i >= 0 && line(all[i], 0) > want) i--;
      if (want <= 0 || i < 0) return void (el.scrollTop = 0);
      const s = span(all, i);
      el.scrollTop += s.from + ((want - s.first) / s.lines) * s.height - top(el);
    },
  });
}
