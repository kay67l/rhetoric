import * as THREE from "three";
import { S, SimError, Thing, draw, forgetWords, install, openView, pt, reach, resetCamera, time, ui, warn, wipe, good, niceStep, type Look, type P3 } from "./stage";
import * as D from "./draw";
import * as P from "./physics";
import * as Mx from "./maths";
import { circuit, circuits, noCircuits } from "./circuit";
import * as Panel from "./panel";
import * as Check from "./check";
import { makeLive } from "./live";
import { clean, guard, loop, nearest, startClock, type Bad } from "./guard";

/** Runs one simulation script inside its own sealed page and tells Rhetoric how it went. */

interface Config {
  code: string;
  look: Look;
  /** Inside a tutorial: it plays by itself, and the controls come out at the end. */
  film?: boolean;
  /** Only run to find the mistakes: every step is tried. */
  check?: boolean;
}
const config = JSON.parse(document.getElementById("sim")!.textContent!) as Config;
// Nothing of the app is reachable from here; make sure that a script can't even look for it.
for (const k of ["__TAURI_INTERNALS__", "__TAURI__", "ipc", "webkit", "chrome"]) {
  try {
    Object.defineProperty(window, k, { value: undefined, configurable: false });
  } catch {
    /* it isn't there */
  }
}
const parentPage = window.parent !== window ? window.parent : null;
const tell = (type: string, data: Record<string, unknown> = {}) => parentPage?.postMessage({ rhetoricSim: 1, type, ...data }, "*");

// ---------- the words a script can use ----------
type Any = Record<string, unknown>;
const late = (what: string) => {
  if (S.things.length) warn(`Call ${what} before drawing anything: what was drawn before it may look wrong.`);
};
function view3d(o: Any = {}) {
  late("view3d()");
  S.viewSet = true;
  S.flat = false;
  if (plan.view?.size) (S.size = plan.view.size), (S.sizeSet = true);
  else if ((o.size ?? xs(o)) !== undefined) {
    const r = o.size ?? [xs(o), ys(o), pair(o, "z")].flat().filter((n) => n !== undefined);
    S.size = Math.abs(Number(Array.isArray(r) ? Math.max(...r.map((x) => Math.abs(Number(x)))) : r)) || 5;
    S.sizeSet = true;
  }
  if (o.axes !== undefined) S.axes = !!o.axes;
  if (o.grid !== undefined) S.grid = !!o.grid;
  if (o.axes !== undefined || o.grid !== undefined) S.axesSet = true;
  if (Array.isArray(o.names ?? o.labels)) S.names = ((o.names ?? o.labels) as unknown[]).map(String);
  if (o.center !== undefined || o.target !== undefined) S.target = pt((o.center ?? o.target) as never);
  if (o.camera !== undefined && Array.isArray(o.camera)) S.from = pt(o.camera as never);
}
/** The other ways to say how far a flat view goes. */
const pair = (o: Any, k: string) => o[k] ?? o[`${k}Range`] ?? o[`${k}range`] ?? o[`${k}lim`] ?? o[`${k}Lim`] ?? (o[`${k}Min`] !== undefined && o[`${k}Max`] !== undefined ? [o[`${k}Min`], o[`${k}Max`]] : o[`${k}min`] !== undefined && o[`${k}max`] !== undefined ? [o[`${k}min`], o[`${k}max`]] : undefined);
const xs = (o: Any) => pair(o, "x") ?? o.range;
const ys = (o: Any) => pair(o, "y");
function view2d(o: Any = {}) {
  if (plan.view?.deep) {
    // it says flat, but what it draws has a height
    const l = [xs(o), ys(o), o.size].flat().map((n) => Math.abs(Number(n))).filter(Number.isFinite);
    const names = (o.names ?? o.labels) as unknown[] | undefined;
    return view3d({ size: l.length ? Math.max(...l) : 5, axes: o.axes, grid: o.grid, names: Array.isArray(names) ? [...names, "z"].slice(0, 3) : undefined });
  }
  late("view2d()");
  S.viewSet = true;
  S.flat = true;
  const r = (v: unknown, d: [number, number]): [number, number] => (Array.isArray(v) ? [Number(v[0]), Number(v[1])] : typeof v === "number" ? [-v, v] : d);
  const x = r(xs(o) ?? o.size, [-5, 5]);
  const y = r(ys(o) ?? (xs(o) === undefined ? o.size : undefined), [((x[0] - x[1]) / 2) * 0.7, ((x[1] - x[0]) / 2) * 0.7]);
  if (!(x[1] > x[0]) || !(y[1] > y[0])) throw new SimError("view2d needs ranges from small to big, like view2d({ x: [-5, 5], y: [-3, 3] }).");
  if (plan.view?.box) Object.assign(x, plan.view.box.x), Object.assign(y, plan.view.box.y);
  const equal = o.equal !== false;
  S.box = { x, y, equal, set: true };
  S.size = (equal ? Math.max(x[1] - x[0], y[1] - y[0]) : x[1] - x[0]) / 2;
  S.sizeSet = true;
  if (o.axes !== undefined) S.axes = S.grid = !!o.axes;
  if (o.grid !== undefined) S.grid = !!o.grid;
  if (o.axes !== undefined || o.grid !== undefined) S.axesSet = true;
  S.names = Array.isArray(o.names ?? o.labels) ? ((o.names ?? o.labels) as unknown[]).map(String) : ["x", "y"];
}
const every = (f: (t: number, dt: number) => void) => {
  if (typeof f !== "function") throw new SimError("every() needs a function, like every((t, dt) => { … }).");
  S.alive = true;
  S.every.push(f);
};
/** Show things a hundred times slower than they are: slow(100). */
const slow = (n: number) => (S.slow = Math.max(1e-9, Number(n) || 1));
/** For a script that has shown all there is to see; changing something starts it again. */
const pause = () => {
  S.heldByScript = true;
  setPlaying(false);
};
const play = () => setPlaying(true);

const words: Any = {
  view3d, view2d, every, slow, pause, play, time, restart: () => run(false),
  title: Panel.title, about: Panel.say, say: Panel.say, steps: Panel.steps,
  slider: Panel.slider, toggle: Panel.toggle, checkbox: Panel.toggle, choice: Panel.choice, select: Panel.choice, button: Panel.button, matrix: Panel.matrix,
  readout: Panel.readout, formula: Panel.formula, plot: Panel.plot,
  vector: D.vector, arrow: D.vector, point: D.point, dot3d: D.point, line: D.line, segment: D.line, curve: D.curve, graph: D.graph, surface: D.surface, plane: D.plane, polygon: D.polygon, parallelogram: D.parallelogram, parallelepiped: D.parallelepiped, area: D.area,
  box: D.box, ball: D.ball, sphere: D.ball, cylinder: D.cylinder, cone: D.cone, spring: D.spring, circle: D.circle, angle: D.angle, space: D.space, field: D.field, flow: D.flow, trail: D.trail, ground: D.ground, arc: D.arc, cube: D.box, label: D.label, text: D.label, write: D.write, group: (...l: Thing[]) => D.group(l.flat() as Thing[]), add3d: D.add,
  body: P.body, collide: P.collide, solve: P.solve, forces: P.forces, world: P.world, pendulum: P.pendulum, pulley: P.pulley,
  circuit,
  mul: Mx.mul, add: Mx.add, sub: Mx.sub, scale: Mx.scale, dot: Mx.dot, cross: Mx.cross, len: Mx.len, norm: Mx.len, magnitude: Mx.len, unit: Mx.unit, normalize: Mx.unit, lerp: Mx.lerp, det: Mx.det, inverse: Mx.inverse, transpose: Mx.transpose, identity: Mx.identity, eigen: Mx.eigen, rotation: Mx.rotation,
  deg: Mx.degrees, rad: Mx.radians, clamp: Mx.clamp, fmt: Mx.fmt, tex: Mx.tex,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, log: Math.log, pow: Math.pow, min: Math.min, max: Math.max, floor: Math.floor, round: Math.round, sign: Math.sign, hypot: Math.hypot, PI: Math.PI, pi: Math.PI, TAU: 2 * Math.PI,
  THREE,
};
/** What people call the things a command makes, so that the words of a step can be held against them. */
const KINDS: Record<string, string> = { vector: "arrow", arrow: "arrow", point: "point", dot3d: "point", line: "line", segment: "line", curve: "line", graph: "line", surface: "sheet", plane: "sheet", polygon: "shape", parallelogram: "shape", parallelepiped: "box", area: "area", box: "box", ball: "ball", sphere: "ball", cylinder: "solid", cone: "solid", spring: "spring", circle: "circle", angle: "angle", space: "grid", field: "field", trail: "trail", ground: "ground", label: "writing", text: "writing", arc: "line", cube: "box", forces: "arrow", add3d: "own", pendulum: "ball" };
for (const [name, kind] of Object.entries(KINDS)) {
  const make = words[name] as (...a: unknown[]) => unknown;
  words[name] = (...a: unknown[]) => {
    const n = S.things.length;
    const made = make(...a);
    S.things.slice(n).forEach((t) => (t.kind ||= kind));
    return made;
  };
}
{
  const make = words.body as (o: Any) => unknown;
  words.body = (o: Any) => {
    const n = S.things.length;
    const made = make(o);
    S.things.slice(n).forEach((t, i) => (t.kind ||= i ? "trail" : /box|cube|block/i.test(String(o?.shape ?? "")) ? "box" : "ball"));
    return made;
  };
}
words.sim = words;
const names = Object.keys(words);

// ---------- running it ----------
const status = { ok: true, failed: false, line: 0 };
const Later = Object.getPrototypeOf(async () => undefined).constructor as new (...a: string[]) => (...a: unknown[]) => Promise<unknown>;

/** How many lines the browser puts above a script made from text. */
const above = (() => {
  try {
    (new Function("a", 'throw new Error("x")\n//# sourceURL=rhetoric-probe.js') as () => void)();
  } catch (e) {
    const l = /rhetoric-probe\.js:(\d+)/.exec((e as Error).stack ?? "")?.[1];
    if (l) return Number(l) - 1;
  }
  return 2;
})();
function lineOf(e: unknown): number | undefined {
  const x = e as Error & { line?: number };
  const m = /simulation\.js:(\d+)/.exec(x?.stack ?? "");
  if (m) return Math.max(1, Number(m[1]) - above);
  return typeof x?.line === "number" && x.line < 5000 ? x.line : undefined;
}

function fail(e: unknown) {
  if (status.failed) return;
  status.failed = true;
  const x = e as Error & Bad;
  let message = String(x?.message ?? e);
  const missing = /(?:can't find variable:|^)\s*([\w$]+)(?: is not defined)?$/i.exec(message.replace(/^ReferenceError: /, ""));
  if ((x?.name === "ReferenceError" || /is not defined|can't find variable/i.test(message)) && missing) {
    const near = nearest(missing[1], names);
    message = `"${missing[1]}" isn't something Rhetoric knows.${near ? ` Did you mean "${near}"?` : " HOW-TO.md lists every command."}`;
  }
  if (/maximum call stack/i.test(message)) message = "A function calls itself forever.";
  const line = lineOf(e);
  const box = document.getElementById("wrong")!;
  box.hidden = false;
  box.querySelector("p")!.textContent = `${line ? `Line ${line}: ` : ""}${message}`;
  tell("error", { message, line });
}

let round = 0;
let checked = 0;
/** What Rhetoric changes about the script so that the picture does what the words say. */
let plan = Check.NOTHING;
let left: Check.Problem[] = []; // what it could not put right
let mended: string[] = [];
let tried = false;
/** Read the script and set everything up. False when another run has begun meanwhile. */
async function setUp(mine: number) {
  wipe();
  noCircuits();
  Panel.beginPanel();
  S.warnings.clear();
  S.setup = true;
  startClock();
  if (plan.view?.flat) {
    S.flat = true;
    if (plan.view.box) S.box = { ...plan.view.box, equal: true, set: true };
    S.size = Math.max(S.box.x[1] - S.box.x[0], S.box.y[1] - S.box.y[0]) / 2;
  }
  let code = guard(clean(config.code));
  if (plan.live) code = makeLive(code);
  // its own block, so that a script may use any of the names for something else
  const f = new Later("__loop", ...names, `{ ${code}\n}\n//# sourceURL=simulation.js`);
  const done = f(loop, ...names.map((n) => words[n]));
  // most scripts are done at once; one that waits for something goes on in the background
  let settled = false;
  let bad: unknown = null;
  done.then(() => (settled = true), (e) => ((settled = true), (bad = e), mine === round && !S.setup && fail(e)));
  await Promise.resolve();
  await Promise.resolve();
  if (!settled) await new Promise((r) => setTimeout(r, 0));
  if (mine !== round) return false;
  if (bad) throw bad;
  S.setup = false;
  Check.mend(plan);
  return true;
}
/** Try every step out of sight, and look for a way to put right what is wrong. */
async function rehearse(mine: number) {
  const look = () => {
    openView(false);
    startClock();
    Panel.quietly(true);
    try {
      return Check.measure(tick);
    } finally {
      Panel.quietly(false);
      Panel.forget();
    }
  };
  let best = look();
  const first = best;
  const attempt = async (next: Check.Plan) => {
    const old = plan;
    plan = next;
    try {
      if (!(await setUp(mine))) return false;
      const now = look();
      if (now.length < best.length) return (best = now), true;
    } catch {
      /* worse than before */
    }
    plan = old;
    return false;
  };
  if (best.length) {
    const source = guard(clean(config.code));
    if (makeLive(source) !== source) await attempt({ ...plan, live: true });
    for (let i = 0; i < 3 && best.length; i++) {
      const next = Check.better(best, plan);
      if (!next || !(await attempt(next))) break;
    }
  }
  // everything must be in the picture, also what a matrix has carried off
  const fitted: string[] = [];
  for (let i = 0; i < 3; i++) {
    const f = Check.fit(plan);
    if (!f) break;
    const old = plan;
    plan = f.plan;
    try {
      if (!(await setUp(mine))) return;
      const now = look();
      if (now.length > best.length) throw new Error("worse");
      best = now;
      fitted.push(f.text);
    } catch {
      plan = old;
      break;
    }
  }
  left = best;
  mended = first.filter((p) => !best.some((q) => q.step === p.step && q.kind === p.kind)).map((p) => `Step ${p.step + 1}: ${p.text}`).concat(fitted);
}
async function run(fresh: boolean) {
  const mine = ++round;
  const at = S.flat;
  const size = S.size;
  status.failed = false;
  document.getElementById("wrong")!.hidden = true;
  if (S.heldByScript) (S.playing = true), (S.heldByScript = false);
  try {
    if (!(await setUp(mine))) return;
    if (!tried) {
      tried = true;
      try {
        await rehearse(mine);
      } catch (e) {
        // the agent must hear of it; whoever is watching sees the film up to there
        if (config.check) throw e;
      }
      if (mine !== round || !(await setUp(mine))) return;
    }
    if (!S.things.length && !Panel.hasSteps() && !document.querySelector("#side .ctl")) throw new SimError("The script ran, but it didn't draw anything.");
    circuits.forEach((c) => c.check());
    if (!S.sizeSet && !S.flat) {
      // nobody said how big it is: look at it first
      startClock();
      openView(true);
      tick(0);
      draw();
      const r = reach();
      const step = niceStep(r / 4 || 1);
      S.size = Math.max(1e-6, Math.min(1e6, Math.ceil((r * 1.08) / step) * step || 5));
    }
    openView(!fresh && at === S.flat && (S.flat || size === S.size));
    Panel.endPanel(fresh);
    tick(0);
    draw();
    Panel.refreshPanel();
    S.dirty = true;
    tell("ready", { title: Panel.words.title, about: Panel.words.about, flat: S.flat });
    window.clearTimeout(checked);
    checked = window.setTimeout(report, 2600);
  } catch (e) {
    S.setup = false;
    if (mine === round) fail(e);
  }
  paintBar();
}

function tick(dt: number) {
  S.t += dt;
  for (const f of S.ticks) f(dt);
  for (const f of S.every) f(S.t, dt);
}

/** Tell the agent how it went, with the numbers on screen, so that it can check its own work. */
function report() {
  if (status.failed) return;
  const far: string[] = [];
  if (config.check) {
    if (!Panel.hasSteps()) far.push("There are no steps([...]): the picture has nothing to say. Add four to seven steps.");
    else {
      far.push(...left.map((p) => `Step ${p.step + 1}: ${p.text}`), ...Panel.dull());
      if (Panel.stepCount() < 3) far.push("The explanation has fewer than three steps: show the idea grow, one small change at a time.");
    }
  }
  if (!S.flat) {
    const r = reach();
    if (r > 6 * S.size) far.push(`Something reaches ${Mx.fmt(r)} units out, but the view is only ${Mx.fmt(S.size)} wide: set view3d({ size: … }).`);
  }
  const lost = S.things.filter((t) => t.visible && !good(safe(t))).length;
  if (lost) far.push(`${lost} thing(s) have a position that is not a number.`);
  tell("report", { mended, off: [...new Set(left.filter((p) => p.kind === "still" || p.kind === "grid" || p.kind === "missing" || p.kind === "dead").map((p) => p.step + 1))], warnings: [...S.warnings, ...far], numbers: Object.fromEntries([...Panel.numbers].map(([k, f]) => [k, f()])), t: S.t, things: S.things.length });
}
const safe = (t: Thing): P3 => {
  try {
    return t.value;
  } catch {
    return [NaN, NaN, NaN];
  }
};

let last = 0;
let touched = 0;
/** Left alone this long, it stops by itself: a moving picture keeps the computer busy. */
const LONG = 5 * 60_000;
let rest = false;
let raf = 0;
function frame(now: number) {
  raf = requestAnimationFrame(frame);
  if (rest || status.failed || S.setup) return void (last = now);
  const real = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (S.playing && S.alive && now - touched > LONG) setPlaying(false);
  try {
    startClock();
    const moving = S.playing && S.alive;
    if (moving) tick((real * S.speed) / S.slow);
    if (Panel.stepping()) Panel.stepOn(real);
    if (moving || S.dirty) {
      S.dirty = false;
      draw();
      Panel.refreshPanel();
    }
    if (moving) paintClock();
  } catch (e) {
    fail(e);
  }
}

// ---------- the bar ----------
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
function setPlaying(on: boolean) {
  if (on) S.heldByScript = false;
  touched = performance.now();
  S.playing = on;
  paintBar();
}
function paintBar() {
  $("#bar .play").innerHTML = S.playing ? ICON.pause : ICON.play;
  $("#bar .play").title = S.playing ? "Pause (Space)" : "Play (Space)";
  $("#bar").classList.toggle("still", !S.alive);
  $("#bar .slow").textContent = S.slow > 1 ? `${Mx.fmt(S.slow)}× slower than real` : S.slow < 1 ? `${Mx.fmt(1 / S.slow)}× faster than real` : "";
  document.querySelectorAll<HTMLElement>("#bar .speed button").forEach((b) => b.classList.toggle("on", Number(b.dataset.x) === S.speed));
  $("#bar .views").hidden = S.flat;
  paintClock();
}
function paintClock() {
  $("#bar .clock").textContent = S.slow >= 50 ? `${(S.t * 1000).toFixed(S.slow >= 1000 ? 2 : 1)} ms` : `${S.t.toFixed(1)} s`;
}
const svg = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  play: svg('<path d="M7 4v16l13-8z" fill="currentColor"/>'),
  pause: svg('<path d="M8 5v14M16 5v14" stroke-width="3"/>'),
  again: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  home: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  prev: svg('<path d="m15 18-6-6 6-6"/>'),
  next: svg('<path d="m9 18 6-6-6-6"/>'),
};
function installBar() {
  $("#bar .play").onclick = () => setPlaying(!S.playing);
  $("#bar .again").innerHTML = ICON.again;
  $("#bar .again").onclick = () => {
    setPlaying(true);
    void run(false);
  };
  $("#bar .home").innerHTML = ICON.home;
  $("#bar .home").onclick = () => resetCamera();
  $("#steps .prev").innerHTML = ICON.prev;
  $("#steps .next").innerHTML = ICON.next;
  Object.assign(Panel.icons, { play: ICON.play, pause: ICON.pause });
  document.querySelectorAll<HTMLElement>("#bar .speed button").forEach((b) => (b.onclick = () => ((S.speed = Number(b.dataset.x)), paintBar())));
  document.querySelectorAll<HTMLElement>("#bar .views button").forEach((b) => (b.onclick = () => resetCamera(b.dataset.v)));
  addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).closest("input[type=number], textarea")) return;
    if (e.key === " " && !(e.target as HTMLElement).closest("button, input")) e.preventDefault(), Panel.film.on && Panel.hasSteps() ? ($("#steps.asking .go") ?? $("#steps .auto")).click() : setPlaying(!S.playing);
    else if (e.key === "ArrowRight" && !(e.target as HTMLElement).closest("input") && Panel.hasSteps()) $("#steps .next").click();
    else if (e.key === "ArrowLeft" && !(e.target as HTMLElement).closest("input") && Panel.hasSteps()) $("#steps .prev").click();
  });
}

function paintLook(look: Look) {
  const r = document.documentElement;
  r.dataset.theme = look.dark ? "dark" : "light";
  for (const k of ["bg", "panel", "ink", "soft", "line", "accent"] as const) r.style.setProperty(`--${k}`, look[k]);
  r.style.setProperty("--on-accent", look.onAccent);
  S.look = look;
  forgetWords(); // the colours in formulas are other ones now
}

addEventListener("message", (e) => {
  if (e.source !== window.parent || !e.data || e.data.toSim !== 1) return;
  const d = e.data as { type: string; look?: Look; on?: boolean; i?: number };
  if (d.type === "rest") {
    rest = !!d.on;
    S.dirty = true;
  } else if (d.type === "look" && d.look) {
    paintLook(d.look);
    void run(false);
  } else if (d.type === "voice") Panel.film.voice = !!d.on;
  else if (d.type === "spoken") Panel.spoken(Number(d.i));
  else if (d.type === "stop") Panel.playFilm(false);
  else if (d.type === "picture") {
    draw();
    tell("picture", { url: small(ui.view.querySelector("canvas")!) });
  }
});
for (const e of ["pointerdown", "pointermove", "wheel", "keydown"]) addEventListener(e, () => (touched = performance.now()), { capture: true, passive: true });
/** A little picture for the list of simulations. */
function small(from: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  [c.width, c.height] = [400, 250];
  const k = Math.max(c.width / from.width, c.height / from.height);
  c.getContext("2d")!.drawImage(from, (c.width - from.width * k) / 2, (c.height - from.height * k) / 2, from.width * k, from.height * k);
  return c.toDataURL("image/jpeg", 0.8);
}
addEventListener("unhandledrejection", (e) => fail(e.reason));

try {
  paintLook(config.look);
  install(config.look);
  installBar();
  Panel.installSteps();
  Panel.onRestartNeeded(() => void run(false));
  Panel.film.on = !!config.film;
  Panel.film.heard = (what, d) => tell(what, d);
  document.body.classList.toggle("film", !!config.film);
  void run(true).then(() => {
    last = touched = performance.now();
    raf = requestAnimationFrame(frame);
  });
} catch (e) {
  tell("broken", { message: /webgl/i.test(String(e)) ? "This computer can't show 3D pictures here: WebGL is switched off or missing." : String((e as Error)?.message ?? e) });
}
void raf;
