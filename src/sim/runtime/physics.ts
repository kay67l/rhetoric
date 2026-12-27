import * as THREE from "three";
import * as CANNON from "cannon-es";
import { S, SimError, colour, good, nextColour, num, pt, warn, type P3, type Pt } from "./stage";
import { Solid, ball, box, circle, cylinder, ground, line, sizes, trail, vector, type Common } from "./draw";

/** Things that move by the laws of mechanics. The sums are done here, in small steps, so a script only gives the forces. */

type Any = Record<string, unknown>;
const H = 1 / 480;
const down = (): P3 => (S.flat ? [0, -1, 0] : [0, 0, -1]);
const upAxis = () => (S.flat ? 1 : 2);

export class Body {
  pos: P3;
  vel: P3;
  acc: P3 = [0, 0, 0];
  mass: number;
  radius: number;
  half: P3 | null = null; // of a box
  landed = false;
  landedAt = 0;
  resting = false;
  start: P3;
  drawn: Solid;
  touch: number;
  constructor(public o: Any) {
    S.alive = true;
    this.pos = pt((o.at ?? o.pos ?? o.position ?? [0, 0, 0]) as Pt);
    this.vel = pt((o.vel ?? o.velocity ?? [0, 0, 0]) as Pt, "velocity");
    this.start = [...this.pos];
    this.mass = num(o.mass, 1);
    if (!(this.mass > 0)) throw new SimError("The mass of a body has to be more than 0.");
    const c = o.color ?? nextColour();
    const look = { ...o, color: c, label: o.label } as Any;
    if (o.shape === "box") {
      const s = sizes(o.size ?? 0.12 * S.size);
      this.half = [s[0] / 2, s[1] / 2, s[2] / 2];
      this.radius = Math.max(...this.half);
      this.drawn = box(() => this.pos, s, look);
    } else {
      this.radius = num(o.radius ?? o.size, 0.05 * S.size);
      this.drawn = ball(() => this.pos, this.radius, look);
    }
    const up = upAxis();
    const own = this.half ? this.half[up] : this.radius;
    // something launched from the floor itself starts with its middle on it, as in a textbook
    this.touch = Math.max(0, Math.min(own, this.pos[up] - num(o.floor)));
    if (o.trail) trail(() => this.pos, { color: c, seconds: o.trail === true ? 60 : num(o.trail) });
    S.ticks.push((dt) => this.go(dt));
  }
  /** For using the body as a point: vector(…, { from: ball }). */
  get value(): P3 {
    return this.pos;
  }
  get speed() {
    return Math.hypot(...this.vel);
  }
  get energy() {
    return 0.5 * this.mass * this.speed ** 2;
  }
  get momentum(): P3 {
    return this.vel.map((v) => v * this.mass) as P3;
  }
  get time() {
    return this.landed ? this.landedAt : S.t;
  }
  hide() {
    this.drawn.hide();
  }
  show() {
    this.drawn.show();
  }
  pull(): P3 {
    const f = typeof this.o.force === "function" ? pt((this.o.force as (b: Body, t: number) => Pt)(this, S.t), "force") : this.o.force ? pt(this.o.force as Pt, "force") : ([0, 0, 0] as P3);
    const g = num(this.o.gravity);
    const d = down();
    return [0, 1, 2].map((i) => f[i] / this.mass + g * d[i]) as P3;
  }
  go(dt: number) {
    if (this.resting) return;
    const n = Math.max(1, Math.ceil(dt / H));
    const e = dt / n;
    for (let i = 0; i < n && !this.resting; i++) this.step(e, S.t - dt + (i + 1) * e);
    if (!good(this.pos)) {
      warn("A body flew off to infinity: check its force.");
      this.resting = true;
    }
  }
  step(e: number, now: number) {
    const a = this.pull();
    const x0 = this.pos;
    const v0 = this.vel;
    this.pos = x0.map((x, i) => x + v0[i] * e + 0.5 * a[i] * e * e) as P3;
    // the force can depend on speed (drag), so look again with the new one
    this.vel = v0.map((v, i) => v + a[i] * e) as P3;
    const b = this.pull();
    this.vel = v0.map((v, i) => v + ((a[i] + b[i]) / 2) * e) as P3;
    this.acc = b;
    if (this.o.floor === undefined || this.o.floor === null) return;
    const up = upAxis();
    const low = num(this.o.floor) + this.touch;
    if (this.pos[up] < low && this.vel[up] < 0) {
      const k = Math.max(0, Math.min(1, (x0[up] - low) / (x0[up] - this.pos[up] || 1))); // the moment it touched
      this.pos = x0.map((x, i) => x + (this.pos[i] - x) * k) as P3;
      this.vel = v0.map((v, i) => v + (this.vel[i] - v) * k) as P3;
      this.pos[up] = low;
      if (!this.landed) {
        this.landed = true;
        this.landedAt = now - (1 - k) * e;
      }
      const bounce = num(this.o.bounce);
      const hit = -this.vel[up] * bounce;
      if (hit < 0.03 * Math.sqrt(S.size * Math.abs(b[up] || 1))) {
        if (this.o.slide) (this.vel[up] = 0), (this.pos[up] = low);
        else (this.vel = [0, 0, 0]), (this.acc = [0, 0, 0]), (this.resting = true);
      } else {
        this.vel[up] = hit;
        const rub = 1 - Math.min(1, num(this.o.friction, 0));
        this.vel = this.vel.map((v, i) => (i === up ? v : v * rub)) as P3;
      }
    }
  }
  stop() {
    this.vel = [0, 0, 0];
    this.resting = true;
  }
}
export function body(o: Any & Common) {
  const b = new Body(o ?? {});
  return b;
}

/** Bodies that hit each other. bounce 1 keeps all the energy, 0 makes them stick. */
export function collide(list: Body[], o: Any = {}) {
  const hits: { t: number }[] = [];
  S.ticks.push(() => {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const d = b.pos.map((x, k) => x - a.pos[k]) as P3;
      let n: P3;
      let deep: number;
      if (a.half && b.half) {
        const over = [0, 1, 2].map((k) => a.half![k] + b.half![k] - Math.abs(d[k]));
        if (over.some((x) => x < 0)) continue;
        const usable = S.flat ? [0, 1] : [0, 1, 2];
        const k = usable.reduce((m, x) => (over[x] < over[m] ? x : m), 0);
        n = [0, 0, 0];
        n[k] = Math.sign(d[k]) || 1;
        deep = over[k];
      } else {
        const l = Math.hypot(...d);
        deep = a.radius + b.radius - l;
        if (deep < 0 || !l) continue;
        n = d.map((x) => x / l) as P3;
      }
      const w = b.vel.reduce((s, v, k) => s + (v - a.vel[k]) * n[k], 0);
      if (w > 0) continue;
      const e = num(o.bounce, 1);
      const push = (-(1 + e) * w) / (1 / a.mass + 1 / b.mass);
      a.vel = a.vel.map((v, k) => v - (push / a.mass) * n[k]) as P3;
      b.vel = b.vel.map((v, k) => v + (push / b.mass) * n[k]) as P3;
      const share = deep / (a.mass + b.mass);
      a.pos = a.pos.map((x, k) => x - n[k] * share * b.mass) as P3;
      b.pos = b.pos.map((x, k) => x + n[k] * share * a.mass) as P3;
      a.resting = b.resting = false;
      hits.push({ t: S.t });
      if (typeof o.onHit === "function") (o.onHit as (a: Body, b: Body) => void)(a, b);
    }
  });
  return { get count() { return hits.length; } };
}

/** Any rule of change: solve({ x: 1, v: 0 }, s => ({ x: s.v, v: -9 * s.x })). */
export function solve<T extends Record<string, number>>(first: T, rule: (s: T, t: number) => Partial<T>): T {
  if (typeof rule !== "function") throw new SimError("solve needs the starting values and a function that says how fast each one changes.");
  S.alive = true;
  const s = Object.fromEntries(Object.entries(first).map(([k, v]) => [k, Number(v)])) as T;
  const keys = Object.keys(s);
  const at = (d: Partial<T>, k: number) => Object.fromEntries(keys.map((n) => [n, s[n] + Number(d[n] ?? 0) * k])) as T;
  S.ticks.push((dt) => {
    const n = Math.max(1, Math.ceil(dt / H));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const t = S.t - dt + i * h;
      const a = rule(s, t);
      const b = rule(at(a, h / 2), t + h / 2);
      const c = rule(at(b, h / 2), t + h / 2);
      const d = rule(at(c, h), t + h);
      for (const k of keys) (s as Record<string, number>)[k] += (h / 6) * (Number(a[k] ?? 0) + 2 * Number(b[k] ?? 0) + 2 * Number(c[k] ?? 0) + Number(d[k] ?? 0));
    }
    if (keys.some((k) => !Number.isFinite(s[k]))) warn("solve() ran off to infinity: check the rule.");
  });
  return s;
}

/** Forces on one body as arrows from its middle. The scale is chosen so that they fit. */
export function forces(on: { pos: P3 } | Pt, list: Record<string, Pt>, o: Any = {}) {
  const at = () => (on instanceof Body ? on.pos : pt(on as Pt));
  const names = Object.keys(list);
  const k = o.scale !== undefined ? num(o.scale) : 0;
  let top = 0;
  const scale = () => {
    if (k) return k;
    top = Math.max(top, ...names.map((n) => Math.hypot(...pt(list[n], "force"))));
    return top ? (0.5 * (S.flat ? Math.min(S.size, 0.75 * (S.box.y[1] - S.box.y[0])) : S.size)) / top : 0;
  };
  return names.map((n, i) => {
    const c = ((o.colors as string[]) ?? ["red", "blue", "green", "orange", "purple", "teal"])[i % 6];
    return vector(() => pt(list[n], "force").map((x) => x * scale()) as P3, { from: at, color: c, front: true, label: o.names === false ? undefined : n });
  });
}

/** A world of solid things that fall, slide, tumble and knock each other over (cannon-es). */
export function world(o: Any = {}) {
  S.alive = true;
  const d = down();
  const g = num(o.gravity, 9.81);
  const w = new CANNON.World({ gravity: new CANNON.Vec3(d[0] * g, d[1] * g, d[2] * g) });
  w.defaultContactMaterial.friction = num(o.friction, 0.4);
  w.defaultContactMaterial.restitution = num(o.bounce, 0.2);
  w.defaultContactMaterial.contactEquationStiffness = 1e8;
  w.defaultContactMaterial.contactEquationRelaxation = 3;
  (w.solver as CANNON.GSSolver).iterations = 20;
  w.allowSleep = true;
  S.ticks.push((dt) => {
    if (!(dt > 0)) return;
    const n = Math.max(1, Math.ceil(dt * 240));
    for (let i = 0; i < n; i++) w.step(dt / n);
  });
  const put = (shape: CANNON.Shape, at: Pt, p: Any, show: (b: CANNON.Body) => Solid) => {
    const b = new CANNON.Body({ mass: p.fixed ? 0 : num(p.mass, 1), shape, position: new CANNON.Vec3(...pt(at)), velocity: new CANNON.Vec3(...pt((p.vel ?? [0, 0, 0]) as Pt)), linearDamping: num(p.drag, 0.01), angularDamping: num(p.drag, 0.01) });
    if (p.rotate !== undefined) {
      const r = (Array.isArray(p.rotate) ? p.rotate : [0, 0, p.rotate]).map((x) => (num(x) * Math.PI) / 180);
      b.quaternion.setFromEuler(r[0], r[1], r[2]);
    }
    if (p.spin) b.angularVelocity.set(...pt(p.spin as Pt));
    b.allowSleep = true;
    b.sleepSpeedLimit = 0.05;
    w.addBody(b);
    const drawn = show(b);
    const where = () => [b.position.x, b.position.y, b.position.z] as P3;
    return {
      raw: b,
      drawn,
      get pos() { return where(); },
      get value() { return where(); },
      get vel() { return [b.velocity.x, b.velocity.y, b.velocity.z] as P3; },
      get speed() { return b.velocity.length(); },
      push: (f: Pt) => (b.wakeUp(), b.applyImpulse(new CANNON.Vec3(...pt(f, "push")))),
    };
  };
  const q = new THREE.Quaternion();
  const place = (b: CANNON.Body) => () => [b.position.x, b.position.y, b.position.z] as P3;
  const turned = (b: CANNON.Body) => () => q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
  return {
    raw: w,
    floor(height = 0, p: Any = {}) {
      const s = 40 * S.size;
      const at: P3 = S.flat ? [0, height - s, 0] : [0, 0, height - s];
      w.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(s, s, s)), position: new CANNON.Vec3(...at) }));
      return ground({ height, ...p });
    },
    box(at: Pt, size: unknown, p: Any = {}) {
      const s = sizes(size);
      if (S.flat) s[2] = Math.max(s[0], s[1]);
      return put(new CANNON.Box(new CANNON.Vec3(s[0] / 2, s[1] / 2, s[2] / 2)), at, p, (b) => box(place(b), S.flat ? [s[0], s[1], 0.01] : s, { ...p, rotate: turned(b) }));
    },
    ball(at: Pt, r: unknown, p: Any = {}) {
      return put(new CANNON.Sphere(num(r, 0.5)), at, p, (b) => ball(place(b), num(r, 0.5), p as Common));
    },
  };
}

/** A string or rod with a ball at its end, for pendulums. */
export function pendulum(o: Any) {
  const tall = S.box.y[1] - S.box.y[0];
  const l = num(o.length, S.flat ? Math.min(0.7 * S.size, 0.62 * tall) : 0.7 * S.size);
  const g = num(o.gravity, 9.81);
  const top = pt((o.at ?? (S.flat ? [(S.box.x[0] + S.box.x[1]) / 2, S.box.y[1] - 0.14 * tall] : [0, 0, S.size])) as Pt);
  const s = solve({ angle: (num(o.angle, 30) * Math.PI) / 180, spin: num(o.spin) }, (x) => ({ angle: x.spin, spin: -(g / l) * Math.sin(x.angle) - num(o.damping) * x.spin }));
  const end = (): P3 => (S.flat ? [top[0] + l * Math.sin(s.angle), top[1] - l * Math.cos(s.angle), 0] : [top[0] + l * Math.sin(s.angle), top[1], top[2] - l * Math.cos(s.angle)]);
  line([top, end], { color: "grey", width: 0.8 });
  const bob = ball(S.flat ? () => [end()[0], end()[1], 0.01] : end, num(o.radius, 0.06 * S.size), { color: o.color ?? "yellow", label: o.label } as Common);
  return {
    bob,
    state: s,
    get pos() { return end(); },
    get value() { return end(); },
    get angle() { return (s.angle * 180) / Math.PI; },
    get speed() { return Math.abs(s.spin * l); },
    period: 2 * Math.PI * Math.sqrt(l / g),
  };
}

/** A wheel a rope runs over. */
export function pulley(c: Pt, r: unknown, o: Any = {}) {
  const n: P3 = S.flat ? [0, 0, 1] : [0, 1, 0];
  const at = () => pt(c);
  const t = 0.12 * num(r, 1);
  const wheel = S.flat ? circle(c, num(r, 1), { color: "grey", width: 2, ...o }) : cylinder(() => at().map((x, i) => x - n[i] * t) as P3, () => at().map((x, i) => x + n[i] * t) as P3, num(r, 1), { color: "grey", ...o } as Common);
  const c1 = colour("ink");
  void c1;
  return wheel;
}
