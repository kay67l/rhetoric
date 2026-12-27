import * as THREE from "three";
import { Label, S, SimError, num, pt, vec, warn, type Live, type P3, type Pt, type Thing } from "./stage";
import { Flow } from "./things";
import { ball, cylinder, flow, line, type Common } from "./draw";
import { fmt } from "./maths";

/** Electric circuits. A script says which part goes between which two points; the
 *  currents and voltages are worked out here with Kirchhoff's laws (one equation per
 *  node, one per part), so they are right whatever the script draws. */

type Any = Record<string, unknown>;
type Kind = "wire" | "resistor" | "lamp" | "source" | "current" | "capacitor" | "inductor" | "switch" | "diode" | "ammeter" | "voltmeter";
const WIRE = 1e-6; // ohms, so that wires side by side share the current
const DROP = 0.7; // volts over a diode that conducts

export class Part {
  i = 0; // amps, from a to b through the part
  v = 0; // volts, a minus b
  on = false; // a diode that conducts
  open = false; // a switch
  sum = { i: 0, v: 0, n: 0, since: 0, ri: 0, rv: 0 };
  /** Everything that was drawn for it, so that a step can show, hide and light it up as one. */
  list: Thing[] = [];
  constructor(
    public kind: Kind,
    public path: P3[],
    public a: number,
    public b: number,
    public o: Any,
    public name: string,
  ) {}
  /** The current as people read it: out of the plus end of a battery, forwards through the rest. */
  get amps() {
    return this.kind === "source" ? -this.i : this.i;
  }
  get volts() {
    return this.v;
  }
  /** Power used by the part (a battery gives it out). */
  get watts() {
    return Math.abs(this.v * this.i);
  }
  get rmsAmps() {
    return this.sum.ri;
  }
  get rmsVolts() {
    return this.sum.rv;
  }
  get charge() {
    return num(this.o.farads) * this.v;
  }
  /** Not on the screen (yet): then it isn't in the circuit either, and nothing flows through it. */
  get gone() {
    return this.list.length > 0 && !this.list[0].visible;
  }
  hide() {
    this.list.forEach((t) => t.hide());
    return this;
  }
  show() {
    this.list.forEach((t) => t.show());
    return this;
  }
  toggle() {
    this.open = !this.open;
    S.dirty = true;
  }
}

/** Solve a set of equations, keeping the worked-out part for the next time they are the same. */
class Solver {
  key = "";
  lu: number[][] = [];
  perm: number[] = [];
  solve(a: number[][], b: number[], key: string): number[] {
    const n = b.length;
    if (key !== this.key) {
      this.key = key;
      this.lu = a.map((r) => [...r]);
      this.perm = b.map((_, i) => i);
      for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(this.lu[r][c]) > Math.abs(this.lu[p][c])) p = r;
        if (Math.abs(this.lu[p][c]) < 1e-18) this.lu[p][c] = 1e-18;
        [this.lu[c], this.lu[p]] = [this.lu[p], this.lu[c]];
        [this.perm[c], this.perm[p]] = [this.perm[p], this.perm[c]];
        for (let r = c + 1; r < n; r++) {
          const f = (this.lu[r][c] /= this.lu[c][c]);
          if (f) for (let k = c + 1; k < n; k++) this.lu[r][k] -= f * this.lu[c][k];
        }
      }
    }
    const x = this.perm.map((i) => b[i]);
    for (let r = 0; r < n; r++) for (let k = 0; k < r; k++) x[r] -= this.lu[r][k] * x[k];
    for (let r = n - 1; r >= 0; r--) {
      for (let k = r + 1; k < n; k++) x[r] -= this.lu[r][k] * x[k];
      x[r] /= this.lu[r][r];
    }
    return x;
  }
}

const COPPER = "copper";
export function circuit(o: Any = {}) {
  S.alive = true;
  S.bare = true;
  const parts: Part[] = [];
  const nodes: P3[] = [];
  const levels: number[] = [];
  const counts: Record<string, number> = {};
  const solver = new Solver();
  let hz = 0;
  let most = 0; // the biggest current so far, which sets the speed of the beads
  let whole = 0; // the biggest one when every part is there
  let all = false; // work it out as if every part were there
  let missing = ""; // the parts that are not on the screen now
  let kick = true; // the first moment, or a switch has moved
  const node = (p: P3) => {
    const i = nodes.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6);
    if (i >= 0) return i;
    nodes.push(p);
    levels.push(0);
    return nodes.length - 1;
  };
  const beads = o.charges !== false;

  /** One small step of time. */
  const step = (h: number, t: number, still: boolean) => {
    const live = parts;
    const n = nodes.length;
    const m = live.length;
    if (!m) return;
    const source = live.find((p) => p.kind === "source") ?? live[0];
    const ground = source.b;
    const euler = kick;
    for (let tries = 0; tries < 24; tries++) {
      const a = Array.from({ length: n + m }, () => new Array<number>(n + m).fill(0));
      const b = new Array<number>(n + m).fill(0);
      const key: (string | number)[] = [h, euler ? 1 : 0];
      for (let k = 0; k < n; k++) a[k][k] = 1e-12;
      a[ground].fill(0);
      a[ground][ground] = 1;
      live.forEach((p, j) => {
        const r = n + j;
        if (p.a !== ground) a[p.a][r] += 1;
        if (p.b !== ground) a[p.b][r] -= 1;
        // volts across = k × current + e
        let k = 0;
        let e = 0;
        let blocked = false;
        if (p.kind === "wire" || p.kind === "ammeter") k = WIRE;
        else if (p.kind === "resistor" || p.kind === "lamp") k = Math.max(WIRE, num(p.o.ohms, 10));
        else if (p.kind === "voltmeter") k = 1e9;
        else if (p.kind === "switch") (k = WIRE), (blocked = p.open);
        else if (p.kind === "source") {
          k = Math.max(WIRE, num(p.o.inside));
          e = p.o.wave ? (p.o.wave as (t: number) => number)(t) : num(p.o.volts, 9);
        } else if (p.kind === "diode") (k = 0.01), (e = num(p.o.drop, DROP)), (blocked = !p.on);
        else if (p.kind === "capacitor") {
          const c = Math.max(1e-15, num(p.o.farads, 1e-3));
          if (still) (blocked = false), (k = WIRE), (e = p.v);
          else if (euler) (k = h / c), (e = p.v);
          else (k = h / (2 * c)), (e = p.v + (h / (2 * c)) * p.i);
        } else if (p.kind === "inductor") {
          const l = Math.max(1e-15, num(p.o.henries, 1e-3));
          if (still) (blocked = true), (e = p.i);
          else if (euler) (k = l / h), (e = -(l / h) * p.i);
          else (k = (2 * l) / h), (e = -((2 * l) / h) * p.i - p.v);
        } else if (p.kind === "current") (blocked = true), (e = num(p.o.amps, 1));
        const gone = !all && p.gone;
        if (gone) blocked = true;
        if (blocked) {
          a[r][r] = 1;
          b[r] = !gone && (p.kind === "inductor" || p.kind === "current") ? e : 0;
        } else {
          a[r][p.a] += 1;
          a[r][p.b] -= 1;
          a[r][r] -= k;
          b[r] = e;
        }
        key.push(blocked ? "x" : k);
      });
      const x = solver.solve(a, b, key.join());
      // diodes: open the ones that would run backwards, close the ones that are pushed forwards
      let flip: Part | null = null;
      let worst = 1e-9;
      live.forEach((p, j) => {
        if (p.kind !== "diode" || (!all && p.gone)) return;
        const wrong = p.on ? -x[n + j] : x[p.a] - x[p.b] - num(p.o.drop, DROP);
        if (wrong > worst) (worst = wrong), (flip = p);
      });
      if (flip) {
        (flip as Part).on = !(flip as Part).on;
        continue;
      }
      nodes.forEach((_, k) => (levels[k] = x[k]));
      live.forEach((p, j) => {
        p.i = x[n + j];
        const v = x[p.a] - x[p.b];
        if (!((still || (!all && p.gone)) && p.kind === "capacitor")) p.v = v;
      });
      break;
    }
    kick = false;
  };

  let sizeSeen = 0;
  const settle = () => {
    // the very first moment: capacitors hold their volts, coils hold their current
    const start = () =>
      parts.forEach((p) => {
        if (p.kind === "capacitor") p.v = num(p.o.start);
        if (p.kind === "inductor") p.i = num(p.o.start);
      });
    whole = 0;
    if (parts.some((p) => p.gone)) {
      start();
      all = true;
      step(1e-6, S.t, true);
      all = false;
      whole = Math.max(...parts.map((p) => Math.abs(p.i)));
      kick = true;
    }
    start();
    step(1e-6, S.t, true);
    kick = true;
  };
  const go = (dt: number) => {
    if (sizeSeen !== parts.length) (sizeSeen = parts.length), settle();
    const without = parts.map((p) => (p.gone ? 1 : 0)).join("");
    if (without !== missing) (missing = without), (kick = true);
    if (!(dt > 0)) return;
    if (parts.some((p) => p.kind === "switch" && p.o.closed !== undefined && typeof p.o.closed !== "boolean")) {
      for (const p of parts) if (p.kind === "switch" && typeof p.o.closed !== "boolean" && p.o.closed !== undefined) {
        const c = !!(typeof p.o.closed === "function" ? (p.o.closed as () => unknown)() : Number(p.o.closed));
        if (p.open === c) (p.open = !c), (kick = true);
      }
    }
    const moving = parts.some((p) => p.kind === "capacitor" || p.kind === "inductor" || p.o.wave);
    if (!moving) step(1e-3, S.t, false);
    else {
      const fine = hz ? 1 / (hz * 240) : dt / 20;
      const n = Math.max(8, Math.min(600, Math.ceil(dt / fine)));
      for (let i = 0; i < n; i++) {
        step(dt / n, S.t - dt + ((i + 1) * dt) / n, false);
        if (hz) for (const p of parts) {
          const s = p.sum;
          s.i += p.i * p.i;
          s.v += p.v * p.v;
          s.n++;
          if (S.t - dt + ((i + 1) * dt) / n - s.since >= 1 / hz) {
            s.ri = Math.sqrt(s.i / s.n);
            s.rv = Math.sqrt(s.v / s.n);
            Object.assign(s, { i: 0, v: 0, n: 0, since: S.t - dt + ((i + 1) * dt) / n });
          }
        }
      }
    }
    if (!hz) for (const p of parts) (p.sum.ri = Math.abs(p.i)), (p.sum.rv = Math.abs(p.v));
    const now = Math.max(...parts.map((p) => Math.abs(p.i)));
    most = Math.max(most, now);
    // a part that comes later may let more through: leave room for that, so that the beads here don't slow down then
    if (now > 1e-12 && whole < 50 * now) most = Math.max(most, whole);
  };
  S.ticks.push(go);

  // ---------- drawing ----------
  const u = () => num(o.scale, 1) * (S.flat ? S.size / 6 : S.size / 5); // how thick parts are
  const add = (kind: Kind, a: Pt, b: Pt, opt: Any, letter: string): Part => {
    const path = [pt(a), ...((opt.via as Pt[]) ?? []).map((p) => pt(p)), pt(b)];
    if (path.length === 2 && Math.hypot(path[0][0] - path[1][0], path[0][1] - path[1][1], path[0][2] - path[1][2]) < 1e-9) throw new SimError(`This ${kind} starts and ends at the same point, [${path[0].join(", ")}].`);
    counts[letter] = (counts[letter] ?? 0) + 1;
    const p = new Part(kind, path, node(path[0]), node(path[path.length - 1]), opt, String(opt.name ?? `${letter}${counts[letter]}`));
    if (kind === "switch") p.open = opt.closed === undefined || typeof opt.closed === "boolean" ? !opt.closed : !(typeof opt.closed === "function" ? (opt.closed as () => unknown)() : Number(opt.closed));
    parts.push(p);
    if (beads && kind !== "voltmeter" && kind !== "capacitor") {
      const f = flow(() => path, () => (most > 1e-12 ? (p.i / most) * 0.55 * S.size * num(o.pace, 1) : 0), { gap: 0.11 * S.size, radius: 0.017 * S.size, color: "yellow" }) as Flow;
      f.root.renderOrder = 2;
      if (!S.flat) f.path = () => path.map((q) => [q[0], q[1], q[2] + 0.035 * u() * 5] as P3);
    }
    return p;
  };
  const along = (p: Part, k: number, off = 0): P3 => {
    const [a, b] = [vec(p.path[0]), vec(p.path[p.path.length - 1])];
    const d = b.clone().sub(a);
    const n = new THREE.Vector3(-d.y, d.x, 0).normalize();
    return a.addScaledVector(d, k).addScaledVector(n, off).toArray() as P3;
  };
  const long = (p: Part) => Math.hypot(...[0, 1, 2].map((i) => p.path[p.path.length - 1][i] - p.path[0][i]));
  /** Leads on both sides of a part that is w long. */
  const leads = (p: Part, w: number) => {
    const k = Math.max(0, (1 - w / long(p)) / 2);
    tube([along(p, 0), along(p, k)]);
    tube([along(p, 1 - k), along(p, 1)]);
    return [k, 1 - k];
  };
  const tube = (pts: P3[]) => {
    if (S.flat) return void line(pts as Pt[], { color: "ink", width: 0.8 });
    for (let i = 0; i + 1 < pts.length; i++) if (Math.hypot(...pts[i].map((x, k) => x - pts[i + 1][k])) > 1e-9) {
      cylinder(pts[i], pts[i + 1], 0.028 * u(), { color: COPPER } as Common);
      ball(pts[i + 1], 0.028 * u(), { color: COPPER });
    }
  };
  const tag = (p: Part, text: Live<unknown>, side = 0.3) => {
    if (p.o.label === false) return;
    new Label(p.o.label !== undefined ? (p.o.label as Live<unknown>) : text, () => {
      // away from the middle of the circuit
      const c = nodes.reduce((s, q) => [s[0] + q[0] / nodes.length, s[1] + q[1] / nodes.length], [0, 0]);
      const out = along(p, 0.5, side * u());
      const other = along(p, 0.5, -side * u());
      return Math.hypot(out[0] - c[0], out[1] - c[1]) + (p.o.flip ? -1e3 : 0) >= Math.hypot(other[0] - c[0], other[1] - c[1]) ? out : other;
    }, { cls: "part", from: () => along(p, 0.5) });
  };
  const words = (v: number, unit: string) => {
    const a = Math.abs(v);
    if (!a) return `0 ${unit}`;
    const [k, s] = a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "k"] : a >= 1 ? [1, ""] : a >= 1e-3 ? [1e-3, "m"] : a >= 1e-6 ? [1e-6, "µ"] : a >= 1e-9 ? [1e-9, "n"] : [1e-12, "p"];
    return `${fmt(v / k)} ${s}${unit}`;
  };
  const stroke = (pts: () => P3[], width = 3, c: unknown = "ink") => line(pts as unknown as Pt[], { color: c, width: width / 3 } as Any);

  const zig = (p: Part, k0: number, k1: number, n: number, r: number) => stroke(() => [along(p, k0), ...Array.from({ length: n }, (_, i) => along(p, k0 + ((k1 - k0) * (i + 0.5)) / n, i % 2 ? r : -r)), along(p, k1)]);
  const meter = (p: Part, letter: string, c: string, read: () => string) => {
    leads(p, 0.62 * u());
    const [m, r] = [along(p, 0.5), 0.3 * u()];
    if (S.flat) {
      ball(m, r, { color: S.look.bg });
      stroke(() => Array.from({ length: 49 }, (_, i) => [m[0] + r * Math.cos((i * Math.PI) / 24), m[1] + r * Math.sin((i * Math.PI) / 24), 0.01] as P3), 3, c);
    } else cylinder([m[0], m[1], m[2] - 0.08 * u()], [m[0], m[1], m[2] + 0.12 * u()], r, { color: c } as Common);
    new Label(letter, () => [m[0], m[1], m[2] + 0.14 * u()], { cls: S.flat ? "sign" : "sign on" });
    tag(p, read, 0.55);
    return p;
  };

  const api = {
    /** A battery: a is the plus end. */
    battery(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("source", a, b, opt, "V");
      const [k0, k1] = leads(p, S.flat ? 0.16 * u() : 0.95 * u());
      if (S.flat) {
        stroke(() => [along(p, k0, -0.34 * u()), along(p, k0, 0.34 * u())], 3);
        stroke(() => [along(p, k1, -0.18 * u()), along(p, k1, 0.18 * u())], 6);
      } else {
        const mid = k0 + (k1 - k0) * 0.3;
        cylinder(along(p, k0), along(p, mid), 0.2 * u(), { color: "copper" } as Common);
        cylinder(along(p, mid), along(p, k1), 0.2 * u(), { color: "#3a4150" } as Common);
        cylinder(along(p, k0 - 0.05 / long(p) * u()), along(p, k0), 0.07 * u(), { color: "silver" } as Common);
      }
      new Label("+", () => along(p, k0 - (S.flat ? 0.14 : 0.1) / long(p) * u(), 0.28 * u()), { cls: "pole" });
      new Label("−", () => along(p, k1 + (S.flat ? 0.14 : 0.1) / long(p) * u(), 0.28 * u()), { cls: "pole" });
      tag(p, () => `${p.name} = ${words(num(opt.volts, 9), "V")}`, S.flat ? 0.5 : 0.3);
      return p;
    },
    /** A source that swings: volts is the peak. */
    ac(a: Pt, b: Pt, opt: Any = {}) {
      const f = () => num(opt.hz ?? opt.frequency, 50);
      hz = Math.max(hz, f());
      const phase = () => (num(opt.phase) * Math.PI) / 180;
      const p = add("source", a, b, { ...opt, wave: (t: number) => num(opt.volts, 10) * Math.sin(2 * Math.PI * (hz = f()) * t + phase()) }, "V");
      leads(p, 0.7 * u());
      const [m, r] = [along(p, 0.5), 0.34 * u()];
      if (S.flat) {
        ball(m, r, { color: S.look.bg });
        stroke(() => Array.from({ length: 49 }, (_, i) => [m[0] + r * Math.cos((i * Math.PI) / 24), m[1] + r * Math.sin((i * Math.PI) / 24), 0.01] as P3));
      } else cylinder([m[0], m[1], m[2] - 0.12 * u()], [m[0], m[1], m[2] + 0.12 * u()], r, { color: "#3a4150" } as Common);
      const top = S.flat ? 0.02 : m[2] + 0.13 * u();
      stroke(() => Array.from({ length: 25 }, (_, i) => [m[0] + (i / 12 - 1) * 0.6 * r, m[1] + Math.sin((i / 12) * Math.PI) * 0.35 * r, top] as P3), 3, S.flat ? "ink" : "#ffffff");
      tag(p, () => `${p.name} = ${words(num(opt.volts, 10), "V")} peak, ${fmt(f())} Hz`, 0.42);
      return p;
    },
    resistor(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("resistor", a, b, opt, "R");
      const [k0, k1] = leads(p, 0.95 * u());
      if (S.flat) zig(p, k0, k1, 7, 0.17 * u());
      else {
        cylinder(along(p, k0), along(p, k1), 0.13 * u(), { color: "#d8c19a" } as Common);
        for (const k of [0.04, 0.96]) cylinder(along(p, k0 + (k1 - k0) * Math.max(0, k - 0.09)), along(p, k0 + (k1 - k0) * Math.min(1, k + 0.09)), 0.16 * u(), { color: "#d8c19a" } as Common);
        // the colour code for its size, as printed on real ones
        const code = ["#111111", "#7a4a21", "#d63a3a", "#e8842c", "#f2d13a", "#2e9e50", "#2b62d9", "#8b4fc9", "#8a8f98", "#f5f5f5"];
        const digits = () => {
          const r = Math.max(0.1, num(opt.ohms, 10));
          const e = Math.floor(Math.log10(r)) - 1;
          const d = Math.round(r / 10 ** e);
          return [Math.floor(d / 10) % 10, d % 10, Math.max(0, e)];
        };
        [0.24, 0.4, 0.56].forEach((k, i) => cylinder(along(p, k0 + (k1 - k0) * k), along(p, k0 + (k1 - k0) * (k + 0.07)), 0.137 * u(), { color: () => (i === 2 && num(opt.ohms, 10) < 10 ? "gold" : code[digits()[i]]) } as Common));
        cylinder(along(p, k0 + (k1 - k0) * 0.76), along(p, k0 + (k1 - k0) * 0.83), 0.137 * u(), { color: "gold" } as Common);
      }
      tag(p, () => `${p.name} = ${words(num(opt.ohms, 10), "Ω")}`);
      return p;
    },
    /** A bulb that glows with the power it uses. bright: the watts at which it is fully lit. */
    lamp(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("lamp", a, b, opt, "L");
      let top = 0;
      const lit = () => {
        top = Math.max(top, p.watts);
        const full = num(opt.bright) || Math.max(top, 1e-9);
        return Math.min(1.3, p.watts / full);
      };
      leads(p, 0.6 * u());
      const m = along(p, 0.5);
      const glow = () => `#${new THREE.Color("#6b6f78").lerp(new THREE.Color("#ffd84d"), Math.min(1, lit() * 1.15)).getHexString()}`;
      if (S.flat) {
        const r = 0.3 * u();
        ball(m, r, { color: glow });
        stroke(() => Array.from({ length: 49 }, (_, i) => [m[0] + r * Math.cos((i * Math.PI) / 24), m[1] + r * Math.sin((i * Math.PI) / 24), 0.01] as P3));
        const q = r * 0.707;
        stroke(() => [[m[0] - q, m[1] - q, 0.02], [m[0] + q, m[1] + q, 0.02]]);
        stroke(() => [[m[0] - q, m[1] + q, 0.02], [m[0] + q, m[1] - q, 0.02]]);
      } else {
        cylinder([m[0], m[1], m[2] - 0.05 * u()], [m[0], m[1], m[2] + 0.22 * u()], 0.17 * u(), { color: "silver" } as Common);
        ball([m[0], m[1], m[2] + 0.46 * u()], 0.27 * u(), { color: glow, glow: () => lit() * 1.4, opacity: 0.93 } as Common);
        const light = new THREE.PointLight("#ffd84d", 0, 6 * u(), 1.6);
        light.position.set(m[0], m[1], m[2] + 0.6 * u());
        S.scene.add(light);
        S.every.push(() => void (light.intensity = lit() * 5 * u() * u()));
      }
      tag(p, () => `${p.name} = ${words(num(opt.ohms, 10), "Ω")}`, S.flat ? 0.4 : 0.75);
      return p;
    },
    /** start: the volts it holds at the beginning. */
    capacitor(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("capacitor", a, b, opt, "C");
      const [k0, k1] = leads(p, 0.22 * u());
      let top = 1e-9;
      const full = () => ((top = Math.max(top, Math.abs(p.v))), p.v / top);
      const side = (s: number) => () => `#${new THREE.Color("#8d95a3").lerp(new THREE.Color(s * p.v >= 0 ? "#ff6b6b" : "#4f8dff"), Math.min(1, Math.abs(full()))).getHexString()}`;
      if (S.flat) {
        stroke(() => [along(p, k0, -0.3 * u()), along(p, k0, 0.3 * u())], 4, side(1));
        stroke(() => [along(p, k1, -0.3 * u()), along(p, k1, 0.3 * u())], 4, side(-1));
      } else {
        const t = (0.03 * u()) / long(p);
        cylinder(along(p, k0 - t), along(p, k0 + t), 0.36 * u(), { color: side(1) } as Common);
        cylinder(along(p, k1 - t), along(p, k1 + t), 0.36 * u(), { color: side(-1) } as Common);
      }
      tag(p, () => `${p.name} = ${words(num(opt.farads, 1e-3), "F")}`, 0.6);
      return p;
    },
    /** start: the amps it carries at the beginning. */
    inductor(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("inductor", a, b, opt, "L");
      const [k0, k1] = leads(p, 1.1 * u());
      const n = 5;
      const r = 0.16 * u();
      stroke(() => {
        if (S.flat) return Array.from({ length: n * 14 + 1 }, (_, i) => along(p, k0 + ((k1 - k0) * i) / (n * 14), Math.abs(Math.sin((i / 14) * Math.PI)) * r * 1.3));
        return Array.from({ length: n * 20 + 1 }, (_, i) => {
          const w = (i / 20) * 2 * Math.PI;
          const q = along(p, k0 + ((k1 - k0) * i) / (n * 20), Math.sin(w) * r);
          return [q[0], q[1], q[2] + (Math.cos(w) - 1) * r * -1 - 0.0] as P3;
        });
      }, S.flat ? 3 : 6, S.flat ? "ink" : COPPER);
      tag(p, () => `${p.name} = ${words(num(opt.henries, 1e-3), "H")}`);
      return p;
    },
    /** closed: true, false, or a toggle(). Clicking it works too. */
    switch(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("switch", a, b, opt, "S");
      const [k0, k1] = leads(p, 0.7 * u());
      const r = 0.05 * u();
      ball(along(p, k0), r * 1.4, { color: "ink" });
      ball(along(p, k1), r * 1.4, { color: "ink" });
      const end = () => {
        const e = along(p, k1, 0);
        if (!p.open) return e;
        const s = along(p, k0 + (k1 - k0) * 0.8, S.flat ? 0.42 * u() : 0);
        return S.flat ? s : ([s[0], s[1], s[2] + 0.42 * u()] as P3);
      };
      if (S.flat) stroke(() => [along(p, k0), end()], 4);
      else cylinder(() => along(p, k0), end, r, { color: "ink" } as Common);
      tag(p, () => `${p.name} ${p.open ? "open" : "closed"}`, 0.55);
      return p;
    },
    /** Lets current through from a to b only. */
    diode(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("diode", a, b, opt, "D");
      const [k0, k1] = leads(p, (S.flat ? 0.36 : 0.6) * u());
      if (S.flat) {
        stroke(() => [along(p, k0, 0.2 * u()), along(p, k1), along(p, k0, -0.2 * u()), along(p, k0, 0.2 * u())], 3);
        stroke(() => [along(p, k1, 0.2 * u()), along(p, k1, -0.2 * u())], 4);
      } else {
        cylinder(along(p, k0), along(p, k1), 0.13 * u(), { color: "#30343f" } as Common);
        cylinder(along(p, k0 + (k1 - k0) * 0.78), along(p, k0 + (k1 - k0) * 0.9), 0.137 * u(), { color: "silver" } as Common);
      }
      tag(p, () => p.name);
      return p;
    },
    /** A source that always pushes the same current out at a. */
    current(a: Pt, b: Pt, opt: Any = {}) {
      const p = add("current", b, a, opt, "I");
      leads(p, 0.6 * u());
      const m = along(p, 0.5);
      ball(m, 0.3 * u(), { color: "grey", opacity: 0.5 });
      stroke(() => [along(p, 0.5 - (0.2 * u()) / long(p)), along(p, 0.5 + (0.2 * u()) / long(p))]);
      tag(p, () => `${p.name} = ${words(num(opt.amps, 1), "A")}`, 0.55);
      return p;
    },
    ammeter: (a: Pt, b: Pt, opt: Any = {}) => {
      const p = add("ammeter", a, b, opt, "A");
      return meter(p, "A", "teal", () => words(p.i, "A"));
    },
    voltmeter: (a: Pt, b: Pt, opt: Any = {}) => {
      const p = add("voltmeter", a, b, opt, "V");
      return meter(p, "V", "purple", () => words(p.v, "V"));
    },
    /** wire(a, b, c, …): straight pieces from point to point, all of them one thing. */
    wire(...pts: unknown[]) {
      const list = (pts.length === 1 && Array.isArray(pts[0]) && Array.isArray((pts[0] as unknown[])[0]) ? (pts[0] as unknown[]) : pts).filter((p) => Array.isArray(p) || typeof p === "function");
      if (list.length < 2) throw new SimError("wire needs at least two points, like c.wire([0, 0], [4, 0]).");
      const out: Part[] = [];
      for (let i = 0; i + 1 < list.length; i++) out.push(add("wire", list[i] as Pt, list[i + 1] as Pt, {}, "w"));
      tube(list.map((p) => pt(p)));
      return out[0];
    },
    /** Volts at a point, measured from the minus end of the first battery. */
    at(p: Pt) {
      const q = pt(p);
      const i = nodes.findIndex((n) => Math.hypot(n[0] - q[0], n[1] - q[1], n[2] - q[2]) < 1e-6);
      return i < 0 ? NaN : levels[i];
    },
    parts,
    /** What goes wrong most often: a part that hangs loose. */
    check() {
      const ends = nodes.map((_, i) => parts.filter((p) => p.a === i || p.b === i).length);
      nodes.forEach((n, i) => {
        if (ends[i] === 1) warn(`Only one part of the circuit ends at [${n.slice(0, 2).join(", ")}], so no current can pass there. Parts join only where their points are exactly the same.`);
      });
      if (!parts.some((p) => p.kind === "source" || p.kind === "current" || num(p.o.start))) warn("This circuit has no battery or other source.");
    },
  };
  // what is drawn while a part is made belongs to it, its words too
  const kinds = ["battery", "ac", "resistor", "lamp", "capacitor", "inductor", "switch", "diode", "current", "ammeter", "voltmeter", "wire"] as const;
  for (const k of kinds) {
    const make = api[k] as (...a: unknown[]) => Part;
    (api as Any)[k] = (...a: unknown[]) => {
      const [things, labels, from] = [S.things.length, S.labels.length, parts.length];
      const p = make(...a);
      const list = S.things.slice(things);
      parts.slice(from).forEach((q) => (q.list = list));
      S.labels.slice(labels).forEach((l) => (l.opts.owner ??= list[0]));
      return p;
    };
  }
  circuits.push(api);
  return api;
}
export let circuits: { check: () => void }[] = [];
export const noCircuits = () => (circuits = []);
