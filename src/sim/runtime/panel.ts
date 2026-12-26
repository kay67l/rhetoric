import { S, SimError, Thing, colour, rich, ui, warn, CYCLE, type Live } from "./stage";
import { fmt, matrixOf, type M } from "./maths";

/** The controls, numbers and graphs beside a simulation, and the steps under it.
 *  Restarting runs the script again, so what the user set is kept by name. */

const kept = new Map<string, unknown>();
const parts = new Map<string, HTMLElement>();
let used = new Set<string>();
let order = 0;
let restart: () => void = () => undefined;
export const onRestartNeeded = (f: () => void) => (restart = f);

let refresh: (() => void)[] = [];

const h = (tag: string, cls = "", html = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

/** The box for a control; the one from the run before when there is one, so that a drag isn't interrupted. */
function place(kind: string, name: string, where: string, build: (box: HTMLElement) => void): HTMLElement {
  let key = `${kind}:${name}`;
  for (let i = 2; used.has(key); i++) key = `${kind}:${name}:${i}`;
  used.add(key);
  let box = parts.get(key);
  if (!box) {
    box = h("div", `ctl ${kind}`);
    box.dataset.key = key;
    build(box);
    parts.set(key, box);
  }
  const zone = document.getElementById(where)!;
  if (box.parentElement !== zone) zone.append(box);
  box.style.order = String(order++);
  return box;
}

abstract class Control<T> {
  /** Read while the script was being set up: a change has to run it again. */
  fixed = false;
  heard: ((v: T) => void)[] = [];
  constructor(
    public key: string,
    protected v: T,
  ) {
    if (kept.has(key)) this.v = kept.get(key) as T;
  }
  get value(): T {
    if (S.setup) this.fixed = true;
    return this.v;
  }
  set value(v: T) {
    this.put(v, false);
  }
  protected put(v: T, byHand: boolean) {
    this.v = v;
    kept.set(this.key, v);
    S.dirty = true;
    this.paint();
    this.heard.forEach((f) => f(v));
    if (byHand && this.fixed) restart();
  }
  onChange(f: (v: T) => void) {
    this.heard.push(f);
    return this;
  }
  abstract paint(): void;
}

export class Slider extends Control<number> {
  box: HTMLElement;
  constructor(name: string, public o: { min: number; max: number; step: number; value: number; unit: string }) {
    super(`slider:${name}`, o.value);
    this.v = Math.min(o.max, Math.max(o.min, this.v));
    this.box = place("slider", name, "controls", (b) => {
      b.innerHTML = `<label><span class="name">${rich(name)}</span><output></output></label><input type="range">`;
    });
    const input = this.box.querySelector("input")!;
    Object.assign(input, { min: String(o.min), max: String(o.max), step: String(o.step) });
    input.setAttribute("aria-label", name.replace(/\$/g, ""));
    input.oninput = () => this.put(Number(input.value), true);
    this.paint();
  }
  paint() {
    const input = this.box.querySelector("input")!;
    if (Number(input.value) !== this.v) input.value = String(this.v);
    input.style.setProperty("--at", `${((this.v - this.o.min) / (this.o.max - this.o.min || 1)) * 100}%`);
    this.box.querySelector("output")!.innerHTML = `${fmt(this.v, 4)}${this.o.unit ? `${this.o.unit === "°" || this.o.unit === "%" ? "" : " "}${rich(this.o.unit)}` : ""}`;
  }
  valueOf() {
    return this.value;
  }
  toString() {
    return fmt(this.value, 4);
  }
}
/** slider("Speed", { min, max, value, step, unit }), or slider("Speed", min, max, value). */
export function slider(name: string, a?: unknown, b?: unknown, c?: unknown, d?: unknown): Slider {
  const o = (a && typeof a === "object" ? a : { min: a, max: b, value: c, step: d }) as Record<string, unknown>;
  const min = Number(o.min ?? 0);
  const max = Number(o.max ?? 10);
  if (!(max > min)) throw new SimError(`The slider "${name}" needs a min that is smaller than its max.`);
  const range = max - min;
  const step = Number(o.step ?? 10 ** Math.floor(Math.log10(range / 50)));
  return new Slider(String(name), { min, max, step, value: Number(o.value ?? o.start ?? (min + max) / 2), unit: String(o.unit ?? "") });
}

class Toggle extends Control<boolean> {
  box: HTMLElement;
  constructor(name: string, on: boolean) {
    super(`toggle:${name}`, on);
    this.box = place("toggle", name, "controls", (b) => {
      b.innerHTML = `<label><input type="checkbox"><span class="name">${rich(name)}</span></label>`;
    });
    const input = this.box.querySelector("input")!;
    input.onchange = () => this.put(input.checked, true);
    this.paint();
  }
  paint() {
    this.box.querySelector("input")!.checked = this.v;
  }
  valueOf() {
    return this.value ? 1 : 0;
  }
}
export const toggle = (name: string, on: unknown = false) => new Toggle(String(name), !!(on && typeof on === "object" ? (on as { value?: unknown }).value : on));

class Choice extends Control<string> {
  box: HTMLElement;
  constructor(name: string, public list: string[], first: string) {
    super(`choice:${name}`, first);
    if (!list.includes(this.v)) this.v = first;
    this.box = place("choice", name, "controls", (b) => {
      b.innerHTML = `<label><span class="name">${rich(name)}</span></label><div class="seg"></div>`;
    });
    const seg = this.box.querySelector(".seg")!;
    seg.replaceChildren(
      ...list.map((x) => {
        const e = h("button", "", rich(x)) as HTMLButtonElement;
        e.onclick = () => this.put(x, true);
        return e;
      }),
    );
    this.paint();
  }
  get index() {
    return this.list.indexOf(this.value);
  }
  paint() {
    [...this.box.querySelectorAll(".seg button")].forEach((b, i) => b.classList.toggle("on", this.list[i] === this.v));
  }
  toString() {
    return this.value;
  }
}
export function choice(name: string, list: unknown[], first?: unknown) {
  if (!Array.isArray(list) || !list.length) throw new SimError(`choice("${name}") needs a list, like choice("Shape", ["Cube", "Ball"]).`);
  const l = list.map(String);
  return new Choice(String(name), l, first === undefined ? l[0] : typeof first === "number" ? l[first] : String(first));
}
export function button(name: string, f: () => void) {
  const box = place("button", name, "controls", (b) => (b.innerHTML = `<button class="btn">${rich(name)}</button>`));
  box.querySelector("button")!.onclick = () => {
    f();
    S.dirty = true;
  };
}

class Grid extends Control<M> {
  box: HTMLElement;
  constructor(name: string, m: M) {
    super(`matrix:${name}`, m);
    if (this.v.length !== m.length || this.v[0]?.length !== m[0].length) this.v = m;
    this.box = place("matrix", name, "controls", (b) => {
      b.innerHTML = `<span class="name">${rich(name)} =</span><div class="cells"></div>`;
    });
    const cells = this.box.querySelector<HTMLElement>(".cells")!;
    if (cells.childElementCount !== m.length * m[0].length) {
      cells.style.gridTemplateColumns = `repeat(${m[0].length}, 1fr)`;
      cells.replaceChildren(...m.flatMap((r) => r.map(() => Object.assign(document.createElement("input"), { type: "number", step: "0.5" }))));
    }
    [...cells.querySelectorAll("input")].forEach((e, i) => {
      const [r, c] = [Math.floor(i / m[0].length), i % m[0].length];
      e.setAttribute("aria-label", `row ${r + 1}, column ${c + 1}`);
      e.oninput = () => {
        const n = Number(e.value);
        if (e.value === "" || !Number.isFinite(n)) return;
        this.put(this.v.map((row, i2) => row.map((x, j) => (i2 === r && j === c ? n : x))), true);
      };
    });
    this.paint();
  }
  paint() {
    [...this.box.querySelectorAll("input")].forEach((e, i) => {
      const n = this.v[Math.floor(i / this.v[0].length)][i % this.v[0].length];
      if (document.activeElement !== e || !e.value) e.value = String(+n.toFixed(3));
    });
  }
}
/** A matrix the user can type into. A plain list of numbers makes a column. */
export function matrix(name: string, m: unknown) {
  const rows = Array.isArray(m) && !Array.isArray(m[0]) ? (m as number[]).map((x) => [Number(x)]) : matrixOf(m);
  return new Grid(String(name), rows);
}

/** A number that is always up to date. */
export function readout(name: string, f: Live<unknown>, unit = "") {
  const box = place("readout", name, "numbers", (b) => (b.innerHTML = `<span class="name">${rich(name)}</span><output></output>`));
  const out = box.querySelector("output")!;
  let old = "";
  const go = () => {
    const v = typeof f === "function" ? (f as () => unknown)() : f;
    if (typeof v === "number" && Number.isNaN(v)) warn(`The readout "${name}" is not a number.`);
    const s = `${typeof v === "string" ? v : fmt(v)}${unit ? `${unit === "°" || unit === "%" ? "" : " "}${unit}` : ""}`;
    if (s !== old) out.innerHTML = rich((old = s));
  };
  refresh.push(go);
  numbers.set(name, () => out.textContent ?? "");
}
export const numbers = new Map<string, () => string>();

/** A line of maths that follows what happens. */
export function formula(f: Live<unknown>) {
  const box = place("formula", "", "maths", () => undefined);
  let old = "";
  let last = 0;
  const go = () => {
    const now = performance.now();
    if (now - last < 60 && old) return;
    const s = String(typeof f === "function" ? (f as () => unknown)() : f);
    last = now;
    if (s === old) return;
    old = s;
    box.innerHTML = rich(/\$/.test(s) ? s : `$${s}$`);
  };
  refresh.push(go);
}

interface Lines {
  name: string;
  f: () => number;
  color: string;
  seen: number[];
}
let plots: { reset: () => void }[] = [];
/** A graph that draws itself as time passes. */
export function plot(name: string, o: Record<string, unknown>) {
  S.alive = true;
  const given = (o.lines ?? o.series ?? o) as Record<string, unknown>;
  const lines: Lines[] = Object.entries(given)
    .filter(([, f]) => typeof f === "function")
    .map(([n, f], i) => ({ name: n, f: f as () => number, color: ((o.colors as string[]) ?? [])[i] ?? CYCLE[i % CYCLE.length], seen: [] }));
  if (!lines.length) throw new SimError(`plot("${name}") needs something to draw, like plot("Height", { lines: { h: () => b.pos[2] } }).`);
  const long = Number(o.seconds ?? 6);
  const box = place("plot", name, "graphs", (b) => (b.innerHTML = `<div class="plot-head"><span class="name"></span><span class="keys"></span></div><canvas></canvas>`));
  box.querySelector(".name")!.innerHTML = rich(name);
  box.querySelector(".keys")!.innerHTML = lines.map((l) => `<i style="background:${colour(l.color)}"></i>${rich(l.name)}`).join(" ");
  const cv = box.querySelector("canvas")!;
  let ts: number[] = [];
  let low = o.min === undefined ? 0 : Number(o.min);
  let high = o.max === undefined ? 0 : Number(o.max);
  S.ticks.push(() => {
    ts.push(S.t);
    lines.forEach((l) => l.seen.push(Number(l.f())));
    if (ts.length > 6000) {
      ts = ts.slice(1500);
      lines.forEach((l) => (l.seen = l.seen.slice(1500)));
    }
  });
  const go = () => {
    const w = cv.clientWidth;
    const hgt = cv.clientHeight;
    if (!w || !hgt) return;
    const k = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * k)) (cv.width = Math.round(w * k)), (cv.height = Math.round(hgt * k));
    const c = cv.getContext("2d")!;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, w, hgt);
    const start = Math.max(0, S.t - long);
    let i0 = ts.findIndex((t) => t >= start);
    if (i0 < 0) i0 = 0;
    const seen = lines.flatMap((l) => l.seen.slice(i0)).filter(Number.isFinite);
    const [a, b] = [Math.min(0, ...seen), Math.max(0, ...seen)];
    if (o.min === undefined) low = Math.min(low, a);
    if (o.max === undefined) high = Math.max(high, b);
    const pad = (high - low || 1) * 0.08;
    const x = (t: number) => 34 + ((t - start) / long) * (w - 40);
    const y = (v: number) => hgt - 14 - ((v - low + pad) / (high - low + 2 * pad || 1)) * (hgt - 20);
    c.strokeStyle = S.look.line;
    c.fillStyle = S.look.soft;
    c.lineWidth = 1;
    c.font = "10px Inter, system-ui, sans-serif";
    c.textAlign = "right";
    c.textBaseline = "middle";
    for (const v of new Set([low, 0, high])) {
      c.beginPath();
      c.moveTo(34, Math.round(y(v)) + 0.5);
      c.lineTo(w - 4, Math.round(y(v)) + 0.5);
      c.stroke();
      c.fillText(fmt(v), 30, y(v));
    }
    const when = (t: number) => (S.slow >= 50 ? `${fmt(t * 1000)} ms` : `${fmt(t)} s`);
    c.textAlign = "left";
    c.fillText(when(start), 34, hgt - 5);
    c.textAlign = "right";
    c.fillText(when(start + long), w - 4, hgt - 5);
    for (const l of lines) {
      c.strokeStyle = colour(l.color);
      c.lineWidth = 2;
      c.beginPath();
      const skip = Math.max(1, Math.floor((ts.length - i0) / (w * 2)));
      for (let i = i0; i < ts.length; i += skip) {
        const v = l.seen[i];
        if (!Number.isFinite(v)) continue;
        if (i === i0) c.moveTo(x(ts[i]), y(v));
        else c.lineTo(x(ts[i]), y(v));
      }
      c.stroke();
    }
  };
  refresh.push(go);
  plots.push({ reset: () => ((ts = []), lines.forEach((l) => (l.seen = []))) });
}

// ---------- title and steps ----------
export const words = { title: "", about: "" };
const put = (id: string, html: string) => {
  const e = document.getElementById(id)!;
  if (e.innerHTML !== html) e.innerHTML = html;
  e.hidden = !html;
};
export function title(s: unknown, about?: unknown) {
  words.title = String(s);
  put("title", rich(s));
  if (about !== undefined) say(about);
}
export function say(s: unknown) {
  words.about = String(s);
  put("about", rich(s));
}

interface Step {
  say?: Live<unknown>;
  secs?: number;
  draw?: (p: number) => void;
  start?: () => void;
  show?: unknown;
  hide?: unknown;
}
const flow = { list: [] as Step[], at: 0, p: 1, auto: false, wait: 0 };
const thingsIn = (x: unknown): Thing[] => {
  if (!x) return [];
  if (x instanceof Thing) return [x];
  if (Array.isArray(x)) return x.flatMap(thingsIn);
  if (typeof x === "object" && "list" in x) return thingsIn((x as { list: unknown }).list);
  return [];
};
/** An explanation in steps: each one says something, brings things in, and can move them from p = 0 to 1. */
export function steps(list: Step[]) {
  if (!Array.isArray(list) || !list.length) throw new SimError('steps needs a list, like steps([{ say: "First…", show: [v] }, { say: "Then…", draw: p => … }]).');
  flow.list = list.map((s) => (typeof s === "string" ? { say: s } : s));
}
export const hasSteps = () => flow.list.length > 0;
const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

export function goStep(i: number, played: boolean) {
  const n = flow.list.length;
  if (!n) return;
  flow.at = Math.max(0, Math.min(n - 1, i));
  // everything as it is at this step, whichever way we came
  const later = new Set(flow.list.flatMap((s) => thingsIn(s.show)));
  flow.list.forEach((s, k) => {
    if (k > flow.at) return;
    thingsIn(s.show).forEach((t) => later.delete(t));
    thingsIn(s.hide).forEach((t) => later.add(t));
  });
  S.things.forEach((t) => (t.waiting = later.has(t)));
  flow.list.forEach((s, k) => k !== flow.at && s.draw?.(k < flow.at ? 1 : 0));
  const now = flow.list[flow.at];
  now.start?.();
  flow.p = now.draw && !played ? 0 : 1;
  flow.wait = 0;
  now.draw?.(ease(flow.p));
  S.dirty = true;
  paintSteps();
}
export function stepOn(real: number) {
  const s = flow.list[flow.at];
  if (!s) return;
  if (flow.p < 1) {
    flow.p = Math.min(1, flow.p + real / Math.max(0.05, Number(s.secs ?? 2)));
    s.draw?.(ease(flow.p));
    S.dirty = true;
    if (flow.p === 1) paintSteps();
  } else if (flow.auto) {
    flow.wait += real;
    const text = String(typeof s.say === "function" ? (s.say as () => unknown)() : (s.say ?? ""));
    if (flow.wait > 1.6 + Math.min(7, text.length / 22)) {
      if (flow.at < flow.list.length - 1) goStep(flow.at + 1, false);
      else (flow.auto = false), paintSteps();
    }
  }
}
export const stepping = () => hasSteps() && (flow.p < 1 || flow.auto);
let said = "";
function paintSteps() {
  const box = document.getElementById("steps")!;
  box.hidden = !hasSteps();
  if (box.hidden) return;
  const n = flow.list.length;
  box.querySelector(".count")!.textContent = `${flow.at + 1} / ${n}`;
  (box.querySelector(".prev") as HTMLButtonElement).disabled = flow.at === 0;
  (box.querySelector(".next") as HTMLButtonElement).disabled = flow.at === n - 1;
  box.querySelector(".auto")!.classList.toggle("on", flow.auto);
  box.querySelector(".auto")!.setAttribute("title", flow.auto ? "Stop" : "Play all the steps");
  said = "";
  sayStep();
}
function sayStep() {
  const s = flow.list[flow.at];
  if (!s) return;
  const text = String(typeof s.say === "function" ? (s.say as () => unknown)() : (s.say ?? ""));
  if (text === said) return;
  said = text;
  document.querySelector("#steps .say")!.innerHTML = rich(text);
}
export function installSteps() {
  const box = document.getElementById("steps")!;
  (box.querySelector(".prev") as HTMLElement).onclick = () => ((flow.auto = false), goStep(flow.at - 1, true));
  (box.querySelector(".next") as HTMLElement).onclick = () => goStep(flow.at + 1, false);
  (box.querySelector(".auto") as HTMLElement).onclick = () => {
    flow.auto = !flow.auto;
    if (flow.auto) goStep(flow.at === flow.list.length - 1 ? 0 : flow.at, false);
    paintSteps();
  };
}

// ---------- running ----------
export function beginPanel() {
  used = new Set();
  order = 0;
  refresh = [];
  plots = [];
  numbers.clear();
  flow.list = [];
}
/** After the script has run: drop what it no longer has, and take up the steps where they were. */
export function endPanel(fresh: boolean) {
  for (const [k, e] of parts) if (!used.has(k)) e.remove(), parts.delete(k);
  const at = fresh ? 0 : flow.at;
  if (hasSteps()) goStep(at, !fresh);
  else paintSteps();
  for (const id of ["controls", "numbers", "graphs", "maths"]) document.getElementById(id)!.hidden = !document.getElementById(id)!.childElementCount;
  ui.side.hidden = !ui.side.querySelector(".ctl");
}
export function refreshPanel() {
  refresh.forEach((f) => f());
  if (hasSteps()) sayStep();
}
export const forget = () => kept.clear();
