import { S, SimError, Thing, colour, drift, rich, travel, travelOn, travelling, ui, warn, CYCLE, type Live, type Shot } from "./stage";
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
export function matrix(name: string, m?: unknown) {
  if (Array.isArray(name) && m === undefined) return name; // only the numbers, not something to type in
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
  spoke.push(() => (typeof f === "function" ? (f as () => unknown)() : f));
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
  spoke.push(() => (typeof f === "function" ? (f as () => unknown)() : f));
}

interface Lines {
  name: string;
  f: () => number;
  color: string;
  seen: number[];
}
let plots: { reset: () => void }[] = [];
/** The colours of the lines in graphs beside the picture. */
export const plotted: string[] = [];
/** A graph that draws itself as time passes. */
export function plot(name: string, o: Record<string, unknown>) {
  S.alive = true;
  const given = (o.lines ?? o.series ?? o) as Record<string, unknown>;
  const lines: Lines[] = Object.entries(given)
    .filter(([, f]) => typeof f === "function")
    .map(([n, f], i) => ({ name: n, f: f as () => number, color: ((o.colors as string[]) ?? [])[i] ?? CYCLE[i % CYCLE.length], seen: [] }));
  lines.forEach((l) => plotted.push(colour(l.color)));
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

export interface Step extends Shot {
  say?: Live<unknown>;
  /** A question to think about: the film waits here until the reader goes on. */
  ask?: Live<unknown>;
  secs?: number;
  draw?: (p: number) => void;
  start?: () => void;
  show?: unknown;
  hide?: unknown;
  /** Something to point at: it lights up for a moment. */
  flash?: unknown;
}
/** How a simulation is played inside a tutorial: by itself, like a film. */
export const film = { on: false, voice: false, open: false, heard: (() => undefined) as (what: "step" | "end", d: Record<string, unknown>) => void };
export const flow = { list: [] as Step[], at: 0, p: 1, auto: false, since: 0, asking: false, spoken: false, quiet: false };
export const thingsIn = (x: unknown): Thing[] => {
  if (!x) return [];
  if (x instanceof Thing) return [x];
  if (Array.isArray(x)) return x.flatMap(thingsIn);
  if (typeof x === "object" && "list" in x) return thingsIn((x as { list: unknown }).list);
  return [];
};
const SAME: Record<string, string[]> = { say: ["text", "caption", "narration", "title"], ask: ["question"], secs: ["seconds", "duration"], draw: ["animate", "update", "run", "onDraw"], show: ["add", "reveal"], hide: ["remove"], flash: ["highlight", "point"], center: ["focus", "target"] };
/** An explanation in steps: each one says something, brings things in, and can move them from p = 0 to 1. */
export function steps(list: Step[]) {
  if (!Array.isArray(list) || !list.length) throw new SimError('steps needs a list, like steps([{ say: "First…", show: [v] }, { say: "Then…", draw: p => … }]).');
  flow.list = list.map((s) => {
    if (typeof s === "string") return { say: s };
    // other names for the same things
    const o = { ...s } as unknown as Record<string, unknown>;
    for (const [k, l] of Object.entries(SAME)) for (const n of l) if (o[k] === undefined && o[n] !== undefined) o[k] = o[n];
    if (typeof o.draw !== "function") delete o.draw;
    return o as Step;
  });
}
/** Everything the side panel says now. */
let spoke: (() => unknown)[] = [];
export const now = () => spoke.map((f) => String(f())).join("|");
/** While the steps are tried out, nobody hears of it. */
export const quietly = (on: boolean) => void (flow.quiet = on);
export const hasSteps = () => flow.list.length > 0;
export const stepCount = () => flow.list.length;
export const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const live = (x: Live<unknown> | undefined) => String(typeof x === "function" ? (x as () => unknown)() : (x ?? ""));
export const wordsOf = (s: Step) => [live(s.say), live(s.ask)].filter(Boolean).join(" ");

/** Where the camera has been sent by the steps up to this one. */
export const shotAt = (i: number): Shot => flow.list.slice(0, i + 1).reduce<Shot>((a, s) => ({ camera: s.camera ?? a.camera, center: s.center ?? a.center, zoom: s.zoom ?? a.zoom }), {});
let shot = "{}";

const IN = 0.9; // seconds in which something is drawn
const OUT = 0.3;
let changing: Thing[] = [];
/** What a step brings in is drawn, and what it takes away fades. */
function change(now: Set<Thing>, slowly: boolean) {
  S.things.forEach((t) => {
    const before = !t.waiting;
    t.waiting = now.has(t);
    t.flash = 0;
    if (!slowly) t.grow = t.waiting ? 0 : 1;
    else if (before && t.waiting) t.grow = Math.min(t.grow, 1);
    else if (!before && !t.waiting) t.grow = 0;
  });
  changing = S.things.filter((t) => t.grow !== (t.waiting ? 0 : 1));
}
function growOn(real: number) {
  if (!changing.length) return;
  changing.forEach((t) => (t.grow = t.waiting ? Math.max(0, t.grow - real / OUT) : Math.min(1, t.grow + real / IN)));
  changing = changing.filter((t) => t.grow !== (t.waiting ? 0 : 1));
  S.dirty = true;
}
let flashing: Thing[] = [];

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
  change(later, !played);
  // two steps may move the same thing: the nearest one decides, so the later ones go first, from the last
  for (let k = n - 1; k > flow.at; k--) flow.list[k].draw?.(0);
  for (let k = 0; k < flow.at; k++) flow.list[k].draw?.(1);
  const now = flow.list[flow.at];
  now.start?.();
  flow.p = now.draw && !played ? 0 : 1;
  flow.since = 0;
  flow.asking = false;
  flow.spoken = false;
  now.draw?.(ease(flow.p));
  flashing = played ? [] : thingsIn(now.flash);
  flashing.forEach((t) => (t.flash = 1));
  const to = shotAt(flow.at);
  const key = JSON.stringify(to);
  if (key !== shot) travel(to, played ? 0 : Math.max(1.4, Math.min(4, Number(now.secs ?? 2))));
  shot = key;
  S.dirty = true;
  if (flow.quiet) return;
  const text = wordsOf(now);
  // a step that needs the controls brings them out
  if (film.on && !film.open && /\b(sliders?|drag|the buttons?|type in)\b/i.test(text)) open();
  if (!played || !film.on) film.heard("step", { i: flow.at, n, text });
  paintSteps();
}
/** Long enough to read it, and to look at the picture too. */
const reading = (text: string) => 1.4 + Math.min(14, text.replace(/\$[^$]*\$/g, "xxxxxxxx").length / 15);
export function stepOn(real: number) {
  growOn(real);
  if (flashing.length) {
    flashing.forEach((t) => (t.flash = Math.max(0, t.flash - real / 1.3)));
    if (!flashing[0].flash) flashing = [];
    S.dirty = true;
  }
  travelOn(real);
  const s = flow.list[flow.at];
  if (!s) return;
  flow.since += real;
  if (flow.p < 1) {
    flow.p = Math.min(1, flow.p + real / Math.max(0.05, Number(s.secs ?? 2)));
    s.draw?.(ease(flow.p));
    S.dirty = true;
    if (flow.p === 1) paintSteps();
  } else if (flow.auto && !flow.asking) {
    const need = reading(wordsOf(s));
    if (film.voice ? flow.spoken || flow.since > need * 3 + 8 : flow.since > need) {
      if (flow.at === flow.list.length - 1) finish(); // a film may end on a question: the next page answers it
      else if (s.ask) (flow.asking = true), paintSteps();
      else goStep(flow.at + 1, false);
    }
  }
  if (film.on && flow.auto && !flow.asking) drift(real);
  if (film.on) paintBits();
}
/** The voice in the app has read this step aloud. */
export const spoken = (i: number) => void (i === flow.at && (flow.spoken = true));
function finish() {
  flow.auto = false;
  open();
  film.heard("end", {});
  paintSteps();
}
/** The sliders and the clock come out once the film is over: now it is the reader's. */
function open() {
  film.open = true;
  document.body.classList.add("open");
  hideEmpty();
}
export const playFilm = (on: boolean) => {
  if (!hasSteps() || flow.auto === on) return;
  flow.auto = on;
  if (on && flow.at === flow.list.length - 1 && flow.p === 1) goStep(0, false);
  else if (on) film.heard("step", { i: flow.at, n: flow.list.length, text: wordsOf(flow.list[flow.at]) });
  paintSteps();
};
export const stepping = () => changing.length > 0 || flashing.length > 0 || travelling() || (hasSteps() && (flow.p < 1 || (flow.auto && !flow.asking)));

/** Steps with nothing to look at, or with too many words. */
export function dull(): string[] {
  const n = flow.list.length;
  const quiet = flow.list.flatMap((s, i) => (!s.draw && !s.start && !thingsIn(s.show).length && !thingsIn(s.hide).length && !thingsIn(s.flash).length && !s.camera && !s.center && !s.zoom && !s.ask ? [i + 1] : []));
  const long = flow.list.flatMap((s, i) => (wordsOf(s).replace(/\$[^$]*\$/g, "x").split(/\s+/).length > 45 ? [i + 1] : []));
  const which = (l: number[]) => `Step${l.length > 1 ? "s" : ""} ${l.join(", ")}`;
  const out: string[] = [];
  if (!S.alive && quiet.length > Math.max(1, n / 3)) out.push(`${which(quiet)}: nothing on the screen changes, there are only words. Give each one show, draw, flash, center or zoom, so that the picture moves while the words are read.`);
  if (long.length) out.push(`${which(long)}: too many words. Say it in at most 30, or make two steps of it.`);
  return out;
}

export const icons = { play: "", pause: "" };
let said = "";
function paintSteps() {
  const box = document.getElementById("steps")!;
  box.hidden = !hasSteps();
  if (box.hidden) return;
  const n = flow.list.length;
  box.querySelector(".count")!.textContent = `${flow.at + 1} / ${n}`;
  (box.querySelector(".prev") as HTMLButtonElement).disabled = flow.at === 0;
  (box.querySelector(".next") as HTMLButtonElement).disabled = flow.at === n - 1;
  const auto = box.querySelector<HTMLElement>(".auto")!;
  auto.classList.toggle("on", flow.auto);
  auto.innerHTML = flow.auto ? icons.pause : icons.play;
  auto.setAttribute("title", flow.auto ? "Stop (Space)" : flow.at === n - 1 ? "Play it again (Space)" : "Play (Space)");
  box.classList.toggle("asking", flow.asking);
  const bits = box.querySelector(".bits")!;
  if (bits.childElementCount !== n) {
    bits.replaceChildren(
      ...flow.list.map((_, i) => {
        const b = h("button", "", "<i></i>") as HTMLButtonElement;
        b.title = `Part ${i + 1}`;
        b.onclick = () => goStep(i, false);
        return b;
      }),
    );
  }
  paintBits();
  said = "";
  sayStep();
}
/** The line at the top fills up like the one under a film. */
function paintBits() {
  const s = flow.list[flow.at];
  if (!s) return;
  const part = flow.asking || !flow.auto ? 1 : Math.min(1, flow.since / Math.max(Number(s.draw ? (s.secs ?? 2) : 0), reading(wordsOf(s))));
  [...document.querySelectorAll<HTMLElement>("#steps .bits i")].forEach((e, i) => (e.style.width = `${i < flow.at ? 100 : i > flow.at ? 0 : 100 * part}%`));
}
function sayStep() {
  const s = flow.list[flow.at];
  if (!s) return;
  const text = `${live(s.say)}\u0002${live(s.ask)}`;
  if (text === said) return;
  said = text;
  const [say, ask] = text.split("\u0002");
  document.querySelector("#steps .say")!.innerHTML = `${rich(say)}${ask ? `<span class="ask">${rich(ask)}</span>` : ""}`;
}
export function installSteps() {
  const box = document.getElementById("steps")!;
  (box.querySelector(".prev") as HTMLElement).onclick = () => ((flow.auto = false), goStep(flow.at - 1, true));
  (box.querySelector(".next") as HTMLElement).onclick = () => goStep(flow.at + 1, false);
  (box.querySelector(".go") as HTMLElement).onclick = () => (flow.at < flow.list.length - 1 ? goStep(flow.at + 1, false) : finish());
  (box.querySelector(".auto") as HTMLElement).onclick = () => playFilm(!flow.auto);
}

// ---------- running ----------
export function beginPanel() {
  used = new Set();
  order = 0;
  refresh = [];
  plots = [];
  plotted.length = 0;
  numbers.clear();
  spoke = [];
  flow.list = [];
}
/** After the script has run: drop what it no longer has, and take up the steps where they were. */
export function endPanel(fresh: boolean) {
  for (const [k, e] of parts) if (!used.has(k)) e.remove(), parts.delete(k);
  const at = fresh ? 0 : flow.at;
  shot = "{}";
  if (fresh && film.on) {
    // the first picture is drawn too, instead of standing there
    S.things.forEach((t) => (t.waiting = true));
    flow.auto = hasSteps();
  }
  if (hasSteps()) goStep(at, !fresh);
  else (change(new Set(), fresh), paintSteps());
  hideEmpty();
}
function hideEmpty() {
  for (const id of ["controls", "numbers", "graphs", "maths"]) document.getElementById(id)!.hidden = !document.getElementById(id)!.childElementCount || (id === "controls" && film.on && !film.open && hasSteps());
  ui.side.hidden = !ui.side.querySelector(":scope > :not([hidden]) .ctl");
}
export function refreshPanel() {
  refresh.forEach((f) => f());
  if (hasSteps()) sayStep();
}
export const forget = () => kept.clear();
