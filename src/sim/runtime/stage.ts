import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import katex from "katex";
import { oneBackslash } from "./strings";

/** The window a simulation plays in: the camera, the clock, labels and colours. */

export type P3 = [number, number, number];
/** A value, or a function that gives it. Functions are asked again for every picture. */
export type Live<T> = T | (() => T);
export type Pt = Live<unknown>;

export interface Look {
  dark: boolean;
  bg: string;
  panel: string;
  ink: string;
  soft: string;
  line: string;
  accent: string;
  onAccent: string;
}

const DARK: Record<string, string> = { blue: "#6ea8fe", yellow: "#ffd24d", green: "#57d38c", red: "#ff6b6b", purple: "#b794f6", orange: "#ff9f5a", teal: "#3fd0c9", cyan: "#3fd0c9", pink: "#f78fb3", grey: "#8b93a5", brown: "#b98a62", gold: "#e8b93c", copper: "#d9895b", silver: "#c3c9d4" };
const LIGHT: Record<string, string> = { blue: "#2563eb", yellow: "#d99a00", green: "#15924f", red: "#d63a3a", purple: "#7c4ddb", orange: "#d9691e", teal: "#0b8f8a", cyan: "#0b8f8a", pink: "#c9447b", grey: "#6b7280", brown: "#8a5a33", gold: "#b8860b", copper: "#b5651d", silver: "#8d95a3" };
export const CYCLE = ["blue", "yellow", "green", "red", "purple", "orange", "teal", "pink"];

export class SimError extends Error {}

export const S = {
  look: {} as Look,
  scene: new THREE.Scene(),
  things: [] as Thing[],
  labels: [] as Label[],
  ticks: [] as ((dt: number) => void)[], // the physics, before every picture
  every: [] as ((t: number, dt: number) => void)[],
  size: 5,
  flat: false,
  box: { x: [-5, 5] as [number, number], y: [-4, 4] as [number, number], equal: true, set: false },
  viewSet: false,
  sizeSet: false,
  axes: true,
  /** The scene said itself whether it wants axes. */
  axesSet: false,
  /** A flat circuit diagram: numbers along the edge would only be in the way. */
  bare: false,
  grid: true,
  names: ["x", "y", "z"],
  target: [0, 0, 0] as P3,
  from: null as P3 | null,
  t: 0,
  slow: 1,
  speed: 1,
  playing: true,
  heldByScript: false, // the script itself stopped the clock
  alive: false, // something changes with time
  dirty: true,
  setup: false, // the script is being read, nothing is drawn yet
  px: [0.01, 0.01] as [number, number], // size of one screen pixel, in units
  see: [-5, 5, -4, 4] as [number, number, number, number], // what the flat view shows: left, right, bottom, top
  colours: 0,
  warnings: new Set<string>(),
};

export const warn = (m: string) => void (S.warnings.size < 12 && S.warnings.add(m));

export const time = () => {
  S.alive = true;
  return S.t;
};

export function colour(c: unknown, fallback = "blue"): string {
  const v = typeof c === "function" ? (c as () => unknown)() : c;
  const s = String(v ?? fallback).trim().toLowerCase().replace(/^(light|dark|deep|pale|bright)[\s_-]*(?=(blue|yellow|green|red|purple|orange|teal|cyan|pink|gr[ae]y|brown)$)/, (_, how: string) => (/light|dark/.test(how) ? how : ""));
  if (s === "white" || s === "black" || s === "ink") return S.look.ink;
  if (s === "gray") return (S.look.dark ? DARK : LIGHT).grey;
  const own = (S.look.dark ? DARK : LIGHT)[s];
  if (own) return own;
  if (/^#[0-9a-f]{3,8}$/.test(s) || /^(rgb|hsl)a?\(/.test(s) || s in THREE.Color.NAMES) return s;
  warn(`"${s}" is not a colour. Use ${Object.keys(DARK).slice(0, 10).join(", ")} or a hex code like "#ff8800".`);
  return (S.look.dark ? DARK : LIGHT).blue;
}
export const nextColour = () => CYCLE[S.colours++ % CYCLE.length];

/** Whatever the script gave, as three numbers. */
export function pt(v: unknown, what = "position"): P3 {
  let a = typeof v === "function" ? (v as () => unknown)() : v;
  if (a instanceof Thing) a = a.value;
  if (a && typeof a === "object" && !Array.isArray(a) && "value" in a && Array.isArray((a as { value: unknown }).value)) a = (a as { value: unknown }).value;
  if (a && typeof a === "object" && !Array.isArray(a) && "x" in a) {
    const o = a as { x: unknown; y: unknown; z?: unknown };
    a = [o.x, o.y, o.z ?? 0];
  }
  if (a && typeof a === "object" && !Array.isArray(a) && ArrayBuffer.isView(a)) a = [...(a as unknown as number[])];
  if (!Array.isArray(a)) throw new SimError(`This ${what} should be a list like [1, 2, 0], but it is ${a === undefined ? "missing" : JSON.stringify(a)}.`);
  if (Array.isArray(a[0])) a = (a as unknown[][]).map((r) => (Array.isArray(r) ? r[0] : r)); // a column written as [[1],[2]]
  const out = [0, 1, 2].map((i) => Number((a as unknown[])[i] ?? 0)) as P3;
  if (out.some((n) => !Number.isFinite(n))) warn(`A ${what} came out as [${out.join(", ")}], which can't be drawn.`);
  return out;
}
export const num = (v: unknown, fallback = 0): number => {
  const a = typeof v === "function" ? (v as () => unknown)() : v;
  if (a === undefined || a === null) return fallback;
  const n = Number(a);
  return Number.isFinite(n) ? n : fallback;
};
export const good = (p: P3) => p.every(Number.isFinite);
export const vec = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);

// ---------- words and maths ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const made = new Map<string, string>();
/** \\color{blue} in a formula means the blue of the drawing, so that a symbol can match its arrow. */
const inked = (tex: string) => tex.replace(/\\(text)?color\s*\{\s*([a-z]+)\s*\}/gi, (all, text, name: string) => ((S.look.dark ? DARK : LIGHT)[name.toLowerCase()] ? `\\${text ?? ""}color{${colour(name)}}` : all));
export const forgetWords = () => made.clear();
/** Maths that came without dollars, or in the other brackets LaTeX has for it. */
const dollars = (s: string) => {
  if (!s.includes("\\")) return s;
  const t = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `$$${m}$$`).replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => `$${m}$`);
  if (t.includes("$") || !/\\[A-Za-z]{2,}/.test(t)) return t;
  // a label that is nothing but a formula
  return /\s[A-Za-z]{3,}\s+[a-z]{2,}/.test(t.replace(/\\[A-Za-z]+(\{[^}]*\})?/g, "")) ? t : `$${t}$`;
};
/** Text with **bold** and $maths$, as HTML. */
export function rich(raw: unknown): string {
  const s = dollars(String(raw ?? ""));
  const old = made.get(s);
  if (old !== undefined) return old;
  // maths is taken out first, so that bold words may hold some
  const maths: string[] = [];
  const html = esc(
    s.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (_, big, small) => {
      maths.push(katex.renderToString(inked(oneBackslash(big ?? small)), { displayMode: big !== undefined, throwOnError: false, output: "html", strict: false }));
      return `\u0001${maths.length - 1}\u0001`;
    }),
  )
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n/g, "<br>")
    .replace(/\u0001(\d+)\u0001/g, (_, i) => maths[Number(i)]);
  if (made.size > 3000) made.clear();
  made.set(s, html);
  return html;
}

/** How far the title reaches from the top left corner, and where words are written on the picture. */
let titleBox = [0, 0];
let written: Rect[] = [];
let looked = 0;
export const remeasure = () => void (looked = 0);
function measureTitle() {
  if (looked++ % 20) return;
  const l = [...document.querySelectorAll<HTMLElement>("#words > :not([hidden])")].filter((e) => e.offsetHeight);
  titleBox = l.length ? [Math.max(...l.map((e) => e.offsetLeft + e.offsetWidth)) + 22, l[l.length - 1].offsetTop + l[l.length - 1].offsetHeight + 14] : [0, 0];
  const o = ui.over.getBoundingClientRect();
  written = [];
  for (const z of ui.over.querySelectorAll<HTMLElement>(".zone")) {
    // what is written at the top goes below the title when it would run into it
    if (z.id.startsWith("at-top")) {
      z.style.marginTop = "";
      const kids = [...z.children].filter((e) => (e as HTMLElement).offsetHeight).map((e) => e.getBoundingClientRect().left - o.left);
      if (kids.length && Math.min(...kids) < titleBox[0]) z.style.marginTop = `${titleBox[1] - 14}px`;
    }
    for (const e of z.children) {
      const r = e.getBoundingClientRect();
      if (r.width) written.push([r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]);
    }
  }
}

type Rect = [number, number, number, number]; // left, top, right, bottom
/** The axes, as lines that words should not stand on. */
let walls: [P3, P3][] = [];
let room = [1, 1];
/** Where a point is on the screen; null behind the camera. */
export function screen(p: THREE.Vector3): [number, number] | null {
  const v = p.clone().project(camera);
  return v.z > 1 || !Number.isFinite(v.x + v.y) ? null : [((v.x + 1) / 2) * room[0], ((1 - v.y) / 2) * room[1]];
}
const both = (a: Rect, b: Rect) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
/** How much of a line runs through a box: 0 when it passes beside it. */
function through(r: Rect, x0: number, y0: number, x1: number, y1: number) {
  let [a, b] = [0, 1];
  for (const [p, q] of [[x0 - x1, x0 - r[0]], [x1 - x0, r[2] - x0], [y0 - y1, y0 - r[1]], [y1 - y0, r[3] - y0]]) {
    if (!p) {
      if (q < 0) return 0;
    } else if (p < 0) a = Math.max(a, q / p);
    else b = Math.min(b, q / p);
  }
  return b > a ? (b - a) * Math.hypot(x1 - x0, y1 - y0) : 0;
}
const bright = (c: string) => {
  const k = new THREE.Color(c);
  return 0.3 * k.r ** 0.45 + 0.59 * k.g ** 0.45 + 0.11 * k.b ** 0.45;
};

export class Label {
  el = document.createElement("div");
  shown = "";
  off = false;
  wide = [0, 0];
  /** Which of the free places beside its point it has taken, and where it is on its way there. */
  way = -1;
  shift: [number, number] | null = null;
  constructor(
    public text: Live<unknown>,
    public at: () => P3 | null,
    public opts: {
      color?: unknown;
      cls?: string;
      dx?: number;
      dy?: number;
      owner?: Thing;
      /** What it points away from: the tail of an arrow, the middle of a circle. */
      from?: () => P3;
      /** It looks for a free place itself: beyond a tip, above a point, or on the middle of something. */
      free?: "tip" | "above" | "middle";
      /** The piece of a line it belongs to. */
      along?: () => [P3, P3] | null;
      /** Half the size of what it belongs to, on the screen. */
      body?: () => [number, number];
      /** The colour it stands on when it is inside. */
      on?: () => string | null;
      /** A number left of the axis, or right of it where there is no room. */
      beside?: boolean;
    } = {},
  ) {
    this.el.className = `lab ${opts.cls ?? ""}`;
    ui.over.append(this.el);
    S.labels.push(this);
  }
  /** Its point on the screen; null when there is nothing to show. */
  look(): [number, number] | null {
    const owner = this.opts.owner;
    const p = this.off || (owner && !owner.seen) ? null : this.at();
    const text = p ? String(typeof this.text === "function" ? (this.text as () => unknown)() : (this.text ?? "")) : "";
    const s = p && text && good(p) ? screen(vec(p)) : null;
    if (!s || s[0] < -0.1 * room[0] || s[1] < -0.1 * room[1] || s[0] > 1.1 * room[0] || s[1] > 1.1 * room[1]) {
      this.el.style.display = "none";
      this.shift = null;
      return null;
    }
    this.el.style.display = "";
    if (text !== this.shown) {
      this.shown = text;
      this.el.innerHTML = rich(text);
      this.wide = [this.el.offsetWidth, this.el.offsetHeight];
    } else if (!this.wide[0]) this.wide = [this.el.offsetWidth, this.el.offsetHeight];
    if (this.opts.color !== undefined) this.el.style.color = colour(this.opts.color);
    if (owner) this.el.style.opacity = owner.grown < 1 ? String(Math.max(0, owner.grown * 1.5 - 0.5)) : "";
    return s;
  }
  /** Put its middle there, and say what it covers. */
  put(x: number, y: number): Rect {
    const [w, h] = [this.wide[0] / 2, this.wide[1] / 2];
    if (this.opts.cls !== "tick") {
      x = Math.min(room[0] - w - 4, Math.max(w + 4, x));
      y = Math.min(room[1] - h - 2, Math.max(h + 2, y));
      // the title comes first
      if (x - w < titleBox[0] && y - h < titleBox[1]) y = titleBox[1] + h + 2;
    }
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    return [x - w, y - h, x + w, y + h];
  }
  /** Where it always stands: axis names, parts of a circuit. */
  fixed(x: number, y: number): Rect {
    x += this.opts.dx ?? 0;
    y += this.opts.dy ?? 0;
    const o = this.opts.from ? screen(vec(this.opts.from())) : null;
    if (o) {
      // beside a part: clear of it, whichever way it sticks out
      const [dx, dy] = [x - o[0], y - o[1]];
      const l = Math.hypot(dx, dy);
      if (l > 1) (x += (dx / l) * (this.wide[0] / 2)), (y += (dy / l) * (this.wide[1] / 2));
    }
    return this.put(x, y);
  }
  /** The places it could take, the best one first. */
  places(x: number, y: number): { d: [number, number]; cost: number; in?: boolean }[] {
    const [w, h] = [this.wide[0] / 2, this.wide[1] / 2];
    const [bx, by] = this.opts.body?.() ?? [0, 0];
    const how = this.opts.free!;
    const gap = how === "tip" ? 5 : by ? 3 : 7;
    /** As near as it gets in this direction without covering its own point. */
    const beside = (a: number): [number, number] => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const t = Math.min(Math.abs(c) > 1e-6 ? (w + bx + gap) / Math.abs(c) : Infinity, Math.abs(s) > 1e-6 ? (h + by + gap) / Math.abs(s) : Infinity);
      return [t * c, t * s];
    };
    const out: { d: [number, number]; cost: number; in?: boolean }[] = [];
    let main = -Math.PI / 2;
    const middle: [number, number] = [this.opts.dx ?? 0, this.opts.dy ?? 0];
    if (how === "middle" && (!by || (w <= bx * 0.95 && h <= by * 0.95))) {
      out.push({ d: middle, cost: 0, in: by > 0 });
      if (by) return out;
      for (const [i, a] of [[0, -1], [0, 1], [1, 0], [-1, 0]].entries()) out.push({ d: [middle[0] + a[0] * (w + 8), middle[1] + a[1] * (h + 8)], cost: 1.2 + 0.1 * i });
      return out;
    }
    if (how === "tip" && this.opts.from) {
      const o = screen(vec(this.opts.from()));
      if (o && Math.hypot(x - o[0], y - o[1]) > 1) main = Math.atan2(y - o[1], x - o[0]);
    }
    const line = this.opts.along?.();
    if (line) {
      const [p, q] = [screen(vec(line[0])), screen(vec(line[1]))];
      if (p && q && Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-6) {
        // off to one side of the line: the upper one, or the right one
        const a = Math.atan2(q[1] - p[1], q[0] - p[0]) + Math.PI / 2;
        main = Math.sin(a) > 0.05 || (Math.abs(Math.sin(a)) <= 0.05 && Math.cos(a) < 0) ? a + Math.PI : a;
        out.push({ d: beside(main), cost: 0 }, { d: beside(main + Math.PI), cost: 0.15 });
      }
    }
    for (const [i, a] of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI].entries()) out.push({ d: beside(main + a), cost: (line ? 0.3 : 0) + 0.14 * i });
    // further off, when everything near is taken
    for (const x of [1, -1]) for (const y of [0, 1]) out.push({ d: [x * (w + bx + 13), y * (h + by + 6)], cost: 1 + 0.1 * y });
    return out;
  }
  remove() {
    this.el.remove();
    S.labels = S.labels.filter((l) => l !== this);
  }
}

/** Every label at a place where it can be read: not on another one, not on an arrow, not on an axis. */
function arrange(w: number, h: number) {
  room = [w, h];
  measureTitle();
  const taken: Rect[] = [...written];
  const ticks: [Label, number, number][] = [];
  const free: [Label, number, number][] = [];
  for (const l of S.labels) {
    const p = l.look();
    if (!p) continue;
    if (l.opts.cls === "tick") ticks.push([l, ...p]);
    else if (l.opts.free) free.push([l, ...p]);
    else {
      const r = l.fixed(...p);
      taken.push(l.opts.cls === "axis" ? [r[0] - 5, r[1], r[2] + 5, r[3]] : r);
    }
  }
  if (free.length) {
    const lines: { of: Thing | null; heavy: number; p: [number, number, number, number][] }[] = [];
    const add = (of: Thing | null, heavy: number, all: number[]) => {
      const p: [number, number, number, number][] = [];
      for (let i = 0; i + 5 < all.length; i += 6) {
        const [a, b] = [screen(new THREE.Vector3(all[i], all[i + 1], all[i + 2])), screen(new THREE.Vector3(all[i + 3], all[i + 4], all[i + 5]))];
        if (a && b) p.push([...a, ...b]);
      }
      if (p.length) lines.push({ of, heavy, p });
    };
    for (const t of S.things) if (t.seen) add(t, t.kind === "arrow" ? 1.6 : 1, (t as Thing & { strokes?: () => number[] }).strokes?.() ?? []);
    // dots and small balls should not be covered either
    const dots = S.things.flatMap((t) => {
      const b = t.seen ? (t as Thing & { reach?: () => [number, number] }).reach?.() : undefined;
      const p = b && b[0] > 2 && b[0] < 40 ? screen(vec(t.seenAt(t.value))) : null;
      return b && p ? [{ t, r: [p[0] - b[0], p[1] - b[1], p[0] + b[0], p[1] + b[1]] as Rect }] : [];
    });
    if (S.axes) for (const [a, b] of walls) add(null, 0.6, [...a, ...b]);
    for (const [l, x, y] of free) {
      const [hw, hh] = [l.wide[0] / 2, l.wide[1] / 2];
      const all = l.places(x, y);
      let best = 0;
      let least = Infinity;
      all.forEach((c, i) => {
        const [px, py] = [x + c.d[0], y + c.d[1]];
        const r: Rect = [px - hw + 1, py - hh + 3, px + hw - 1, py + hh - 3];
        let cost = c.cost - (i === l.way ? 0.35 : 0);
        const size = Math.max(1, (r[2] - r[0]) * (r[3] - r[1]));
        for (const t of taken) {
          const k = both(r, t);
          if (k > 0) cost += 2 + (4 * k) / size;
        }
        for (const d of dots) if (d.t !== l.opts.owner && both(r, d.r) > 4) cost += 1.3;
        const out = Math.max(0, 2 - r[0]) + Math.max(0, r[2] - w + 2) + Math.max(0, 1 - r[1]) + Math.max(0, r[3] - h + 1);
        if (out > 0) cost += 1.5 + out / 12;
        if (r[0] < titleBox[0] && r[1] < titleBox[1]) cost += 4;
        if (l.opts.free !== "middle") for (const s of lines) {
          const long = s.p.reduce((k, q) => k + through(r, ...q), 0);
          if (long > 2) cost += s.heavy * (0.5 + Math.min(1, long / (2 * hh)) * 0.5);
        }
        if (cost < least) [best, least] = [i, cost];
      });
      const go = all[best];
      const near = l.shift && l.way >= 0;
      l.way = best;
      // it slides over to its new place
      l.shift = near ? [l.shift![0] + (go.d[0] - l.shift![0]) * 0.22, l.shift![1] + (go.d[1] - l.shift![1]) * 0.22] : go.d;
      if (Math.hypot(go.d[0] - l.shift[0], go.d[1] - l.shift[1]) < 0.4) l.shift = go.d;
      else S.dirty = true;
      const on = go.in ? l.opts.on?.() : null;
      l.el.classList.toggle("in", !!on);
      if (on) l.el.style.color = bright(on) > 0.62 ? "#10131a" : "#ffffff";
      taken.push(l.put(x + l.shift[0], y + l.shift[1]));
    }
  }
  if (ticks.length && S.flat) for (const t of S.things) {
    // numbers under a ball would shine through it
    const b = t.seen ? (t as Thing & { reach?: () => [number, number] }).reach?.() : undefined;
    const p = b && b[0] > 5 ? screen(vec(t.seenAt(t.value))) : null;
    if (b && p) taken.push([p[0] - b[0], p[1] - b[1], p[0] + b[0], p[1] + b[1]]);
  }
  if (!S.flat) {
    // in space, what stands behind a solid thing is not seen through it
    const eye = persp.position;
    const solid = S.things.flatMap((t) => {
      const b = t.seen && num((t as Thing & { o?: { opacity?: Live<number> } }).o?.opacity, 1) > 0.6 ? (t as Thing & { reach?: () => [number, number] }).reach?.() : undefined;
      const p = b && b[0] > 9 ? screen(vec(t.seenAt(t.value))) : null;
      return b && p ? [{ far: eye.distanceTo(vec(t.seenAt(t.value))), r: [p[0] - b[0], p[1] - b[1], p[0] + b[0], p[1] + b[1]] as Rect }] : [];
    });
    // surfaces: is there a point of one before it?
    const m = new THREE.Matrix4().multiplyMatrices(persp.projectionMatrix, persp.matrixWorldInverse).elements;
    const sheets = S.things.flatMap((t) => {
      const s = t as Thing & { now?: P3[]; o?: { opacity?: Live<number> } };
      return t.seen && t.kind === "sheet" && s.now && s.now.length > 100 && num(s.o?.opacity, 1) > 0.5 ? [s.now] : [];
    });
    const hidden = (q: P3, p: [number, number]) => {
      const depth = m[3] * q[0] + m[7] * q[1] + m[11] * q[2] + m[15] - 0.06 * S.size;
      return sheets.some((l) => l.some((a) => {
        const k = m[3] * a[0] + m[7] * a[1] + m[11] * a[2] + m[15];
        return k > 0 && k < depth && Math.abs((((m[0] * a[0] + m[4] * a[1] + m[8] * a[2] + m[12]) / k + 1) / 2) * w - p[0]) < 9 && Math.abs(((1 - (m[1] * a[0] + m[5] * a[1] + m[9] * a[2] + m[13]) / k) / 2) * h - p[1]) < 9;
      }));
    };
    if (solid.length || sheets.length) for (const l of frameLabels) {
      if (l.el.style.display === "none") continue;
      const [q, p] = [l.at()!, screen(vec(l.at()!))!];
      if (solid.some((s) => s.far < eye.distanceTo(vec(q)) && p[0] > s.r[0] && p[0] < s.r[2] && p[1] > s.r[1] && p[1] < s.r[3]) || hidden(q, p)) l.el.style.display = "none";
    }
  }
  for (const [l, x, y] of ticks) {
    if (l.el.style.display === "none") continue;
    let px = x + (l.opts.dx ?? 0);
    const py = y + (l.opts.dy ?? 0);
    if (l.opts.beside) px = x - l.wide[0] / 2 - 6 < 1 + l.wide[0] / 2 ? x + l.wide[0] / 2 + 6 : x - l.wide[0] / 2 - 6;
    const r: Rect = [px - l.wide[0] / 2, py - l.wide[1] / 2 + 2, px + l.wide[0] / 2, py + l.wide[1] / 2 - 2];
    if (r[0] < -1 || r[2] > w + 1 || r[3] > h || (r[0] < titleBox[0] && r[1] < titleBox[1]) || taken.some((t) => both(r, t) > 0)) l.el.style.display = "none";
    else l.put(px, py);
  }
}

// ---------- things in the scene ----------
/** A matrix that moves space, and what stands in it. */
export interface Carrier {
  at(p: P3): P3;
  /** Where a point that is seen here came from; null when the matrix squashes space flat. */
  back(p: P3): P3 | null;
}

export abstract class Thing {
  root = new THREE.Group();
  kind = ""; // what people call it: arrow, circle, grid …
  carrier: Carrier | null = null;
  off = false;
  waiting = false; // comes in at a later step
  grow = 1; // how much of it has been drawn, while it comes in or goes out
  flash = 0; // from 1 down to 0 while the explanation points at it
  tags: Label[] = [];
  constructor() {
    S.scene.add(this.root);
    S.things.push(this);
    S.dirty = true;
  }
  /** What the thing stands for when it is used as a point or a vector. */
  get value(): P3 {
    return this.root.position.toArray() as P3;
  }
  get pos(): P3 {
    return this.value;
  }
  get visible() {
    return !this.off && !this.waiting;
  }
  /** On the screen, also while it is going out. */
  get seen() {
    return !this.off && (!this.waiting || this.grow > 0);
  }
  get grown() {
    return this.grow >= 1 ? 1 : 1 - (1 - this.grow) ** 3;
  }
  /** For things that are not in the scene itself. */
  away() {}
  /** Where all of it is on the picture now, to find out whether it moves. */
  mark(): number[] {
    return this.value;
  }
  /** What else can change about it: its colour, its words. */
  skin(): string {
    return "";
  }
  /** Where a point of it is seen. */
  seenAt(p: P3): P3 {
    return this.carrier ? this.carrier.at(p) : p;
  }
  abstract draw(): void;
  hide() {
    this.off = true;
    S.dirty = true;
    return this;
  }
  show() {
    this.off = false;
    S.dirty = true;
    return this;
  }
  remove() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
    });
    this.tags.forEach((l) => l.remove());
    S.things = S.things.filter((t) => t !== this);
    S.dirty = true;
  }
}

// ---------- the page ----------
const byId = (id: string) => document.getElementById(id)!;
export const ui = {
  view: null as unknown as HTMLElement,
  over: null as unknown as HTMLElement,
  side: null as unknown as HTMLElement,
};

let renderer: THREE.WebGLRenderer;
let persp: THREE.PerspectiveCamera;
let ortho: THREE.OrthographicCamera;
export let camera: THREE.Camera;
let orbit: OrbitControls;
let sun: THREE.DirectionalLight;
let frameParts: THREE.Object3D[] = [];
let frameLabels: Label[] = [];
export const flatView = { cx: 0, cy: 0, zoom: 1 };

export function install(look: Look) {
  S.look = look;
  ui.view = byId("view");
  ui.over = byId("over");
  ui.side = byId("side");
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  ui.view.prepend(renderer.domElement);
  THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
  persp = new THREE.PerspectiveCamera(38, 1, 0.1, 1000);
  persp.up.set(0, 0, 1);
  ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
  ortho.up.set(0, 1, 0);
  camera = persp;
  orbit = new OrbitControls(persp, renderer.domElement);
  orbit.enableDamping = false;
  orbit.addEventListener("change", () => (S.dirty = true));
  new ResizeObserver(() => resize()).observe(ui.view);
  installPointer();
}

export const canvas = () => renderer.domElement;

const nice = (raw: number) => {
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};
export const niceStep = nice;

function resize() {
  const w = ui.view.clientWidth;
  const h = ui.view.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h);
  S.dirty = true;
  if (S.flat) frame2d();
  else {
    persp.aspect = w / h;
    // a narrow window needs more distance to show the same width
    persp.fov = w < h ? Math.min(75, (2 * Math.atan(Math.tan((38 * Math.PI) / 360) * (h / w)) * 180) / Math.PI) : 38;
    persp.updateProjectionMatrix();
  }
}

const dim = (k: number) => new THREE.Color(S.look.ink).lerp(new THREE.Color(S.look.bg), 1 - k);

function clearFrame() {
  frameParts.forEach((o) => {
    o.removeFromParent();
    o.traverse((x) => {
      const m = x as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose?.();
    });
  });
  frameParts = [];
  frameLabels.forEach((l) => l.remove());
  frameLabels = [];
  walls = [];
}

const segs = (pts: number[], c: THREE.Color, opacity = 1) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
  S.scene.add(o);
  frameParts.push(o);
  return o;
};
const tidy = (n: number) => String(+n.toPrecision(6)).replace("-", "−");

/** Grid and axes for the flat view, drawn again after every zoom. */
function frame2d() {
  clearFrame();
  const w = ui.view.clientWidth || 1;
  const h = ui.view.clientHeight || 1;
  const { x, y, equal } = S.box;
  const plain = S.bare && !S.axesSet;
  // room at the edges, in pixels: the numbers beside an axis at the edge need more
  const small = Math.min(1, w / 520, h / 300);
  const edge = (r: [number, number]) => S.axes && !plain && r[0] > -0.03 * (r[1] - r[0]) && r[0] < 0.03 * (r[1] - r[0]);
  const parts = S.bare && w < 640 ? 34 : 0; // the names beside the parts of a circuit
  const [pl, pr, pb, pt2] = [edge(x) ? 44 : 13 * small + parts, 15 * small + parts, edge(y) ? 27 : 11 * small, 13 * small];
  let ux = (x[1] - x[0]) / Math.max(20, w - pl - pr);
  let uy = (y[1] - y[0]) / Math.max(20, h - pb - pt2);
  if (equal) ux = uy = Math.max(ux, uy);
  ux /= flatView.zoom;
  uy /= flatView.zoom;
  const [hw, hh] = [(ux * w) / 2, (uy * h) / 2];
  const cx = (x[0] + x[1]) / 2 + flatView.cx + ((pr - pl) / 2) * ux;
  const cy = (y[0] + y[1]) / 2 + flatView.cy + ((pt2 - pb) / 2) * uy;
  ortho.left = -hw;
  ortho.right = hw;
  ortho.top = hh;
  ortho.bottom = -hh;
  ortho.position.set(cx, cy, 100);
  ortho.lookAt(cx, cy, 0);
  ortho.updateProjectionMatrix();
  S.px = [ux, uy];
  const sx = nice((2 * hw) / Math.max(4, w / 90));
  const sy = equal ? sx : nice((2 * hh) / Math.max(3, h / 70));
  const [l, r, b, t] = [cx - hw, cx + hw, cy - hh, cy + hh];
  S.see = [l, r, b, t];
  if (S.grid && !plain) {
    const p: number[] = [];
    for (let k = Math.ceil(l / sx); k * sx <= r; k++) p.push(k * sx, b, -50, k * sx, t, -50);
    for (let k = Math.ceil(b / sy); k * sy <= t; k++) p.push(l, k * sy, -50, r, k * sy, -50);
    segs(p, dim(S.look.dark ? 0.04 : 0.13));
  }
  if (S.axes && !plain) {
    segs([l, 0, -40, r, 0, -40, 0, b, -40, 0, t, -40], dim(S.look.dark ? 0.3 : 0.55));
    const ax = Math.min(Math.max(0, b + 14 * S.px[1]), t - 14 * S.px[1]);
    const ay = Math.min(Math.max(0, l + 6 * S.px[0]), r - 6 * S.px[0]);
    walls = [[[l, 0, 0], [r, 0, 0]], [[0, b, 0], [0, t, 0]]];
    for (let k = Math.ceil(l / sx); k * sx <= r; k++) if (k) frameLabels.push(new Label(tidy(k * sx), () => [k * sx, ax, 0], { cls: "tick", dy: ax > 0 && ax > b + 15 * S.px[1] ? -10 : 11 }));
    for (let k = Math.ceil(b / sy); k * sy <= t; k++) if (k) frameLabels.push(new Label(tidy(k * sy), () => [ay, k * sy, 0], { cls: "tick", beside: true }));
    if (S.names[0]) frameLabels.push(new Label(maths(S.names[0]), () => [r, ax, 0], { cls: "axis", dx: -14, dy: -14 }));
    if (S.names[1]) frameLabels.push(new Label(maths(S.names[1]), () => [ay, t, 0], { cls: "axis", dx: 16, dy: 14 }));
  }
}
const maths = (s: string) => (/^[a-z]$/i.test(s) ? `$${s}$` : s);

function frame3d() {
  clearFrame();
  const s = S.size;
  const [ox, oy] = S.target;
  const step = nice(s / 4);
  const n = Math.ceil(s / step);
  const e = n * step;
  const gx = Math.round(ox / step) * step;
  const gy = Math.round(oy / step) * step;
  if (S.grid) {
    const p: number[] = [];
    for (let k = -n; k <= n; k++) p.push(gx + k * step, gy - e, 0, gx + k * step, gy + e, 0, gx - e, gy + k * step, 0, gx + e, gy + k * step, 0);
    segs(p, dim(0.55), 0.3);
  }
  if (S.axes) {
    const c = [colour("red"), colour("green"), colour("blue")];
    const dirs: P3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    dirs.forEach((d, i) => {
      const from = i === 2 ? Math.min(0, S.target[2] - s) * 0 : -e;
      walls.push([[d[0] * from, d[1] * from, d[2] * from], [d[0] * e, d[1] * e, d[2] * e]]);
      const line = segs([d[0] * from, d[1] * from, d[2] * from, d[0] * e, d[1] * e, d[2] * e], new THREE.Color(c[i]).lerp(new THREE.Color(S.look.bg), 0.25));
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.02 * s, 0.07 * s, 14), new THREE.MeshBasicMaterial({ color: (line.material as THREE.LineBasicMaterial).color }));
      head.position.set(d[0] * e, d[1] * e, d[2] * e);
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec(d));
      S.scene.add(head);
      frameParts.push(head);
      if (S.names[i]) frameLabels.push(new Label(maths(S.names[i]), () => [d[0] * e * 1.07, d[1] * e * 1.07, d[2] * e * 1.07], { cls: "axis", color: c[i] }));
      const every = nice(s / 2);
      for (let k = i === 2 ? 1 : -2; k <= 2; k++) if (k && Math.abs(k * every) < e * 0.98) frameLabels.push(new Label(tidy(k * every), () => [d[0] * k * every, d[1] * k * every, d[2] * k * every], { cls: "tick", dy: 9 }));
    });
  }
}

/** Show the scene as the script asked: flat, or in space. */
export function openView(keepCamera: boolean) {
  S.scene.background = new THREE.Color(S.look.bg);
  document.body.classList.toggle("flat", S.flat);
  if (S.flat) {
    camera = ortho;
    orbit.enabled = false;
    if (!keepCamera) Object.assign(flatView, { cx: 0, cy: 0, zoom: 1 });
    S.size = Math.max(S.box.x[1] - S.box.x[0], S.box.y[1] - S.box.y[0]) / 2;
    resize();
    return;
  }
  camera = persp;
  orbit.enabled = true;
  frame3d();
  if (!keepCamera) resetCamera();
  sunlight();
  resize();
}

function sunlight() {
  if (sun) {
    sun.target.removeFromParent();
    sun.removeFromParent();
    sun.dispose();
  }
  S.scene.children.filter((o) => (o as THREE.Light).isLight).forEach((o) => o.removeFromParent());
  S.scene.add(new THREE.HemisphereLight(0xffffff, S.look.dark ? 0x444c5c : 0xb9b4a8, S.look.dark ? 1.7 : 2.1));
  const s = S.size;
  sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(S.target[0] + 1.4 * s, S.target[1] - 1.8 * s, S.target[2] + 3.4 * s);
  sun.target.position.set(...S.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.2 * s, right: 2.2 * s, top: 2.2 * s, bottom: -2.2 * s, near: 0.1 * s, far: 9 * s });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.01 * s;
  S.scene.add(sun, sun.target);
}

const LOOK_FROM: Record<string, P3> = { start: [0.62, -1.0, 0.62], top: [0, -0.0001, 1], front: [0, -1, 0.0001], side: [1, 0, 0.0001] };
/** Looking straight at one side: the picture must not turn away from it. */
let square = false;
/** A camera inside the drawing, or so far off that it is a speck, was meant as a direction. */
const sane = (at: THREE.Vector3) => (at.length() < 1e-9 ? vec(LOOK_FROM.start).normalize().multiplyScalar(3.55 * S.size) : at.setLength(Math.min(5.6 * S.size, Math.max(2.5 * S.size, at.length()))));
export function resetCamera(where = "start") {
  if (S.flat) {
    Object.assign(flatView, { cx: 0, cy: 0, zoom: 1 });
    frame2d();
    S.dirty = true;
    return;
  }
  const s = S.size;
  persp.near = s / 200;
  persp.far = s * 60;
  orbit.target.set(...S.target);
  orbit.minDistance = s * 0.2;
  orbit.maxDistance = s * 20;
  const dir = where === "start" && S.from ? sane(vec(S.from).sub(orbit.target)) : vec(LOOK_FROM[where]).normalize().multiplyScalar(3.55 * s);
  square = where !== "start";
  persp.position.copy(orbit.target).add(dir);
  persp.updateProjectionMatrix();
  orbit.update();
  S.dirty = true;
}

export function draw() {
  if (!S.flat) S.px = [(S.size * 2) / Math.max(1, ui.view.clientHeight), (S.size * 2) / Math.max(1, ui.view.clientHeight)];
  for (const t of [...S.things]) {
    t.root.visible = t.seen;
    if (t.seen) t.draw();
    else t.away();
  }
  camera.updateMatrixWorld();
  renderer.render(S.scene, camera);
  const w = ui.view.clientWidth;
  const h = ui.view.clientHeight;
  arrange(w, h);
}

// ---------- moving the camera ----------
/** Where an explanation wants the camera: only what it names changes. */
export interface Shot {
  camera?: unknown;
  center?: unknown;
  zoom?: unknown;
}
interface Eye {
  at: THREE.Vector3; // from the middle of the picture to the eye; flat: the zoom in x
  to: THREE.Vector3;
}
const eye = (): Eye => (S.flat ? { at: new THREE.Vector3(flatView.zoom, 0, 0), to: new THREE.Vector3(flatView.cx, flatView.cy, 0) } : { at: persp.position.clone().sub(orbit.target), to: orbit.target.clone() });
function look(e: Eye) {
  if (S.flat) {
    Object.assign(flatView, { cx: e.to.x, cy: e.to.y, zoom: e.at.x });
    frame2d();
  } else {
    orbit.target.copy(e.to);
    persp.position.copy(e.to).add(e.at);
    orbit.update();
  }
  S.dirty = true;
}
function eyeFor(shot: Shot): Eye {
  const zoom = Math.max(0.05, num(shot.zoom, 1));
  const c = shot.center === undefined ? null : pt(shot.center, "center");
  if (S.flat) {
    const { x, y } = S.box;
    return { at: new THREE.Vector3(zoom, 0, 0), to: c ? new THREE.Vector3(c[0] - (x[0] + x[1]) / 2, c[1] - (y[0] + y[1]) / 2, 0) : new THREE.Vector3() };
  }
  const to = vec(c ?? S.target);
  const at = Array.isArray(shot.camera) ? sane(vec(pt(shot.camera, "camera")).sub(to)) : S.from ? sane(vec(S.from).sub(vec(S.target))) : vec(LOOK_FROM.start).normalize().multiplyScalar(3.55 * S.size);
  if (typeof shot.camera === "string" && LOOK_FROM[shot.camera]) at.copy(vec(LOOK_FROM[shot.camera]).normalize().multiplyScalar(3.55 * S.size));
  return { at: at.divideScalar(zoom), to };
}
let trip: { from: Eye; to: Eye; p: number; secs: number } | null = null;
/** Go to a place, slowly, or at once when secs is 0. */
export function travel(shot: Shot, secs: number) {
  const to = eyeFor(shot);
  square = typeof shot.camera === "string" && shot.camera !== "start";
  trip = secs > 0 ? { from: eye(), to, p: 0, secs } : null;
  if (!trip) look(to);
}
export const travelling = () => !!trip;
let grabbed = false;
export const stayHere = () => void ((trip = null), (grabbed = true));
/** In space, a film turns very slowly round what it shows: that is how the eye sees the depth. */
export function drift(real: number) {
  if (S.flat || trip || grabbed || square) return;
  const at = persp.position.clone().sub(orbit.target);
  persp.position.copy(orbit.target).add(at.applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.045 * real));
  orbit.update();
  S.dirty = true;
}
export function travelOn(real: number) {
  if (!trip) return;
  trip.p = Math.min(1, trip.p + real / trip.secs);
  const k = trip.p < 0.5 ? 4 * trip.p ** 3 : 1 - (-2 * trip.p + 2) ** 3 / 2;
  const { from, to } = trip;
  const at = from.at.clone().lerp(to.at, k);
  // round the picture, not through it
  if (!S.flat && at.length() > 1e-9) at.setLength(from.at.length() + (to.at.length() - from.at.length()) * k);
  look({ at, to: from.to.clone().lerp(to.to, k) });
  if (trip.p >= 1) trip = null;
}

/** How far the drawing reaches, for a view nobody gave a size. */
export function reach(): number {
  const b = new THREE.Box3();
  for (const t of S.things) if (t.visible) b.expandByObject(t.root);
  if (b.isEmpty()) return 5;
  return Math.max(...b.min.toArray().map(Math.abs), ...b.max.toArray().map(Math.abs));
}

// ---------- dragging ----------
export interface Handle {
  at: () => P3;
  move: (p: P3) => void;
  snap: () => number | [number, number, number];
  thing: Thing;
}
export const handles: Handle[] = [];
let held: { h: Handle; plane: THREE.Plane; off: THREE.Vector3 } | null = null;
let pan: { x: number; y: number } | null = null;

const ray = new THREE.Raycaster();
function aim(e: PointerEvent) {
  const r = canvas().getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  return ray.ray;
}
function near(e: PointerEvent): Handle | null {
  const r = canvas().getBoundingClientRect();
  let best: Handle | null = null;
  let d = 24;
  for (const h of handles) {
    if (!h.thing.visible) continue;
    const v = vec(h.at()).project(camera);
    const k = Math.hypot(((v.x + 1) / 2) * r.width - (e.clientX - r.left), ((1 - v.y) / 2) * r.height - (e.clientY - r.top));
    if (k < d) [best, d] = [h, k];
  }
  return best;
}
function planeFor(p: THREE.Vector3, upright: boolean) {
  if (S.flat) return new THREE.Plane(new THREE.Vector3(0, 0, 1), -p.z);
  const look = persp.getWorldDirection(new THREE.Vector3());
  const n = upright || Math.abs(look.z) < 0.18 ? new THREE.Vector3(look.x, look.y, 0).normalize() : new THREE.Vector3(0, 0, 1);
  return new THREE.Plane().setFromNormalAndCoplanarPoint(n, p);
}
function installPointer() {
  const el = canvas();
  el.addEventListener(
    "pointerdown",
    (e) => {
      stayHere();
      const h = near(e);
      if (h) {
        const p = vec(h.at());
        const plane = planeFor(p, e.shiftKey);
        const hit = aim(e).intersectPlane(plane, new THREE.Vector3());
        held = { h, plane, off: hit ? p.sub(hit) : new THREE.Vector3() };
        orbit.enabled = false;
        el.setPointerCapture(e.pointerId);
        e.stopImmediatePropagation();
      } else if (S.flat) {
        pan = { x: e.clientX, y: e.clientY };
        el.setPointerCapture(e.pointerId);
      }
    },
    { capture: true },
  );
  el.addEventListener("pointermove", (e) => {
    if (held) {
      const hit = aim(e).intersectPlane(held.plane, new THREE.Vector3());
      if (!hit) return;
      const step = e.altKey ? 0 : held.h.snap();
      const grid = (i: number) => (typeof step === "number" ? step : step[i]);
      const p = hit.add(held.off).toArray().map((n, i) => (grid(i) ? Math.round(n / grid(i)) * grid(i) : n)) as P3;
      held.h.move(p.map((n) => +n.toFixed(6)) as P3);
      S.dirty = true;
    } else if (pan) {
      flatView.cx -= (e.clientX - pan.x) * S.px[0];
      flatView.cy += (e.clientY - pan.y) * S.px[1];
      pan = { x: e.clientX, y: e.clientY };
      frame2d();
      S.dirty = true;
    } else el.style.cursor = near(e) ? "grab" : "";
  });
  const drop = () => {
    held = null;
    pan = null;
    orbit.enabled = !S.flat;
  };
  el.addEventListener("pointerup", drop);
  el.addEventListener("pointercancel", drop);
  el.addEventListener(
    "wheel",
    (e) => {
      stayHere();
      if (!S.flat) return;
      e.preventDefault();
      flatView.zoom = Math.min(50, Math.max(0.05, flatView.zoom * Math.exp(-e.deltaY * 0.0012)));
      frame2d();
      S.dirty = true;
    },
    { passive: false },
  );
}

/** Empty the stage before the script runs again. */
export function wipe() {
  [...S.things].forEach((t) => t.remove());
  [...S.labels].forEach((l) => l.remove());
  frameLabels = [];
  clearFrame();
  S.scene.clear();
  handles.length = 0;
  trip = null;
  grabbed = square = false;
  walls = [];
  looked = 0;
  S.ticks = [];
  S.every = [];
  Object.assign(S, { size: 5, flat: false, viewSet: false, sizeSet: false, axes: true, axesSet: false, bare: false, grid: true, names: ["x", "y", "z"], target: [0, 0, 0], from: null, t: 0, slow: 1, alive: false, colours: 0, dirty: true });
  S.box = { x: [-5, 5], y: [-4, 4], equal: true, set: false };
}
