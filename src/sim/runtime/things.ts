import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { Label, S, remeasure, screen, SimError, Thing, colour, good, handles, nextColour, niceStep, num, pt, rich, vec, warn, type Carrier, type Live, type P3, type Pt } from "./stage";
import { apply, degrees, type M } from "./maths";

/** Everything a script can draw. Whatever it is given may be a function: it is asked again for every picture. */

export interface Common {
  color?: Live<unknown>;
  label?: Live<unknown>;
  opacity?: Live<number>;
}
type Any = Record<string, unknown>;

const share = <G extends THREE.BufferGeometry>(g: G) => ((g.userData.shared = true), g);
const TUBE = share(new THREE.CylinderGeometry(1, 1, 1, 20));
const CONE = share(new THREE.ConeGeometry(1, 1, 24));
const BALL = share(new THREE.SphereGeometry(1, 36, 24));
const CUBE = share(new THREE.BoxGeometry(1, 1, 1));
const DISC = share(new THREE.CircleGeometry(1, 40));
const UP = new THREE.Vector3(0, 1, 0);

const solid = (extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, ...extra });
function mesh(g: THREE.BufferGeometry, shadow = true, extra: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.Mesh(g, S.flat ? new THREE.MeshBasicMaterial({ side: extra.side }) : solid(extra));
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  return m;
}
const paint = (m: THREE.Mesh, c: string, opacity = 1) => {
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.color.set(c);
  const see = opacity < 1;
  if (mat.transparent !== see) {
    mat.transparent = see;
    mat.depthWrite = !see;
    mat.needsUpdate = true;
  }
  mat.opacity = opacity;
};
/** Stand a tube or cone between two points. */
function span(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = b.clone().sub(a);
  const l = d.length();
  m.visible = l > 1e-9;
  if (!m.visible) return;
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
  m.scale.set(r, l, r);
}

/** Thick lines, as separate pieces so that a graph can have gaps. */
export class Pieces {
  mat = new LineMaterial({ linewidth: 3, transparent: true });
  geo = new LineSegmentsGeometry();
  obj = new LineSegments2(this.geo, this.mat);
  room = 0;
  constructor(root: THREE.Object3D) {
    this.obj.frustumCulled = false;
    root.add(this.obj);
  }
  set(p: number[], c: string, width: number, dashed = false, opacity = 1) {
    const n = p.length / 6;
    this.obj.visible = n > 0;
    if (!n) return;
    if (n > this.room) {
      this.room = Math.ceil(n * 1.6) + 8;
      // a new one: three.js remembers how many pieces the old one could hold
      this.geo.dispose();
      this.geo = new LineSegmentsGeometry();
      this.geo.setPositions(new Float32Array(this.room * 6));
      this.obj.geometry = this.geo;
    }
    const buf = (this.geo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
    (buf.array as Float32Array).set(p);
    buf.needsUpdate = true;
    this.geo.instanceCount = n;
    this.mat.color.set(c);
    this.mat.linewidth = width;
    this.mat.opacity = opacity;
    if (this.mat.dashed !== dashed) {
      this.mat.dashed = dashed;
      this.mat.needsUpdate = true;
    }
    if (dashed) {
      const u = S.flat ? S.px[0] : S.size / 300;
      this.mat.dashSize = 9 * u;
      this.mat.gapSize = 7 * u;
      this.obj.computeLineDistances();
      let far = 0;
      const d = (this.geo.attributes.instanceDistanceStart as THREE.InterleavedBufferAttribute).data;
      const a = d.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(p[i * 6] - p[i * 6 + 3], p[i * 6 + 1] - p[i * 6 + 4], p[i * 6 + 2] - p[i * 6 + 5]);
        a[i * 2] = far;
        far += l;
        a[i * 2 + 1] = far;
      }
      d.needsUpdate = true;
    }
  }
}
/** The first part of some pieces, with the last one cut to size. */
function partOf(p: number[], k: number) {
  const n = (p.length / 6) * k;
  const whole = Math.floor(n);
  const out = p.slice(0, whole * 6);
  const q = p.slice(whole * 6, whole * 6 + 6);
  if (q.length === 6 && n > whole) out.push(q[0], q[1], q[2], ...[0, 1, 2].map((i) => q[i] + (q[i + 3] - q[i]) * (n - whole)));
  return out;
}
const joined = (pts: P3[], closed = false) => {
  const out: number[] = [];
  for (let i = 0; i + 1 < pts.length; i++) if (good(pts[i]) && good(pts[i + 1])) out.push(...pts[i], ...pts[i + 1]);
  if (closed && pts.length > 2 && good(pts[0]) && good(pts[pts.length - 1])) out.push(...pts[pts.length - 1], ...pts[0]);
  return out;
};

abstract class Shape extends Thing {
  c: Live<unknown>;
  constructor(public o: Any) {
    super();
    this.c = o.color ?? nextColour();
    if (o.hidden) this.off = true;
  }
  get tint() {
    const c = colour(this.c);
    return this.flash > 0 ? `#${new THREE.Color(c).lerp(new THREE.Color(S.look.ink), 0.6 * this.pulse).getHexString()}` : c;
  }
  /** How thick its lines are; a large number was meant in pixels. */
  get thick() {
    const w = num(this.o.width, 1);
    return w > 2.6 ? Math.max(1, Math.min(2.6, w / 3.5)) : w > 0 ? Math.max(0.3, w) : 1;
  }
  get clear() {
    return num(this.o.opacity, 1) * this.grown;
  }
  /** 0, up to 1 and back, while the explanation points at it. */
  get pulse() {
    return this.flash > 0 ? Math.sin(Math.PI * this.flash) : 0;
  }
  tag(at: () => P3 | null, how: "tip" | "above" | "middle" = "above", more: Partial<Label["opts"]> = {}) {
    if (this.o.label === undefined || this.o.label === false) return;
    this.tags.push(new Label(this.o.label as Live<unknown>, at, { color: () => this.tint, owner: this, free: how, ...more }));
  }
  /** The lines it is made of, for words that look for a free place beside them. */
  strokes(): number[] {
    return [];
  }
  skin() {
    const l = this.o.label;
    return `${colour(this.c)} ${num(this.o.opacity, 1).toFixed(2)} ${num(this.o.width, 1).toFixed(2)} ${typeof l === "function" ? (l as () => unknown)() : ""}`;
  }
  /** Change colour, label or anything else later on. */
  set(more: Any) {
    Object.assign(this.o, more);
    if (more.color !== undefined) this.c = more.color;
    if (more.label !== undefined && this.tags[0]) this.tags[0].text = more.label as Live<unknown>;
    S.dirty = true;
    return this;
  }
}

const snapOf = (o: Any) => (): number | P3 => {
  if (o.snap !== undefined) return num(o.snap);
  const { x, y, equal } = S.box;
  return S.flat && !equal ? [niceStep((x[1] - x[0]) / 50), niceStep((y[1] - y[0]) / 50), 0] : niceStep(S.size / 25);
};
/** Flat things that must look round, also when x and y have different scales. */
const round = () => (S.flat ? S.px[1] / S.px[0] : 1);

export class Vector extends Shape {
  private v: unknown;
  shaft = mesh(TUBE);
  tip3 = mesh(CONE);
  flat?: Pieces;
  head2?: THREE.Mesh;
  ghost: THREE.Mesh[] = [];
  constructor(v: Pt, o: Any) {
    super(o);
    this.v = v;
    if (S.flat) {
      this.flat = new Pieces(this.root);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(9), 3));
      this.head2 = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true }));
      this.head2.frustumCulled = false;
      this.root.add(this.head2);
      // an arrow that begins in the middle of a block is seen on top of it
      for (const m of [this.flat.obj, this.head2]) {
        (m.material as THREE.Material).depthTest = false;
        m.renderOrder = 4;
      }
    } else {
      this.root.add(this.shaft, this.tip3);
      // and in space it shines through faintly
      this.ghost = [TUBE, CONE].map((g) => {
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }));
        m.renderOrder = 3;
        this.root.add(m);
        return m;
      });
    }
    this.tag(() => {
      const [a, b] = this.ends;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (l < 1e-9) return null;
      const k = 1 + (S.flat ? 6 * S.px[0] : 0.03 * S.size) / l;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }, "tip", { from: () => this.ends[0] });
    if (o.front && !S.flat) for (const m of [this.shaft, this.tip3]) {
      // seen through whatever stands before it
      (m.material as THREE.Material).depthTest = false;
      m.renderOrder = 5;
      m.castShadow = false;
    }
    if (o.drag) {
      this.v = pt(v, "vector");
      const lim = typeof o.drag === "function" ? (o.drag as (p: P3) => Pt) : null;
      handles.push({
        thing: this,
        at: () => this.ends[1],
        snap: snapOf(o),
        move: (seen) => {
          const p = this.carrier ? this.carrier.back(seen) : seen;
          if (!p) return;
          const f = this.tail;
          const next: P3 = [p[0] - f[0], p[1] - f[1], p[2] - f[2]];
          this.v = lim ? pt(lim(next)) : next;
        },
      });
    }
  }
  /** The vector itself: how far it goes, not where it ends. */
  get value(): P3 {
    return pt(this.v, "vector");
  }
  set value(p: P3) {
    this.v = p;
    S.dirty = true;
  }
  get tail(): P3 {
    const f = this.o.from;
    if (f === undefined) return [0, 0, 0];
    return f instanceof Vector ? f.tip : pt(f as Pt, "start of a vector");
  }
  get tip(): P3 {
    const [a, v] = [this.tail, this.value];
    return [a[0] + v[0], a[1] + v[1], a[2] + v[2]];
  }
  get length() {
    return Math.hypot(...this.value);
  }
  /** Where it is seen: a matrix that moves space may carry it along. */
  get ends(): [P3, P3] {
    return [this.seenAt(this.tail), this.seenAt(this.tip)];
  }
  mark() {
    return this.ends.flat();
  }
  strokes() {
    return this.ends.flat();
  }
  draw() {
    const a = vec(this.ends[0]);
    const b = vec(this.ends[1]);
    if (this.grown < 1) b.lerpVectors(a, b, this.grown);
    const c = this.tint;
    const w = this.thick * (1 + 0.8 * this.pulse);
    const ok = good(this.tail) && good(this.tip);
    if (this.flat) {
      const [ux, uy] = S.px;
      const dx = (b.x - a.x) / ux;
      const dy = (b.y - a.y) / uy;
      const l = Math.hypot(dx, dy);
      this.head2!.visible = this.flat.obj.visible = ok && l > 0.5;
      if (!ok || l <= 0.5) return;
      const hl = Math.min(17 * Math.sqrt(w), l * 0.6);
      const [nx, ny] = [dx / l, dy / l];
      const back = [b.x - nx * hl * ux, b.y - ny * hl * uy];
      const full = num(this.o.opacity, 1);
      this.flat.set([a.x, a.y, a.z, back[0], back[1], b.z], c, 4 * w, false, full);
      const g = this.head2!.geometry.attributes.position as THREE.BufferAttribute;
      const q = hl * 0.42;
      (g.array as Float32Array).set([b.x, b.y, b.z, back[0] - ny * q * ux, back[1] + nx * q * uy, b.z, back[0] + ny * q * ux, back[1] - nx * q * uy, b.z]);
      g.needsUpdate = true;
      paint(this.head2!, c, full);
      return;
    }
    const l = a.distanceTo(b);
    this.shaft.visible = this.tip3.visible = ok && l > 1e-6 * S.size;
    this.ghost.forEach((g) => (g.visible = this.shaft.visible));
    if (!this.shaft.visible) return;
    const r = 0.012 * S.size * w;
    const hl = Math.min(0.1 * S.size * Math.sqrt(w), l * 0.55);
    const mid = b.clone().addScaledVector(b.clone().sub(a).normalize(), -hl);
    span(this.shaft, a, mid, r);
    span(this.tip3, mid, b, Math.min(r * 2.9, hl * 0.42));
    paint(this.shaft, c, num(this.o.opacity, 1));
    paint(this.tip3, c, num(this.o.opacity, 1));
    [this.shaft, this.tip3].forEach((m, i) => {
      const g = this.ghost[i];
      g.position.copy(m.position);
      g.quaternion.copy(m.quaternion);
      g.scale.copy(m.scale);
      (g.material as THREE.MeshBasicMaterial).color.set(c);
      (g.material as THREE.MeshBasicMaterial).opacity = 0.24 * num(this.o.opacity, 1);
    });
  }
}

export class Point extends Shape {
  p: unknown;
  ball = mesh(S.flat ? DISC : BALL);
  constructor(p: Pt, o: Any) {
    super(o);
    this.p = p;
    this.root.add(this.ball);
    this.tag(() => this.seenAt(this.value), "above", { body: () => this.reach() });
    if (o.drag) {
      this.p = pt(p);
      const lim = typeof o.drag === "function" ? (o.drag as (p: P3) => Pt) : null;
      handles.push({
        thing: this,
        at: () => this.seenAt(this.value),
        snap: snapOf(o),
        move: (seen) => {
          const q = this.carrier ? this.carrier.back(seen) : seen;
          if (q) this.p = lim ? pt(lim(q)) : q;
        },
      });
    }
  }
  get value(): P3 {
    return pt(this.p);
  }
  set value(p: P3) {
    this.p = p;
    S.dirty = true;
  }
  /** How big it is on the screen, from its middle. */
  reach(): [number, number] {
    const r = 7 * this.big;
    return [r, r];
  }
  /** Its size: 1 is a normal dot. A tiny number was meant in units, a large one in pixels. */
  get big() {
    const s = num(this.o.size ?? this.o.radius, 1);
    return s <= 0 ? 0 : s < 0.5 ? 0.8 : s > 3 ? Math.min(2.5, s / 6) : s;
  }
  mark() {
    return [...this.seenAt(this.value), num(this.o.size, 1) * 0.03 * S.size];
  }
  draw() {
    const p = this.seenAt(this.value);
    this.ball.visible = good(p);
    if (!this.ball.visible) return;
    const k = this.big * this.grown * (1 + 0.9 * this.pulse);
    this.ball.position.set(...p);
    if (S.flat) this.ball.position.z += 0.01;
    this.ball.scale.set(...(S.flat ? [7 * k * S.px[0], 7 * k * S.px[1], 1] : [0.032 * S.size * k, 0.032 * S.size * k, 0.032 * S.size * k]) as P3);
    paint(this.ball, this.tint, num(this.o.opacity, 1));
  }
}

/** At most a hundred places of a long drawing, spread over all of it. */
const few = (all: number[]) => {
  const n = all.length / 3;
  const step = Math.max(1, Math.floor(n / 100));
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(all[3 * i], all[3 * i + 1], all[3 * i + 2]);
  out.push(n);
  return out;
};

export class Path extends Shape {
  pieces = new Pieces(this.root);
  last: P3[] = [];
  all: number[] = [];
  /** space(): how it moves the points in it. */
  moves: Carrier | null = null;
  constructor(
    public points: () => P3[],
    o: Any,
    public split?: (pts: P3[]) => number[],
    /** The middle of something round: its words stand outside it. */
    middle?: () => P3,
  ) {
    super(o);
    this.tag(() => {
      const k = (this.last.length - 1) * Math.max(0, Math.min(1, num(o.at, 1)));
      const [a, b] = [this.last[Math.floor(k)], this.last[Math.ceil(k)]];
      return a && b ? (a.map((x, i) => x + (b[i] - x) * (k % 1)) as P3) : null;
    }, middle ? "tip" : "above", middle ? { from: middle } : { along: () => {
      const k = Math.max(0, Math.min(this.last.length - 2, Math.floor((this.last.length - 1) * num(o.at, 1))));
      return this.last.length > 1 && o.at !== undefined ? [this.last[k], this.last[k + 1]] : null;
    } });
  }
  strokes() {
    if (this.moves) return [];
    const n = this.all.length / 6;
    const step = Math.max(1, Math.ceil(n / 40));
    if (step === 1) return this.all;
    const out: number[] = [];
    for (let i = 0; i < n; i += step) {
      const j = Math.min(n - 1, i + step - 1);
      out.push(...this.all.slice(6 * i, 6 * i + 3), ...this.all.slice(6 * j + 3, 6 * j + 6));
    }
    return out;
  }
  get value(): P3 {
    return this.last[this.last.length - 1] ?? [0, 0, 0];
  }
  mark() {
    return few(this.all);
  }
  draw() {
    this.last = this.points().map((p) => this.seenAt(p));
    const all = this.split ? this.split(this.last) : joined(this.last, !!this.o.closed);
    this.all = all;
    // it is drawn from its beginning, the way a hand would
    this.pieces.set(this.grown < 1 ? partOf(all, this.grown) : all, this.tint, 3 * this.thick * (1 + 0.9 * this.pulse), !!this.o.dashed, num(this.o.opacity, 1));
  }
}

export function line(points: Live<Pt[]>, o: Any) {
  return new Path(() => {
    const l = typeof points === "function" ? points() : points;
    if (!Array.isArray(l) || l.length < 2) throw new SimError("line needs a list of at least two points, like line([[0,0],[3,2]]).");
    return l.map((p) => pt(p));
  }, o);
}
/** Functions that name one more input than usual want the time too. */
const timed = (f: (...a: number[]) => unknown, n: number) => {
  if (f.length > n) S.alive = true;
  return f;
};
export function curve(f: (u: number, t: number) => Pt, o: Any) {
  if (typeof f !== "function") throw new SimError("curve needs a function, like curve(u => [Math.cos(u), Math.sin(u), u], { from: 0, to: 6 }).");
  timed(f as never, 1);
  const n = num(o.steps, 240);
  return new Path(() => {
    const [a, b] = [num(o.from, 0), num(o.to, 1)];
    return Array.from({ length: n + 1 }, (_, i) => pt(f(a + ((b - a) * i) / n, S.t)));
  }, o);
}
export function graph(f: (x: number, t: number) => number, o: Any) {
  if (typeof f !== "function") throw new SimError("graph needs a function, like graph(x => x * x).");
  S.axesSet = true;
  timed(f as never, 1);
  return new Path(
    () => {
      // as far as anybody can see, and as fine as the screen shows it
      const w = S.box.x[1] - S.box.x[0];
      const wide = S.flat ? [Math.min(S.box.x[0] - w / 4, S.see[0]), Math.max(S.box.x[1] + w / 4, S.see[1])] : [-S.size, S.size];
      const [a, b] = [num(o.from, wide[0]), num(o.to, wide[1])];
      const n = num(o.steps, S.flat ? Math.round(Math.max(400, Math.min(3000, (400 * (b - a)) / (S.see[1] - S.see[0] || 1)))) : 400);
      return Array.from({ length: n + 1 }, (_, i) => {
        const x = a + ((b - a) * i) / n;
        return [x, Number(f(x, S.t)), 0] as P3;
      });
    },
    o,
    (pts) => {
      const tall = S.flat ? S.box.y[1] - S.box.y[0] : 2 * S.size;
      const out: number[] = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [p, q] = [pts[i], pts[i + 1]];
        // a jump from the top to the bottom is a gap (tan x at 90°), not a line
        if (good(p) && good(q) && !(Math.abs(p[1] - q[1]) > 3 * tall && p[1] * q[1] < 0)) out.push(...p, ...q);
      }
      return out;
    },
  );
}

/** A sheet of points: surfaces, planes, areas and polygons. */
class Sheet extends Shape {
  sheet: THREE.Mesh;
  edge?: Pieces;
  n = 0;
  middle: P3 = [0, 0, 0];
  constructor(o: Any, public make: () => { pts: P3[]; faces: number[]; outline?: P3[]; tint?: (p: P3) => THREE.Color }) {
    super(o);
    this.sheet = mesh(new THREE.BufferGeometry(), true, { side: THREE.DoubleSide, roughness: 0.65 });
    this.sheet.frustumCulled = false;
    this.root.add(this.sheet);
    this.tag(() => this.middle, "middle");
  }
  get value() {
    return this.middle;
  }
  now: P3[] = [];
  mark() {
    return few(this.now.flat());
  }
  strokes() {
    return this.border;
  }
  border: number[] = [];
  draw() {
    const made = this.make();
    const { faces, tint } = made;
    const pts = this.carrier ? made.pts.map((p) => this.seenAt(p)) : made.pts;
    const outline = this.carrier ? made.outline?.map((p) => this.seenAt(p)) : made.outline;
    this.now = pts;
    const g = this.sheet.geometry as THREE.BufferGeometry;
    if (this.n !== pts.length) {
      this.n = pts.length;
      g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(pts.length * 3), 3));
      if (tint) g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(pts.length * 3), 3));
      g.setIndex(faces);
    }
    const at = g.attributes.position as THREE.BufferAttribute;
    const mid: P3 = [0, 0, 0];
    pts.forEach((p, i) => {
      const q = good(p) ? p : ([0, 0, 0] as P3);
      at.setXYZ(i, q[0], q[1], q[2]);
      for (const k of [0, 1, 2]) mid[k] += q[k] / pts.length;
      if (tint) {
        const c = tint(q);
        (g.attributes.color as THREE.BufferAttribute).setXYZ(i, c.r, c.g, c.b);
      }
    });
    this.middle = mid;
    at.needsUpdate = true;
    if (tint) g.attributes.color.needsUpdate = true;
    if (!S.flat) g.computeVertexNormals();
    const mat = this.sheet.material as THREE.MeshStandardMaterial;
    if (tint && !mat.vertexColors) (mat.vertexColors = true), (mat.needsUpdate = true);
    const see = Math.min(1, num(this.o.opacity, outline ? 0.35 : 1) + 0.3 * this.pulse) * this.grown;
    paint(this.sheet, tint ? "#ffffff" : this.tint, see);
    this.sheet.castShadow = see >= 1;
    this.border = outline && outline.length < 40 ? joined(outline, true) : [];
    if (outline && this.o.outline !== false) {
      this.edge ??= new Pieces(this.root);
      const all = joined(outline, true);
      this.edge.set(this.grown < 1 ? partOf(all, this.grown) : all, this.tint, 2 * (1 + this.pulse));
    }
  }
}
const cold = new THREE.Color();
export function surface(f: (x: number, y: number, t: number) => number, o: Any) {
  if (typeof f !== "function") throw new SimError("surface needs a function of x and y, like surface((x, y) => Math.sin(x) * y).");
  timed(f as never, 2);
  const n = Math.min(160, num(o.steps, 60));
  const faces: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = i * (n + 1) + j;
    faces.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
  }
  const range = (r: unknown): [number, number] => (Array.isArray(r) ? [Number(r[0]), Number(r[1])] : [-S.size, S.size]);
  return new Sheet({ ...o, label: o.label }, () => {
    const [x, y] = [range(o.x), range(o.y)];
    const cap = 4 * S.size;
    const pts: P3[] = [];
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const px = x[0] + ((x[1] - x[0]) * i) / n;
      const py = y[0] + ((y[1] - y[0]) * j) / n;
      const z = Math.max(-cap, Math.min(cap, Number(f(px, py, S.t)) || 0));
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
      pts.push([px, py, z]);
    }
    return { pts, faces, tint: o.color === undefined ? (p) => cold.setHSL(0.64 - (0.6 * (p[2] - lo)) / (hi - lo || 1), 0.72, 0.56) : undefined };
  });
}
const quad = [0, 1, 2, 0, 2, 3];
const plus = (...l: P3[]): P3 => l.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0] as P3);
const times = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];

/** plane({normal, through}) or plane(u, v): the plane two vectors span. */
export function plane(a: unknown, b?: unknown, c?: Any) {
  const by = a && typeof a === "object" && !Array.isArray(a) && !(a instanceof Thing) && "normal" in a;
  const o = { ...((by ? a : c) as Any) } as Any;
  return new Sheet(o, () => {
    const s = num(o.size, S.size);
    let u: THREE.Vector3;
    let v: THREE.Vector3;
    if (by) {
      const n = vec(pt(o.normal, "normal")).normalize();
      u = new THREE.Vector3(1, 0, 0);
      if (Math.abs(n.x) > 0.9) u.set(0, 1, 0);
      u.addScaledVector(n, -u.dot(n)).normalize();
      v = n.clone().cross(u);
    } else {
      u = vec(pt(a)).normalize();
      v = vec(pt(b));
      v.addScaledVector(u, -v.dot(u)).normalize();
    }
    const m = pt((o.through ?? [0, 0, 0]) as Pt);
    const [p, q] = [times(u.toArray() as P3, s), times(v.toArray() as P3, s)];
    const pts = [plus(m, times(p, -1), times(q, -1)), plus(m, p, times(q, -1)), plus(m, p, q), plus(m, times(p, -1), q)];
    return { pts, faces: quad, outline: pts };
  });
}
export function polygon(points: Live<Pt[]>, o: Any) {
  return new Sheet(o, () => {
    const pts = (typeof points === "function" ? points() : points).map((p) => pt(p));
    // cut into triangles in the plane it faces most
    const n = [0, 0, 0];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      n[0] += (p[1] - q[1]) * (p[2] + q[2]);
      n[1] += (p[2] - q[2]) * (p[0] + q[0]);
      n[2] += (p[0] - q[0]) * (p[1] + q[1]);
    });
    const big = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    const [i, j] = [[1, 2], [0, 2], [0, 1]][big];
    const faces = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[i], p[j])), []).flat();
    return { pts, faces, outline: pts };
  });
}
export function parallelogram(u: Pt, v: Pt, o: Any) {
  return new Sheet(o, () => {
    const f = pt((o.from ?? [0, 0, 0]) as Pt);
    const [a, b] = [pt(u), pt(v)];
    const pts = [f, plus(f, a), plus(f, a, b), plus(f, b)];
    return { pts, faces: quad, outline: pts };
  });
}
export function parallelepiped(u: Pt, v: Pt, w: Pt, o: Any) {
  const c = o.color ?? nextColour();
  const side = (a: Pt, b: Pt, from: () => P3) => new Sheet({ opacity: 0.22, ...o, color: c, label: undefined }, () => {
    const f = from();
    const [p, q] = [pt(a), pt(b)];
    const pts = [f, plus(f, p), plus(f, p, q), plus(f, q)];
    return { pts, faces: quad, outline: pts };
  });
  const zero = () => [0, 0, 0] as P3;
  const all = [side(u, v, zero), side(v, w, zero), side(u, w, zero), side(u, v, () => pt(w)), side(v, w, () => pt(u)), side(u, w, () => pt(v))];
  if (o.label !== undefined) all[0].tags.push(new Label(o.label as Live<unknown>, () => times(plus(pt(u), pt(v), pt(w)), 0.5), { color: c, owner: all[0], free: "middle" }));
  return group(all);
}
export function area(f: (x: number, t: number) => number, o: Any) {
  timed(f as never, 1);
  const n = num(o.steps, 160);
  const faces: number[] = [];
  for (let i = 0; i < n; i++) faces.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  const base = o.to_curve as ((x: number, t: number) => number) | undefined;
  return new Sheet({ opacity: 0.35, ...o }, () => {
    const [a, b] = [num(o.from, 0), num(o.to, 1)];
    const pts: P3[] = [];
    for (let i = 0; i <= n; i++) {
      const x = a + ((b - a) * i) / n;
      pts.push([x, base ? Number(base(x, S.t)) : 0, 0], [x, Number(f(x, S.t)), 0]);
    }
    return { pts, faces };
  });
}

/** Boxes, balls, cylinders and cones. */
export class Solid extends Shape {
  body: THREE.Mesh;
  constructor(g: THREE.BufferGeometry, o: Any, public put: (m: THREE.Mesh) => void, public centre: () => P3) {
    super(o);
    this.body = mesh(g, true, { side: num(o.opacity, 1) < 1 ? THREE.DoubleSide : THREE.FrontSide });
    this.root.add(this.body);
    this.tag(() => this.seenAt(this.centre()), "middle", { body: () => this.reach(), on: () => (num(this.o.opacity, 1) > 0.6 ? this.tint : null) });
  }
  /** How big it is on the screen, from its middle. */
  reach(): [number, number] {
    this.body.updateWorldMatrix(true, false);
    const o = screen(new THREE.Vector3().setFromMatrixPosition(this.body.matrixWorld));
    let [w, h] = [0, 0];
    if (o) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const k = this.body.geometry === CUBE || this.body.geometry === TUBE || this.body.geometry === CONE ? 0.5 : 1;
      const r = this.body.geometry === TUBE || this.body.geometry === CONE ? 1 : k;
      const p = screen(new THREE.Vector3(x * r, y * k, z * r).applyMatrix4(this.body.matrixWorld));
      if (p) (w = Math.max(w, Math.abs(p[0] - o[0]))), (h = Math.max(h, Math.abs(p[1] - o[1])));
    }
    // a ball does not fill the box around it
    return this.body.geometry === BALL ? [w * 0.72, h * 0.72] : [w, h];
  }
  get value() {
    return this.centre();
  }
  mark() {
    const b = this.body;
    b.updateMatrix();
    return new THREE.Matrix4().multiplyMatrices(this.root.matrix, b.matrix).elements.map((x) => x);
  }
  draw() {
    this.put(this.body);
    if (this.carrier) {
      // the whole body goes with the matrix
      const o = this.seenAt([0, 0, 0]);
      const [x, y, z] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as P3[]).map((e) => vec(this.seenAt(e)).sub(vec(o)));
      this.root.matrixAutoUpdate = false;
      this.root.matrix.makeBasis(x, y, z).setPosition(...o);
      this.root.matrixWorldNeedsUpdate = true;
    }
    paint(this.body, this.tint, this.clear);
    const glow = this.o.glow;
    if (glow !== undefined && "emissive" in this.body.material) {
      const m = this.body.material as THREE.MeshStandardMaterial;
      m.emissive.set(this.tint);
      m.emissiveIntensity = Math.max(0, num(glow));
    }
  }
}
export function sizes(v: unknown, fallback = 1): P3 {
  const a = typeof v === "function" ? (v as () => unknown)() : v;
  if (Array.isArray(a)) return [num(a[0], fallback), num(a[1], fallback), num(a[2], S.flat ? 0.01 : num(a[1], fallback))];
  const n = num(a, fallback);
  return [n, n, S.flat ? 0.01 : n];
}
/** rotate: a number of degrees (about z, or about y in "up" scenes), or [x, y, z] degrees. */
export function turn(m: THREE.Object3D, r: unknown) {
  const a = typeof r === "function" ? (r as () => unknown)() : r;
  if (a === undefined) return;
  if (a instanceof THREE.Quaternion) return void m.quaternion.copy(a);
  const d = Array.isArray(a) ? a.map((x) => (num(x) * Math.PI) / 180) : [0, 0, (num(a) * Math.PI) / 180];
  m.rotation.set(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0);
}
export const box = (c: Pt, size: Live<unknown>, o: Any) =>
  new Solid(CUBE, o, (m) => {
    m.position.set(...pt(c));
    m.scale.set(...sizes(size));
    turn(m, o.rotate);
  }, () => pt(c));
export const ball = (c: Pt, r: Live<number>, o: Any) =>
  new Solid(S.flat ? DISC : BALL, o, (m) => {
    m.position.set(...pt(c));
    m.scale.setScalar(num(r, 0.5));
    if (S.flat) m.scale.y *= round();
  }, () => pt(c));
const halfway = (a: Pt, b: Pt) => (): P3 => times(plus(pt(a), pt(b)), 0.5);
export const cylinder = (a: Pt, b: Pt, r: Live<number>, o: Any) => new Solid(TUBE, o, (m) => span(m, vec(pt(a)), vec(pt(b)), num(r, 0.2)), halfway(a, b));
export const cone = (a: Pt, b: Pt, r: Live<number>, o: Any) => new Solid(CONE, o, (m) => span(m, vec(pt(a)), vec(pt(b)), num(r, 0.3)), halfway(a, b));

const sideways = (d: THREE.Vector3) => {
  const u = Math.abs(d.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  u.addScaledVector(d, -u.dot(d)).normalize();
  return [u, d.clone().cross(u)];
};
/** A coil between two points; it stretches with them. */
export function spring(a: Pt, b: Pt, o: Any) {
  return new Path(() => {
    const [p, q] = [vec(pt(a)), vec(pt(b))];
    const d = q.clone().sub(p);
    const l = d.length() || 1e-6;
    d.divideScalar(l);
    const [u, v] = sideways(d);
    const turns = num(o.turns, 10);
    const r = num(o.radius, 0.05 * S.size);
    const n = Math.round(turns * 18);
    const lead = 0.08;
    const out: P3[] = [p.toArray() as P3];
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const w = k * turns * 2 * Math.PI;
      const grow = Math.min(1, Math.min(k, 1 - k) * turns * 2);
      const e = p.clone().addScaledVector(d, l * (lead + (1 - 2 * lead) * k));
      // seen flat, a coil is a zigzag wave
      if (S.flat) e.add(new THREE.Vector3(-d.y, d.x, 0).multiplyScalar(Math.sin(w) * r * grow));
      else e.addScaledVector(u, Math.cos(w) * r * grow).addScaledVector(v, Math.sin(w) * r * grow);
      out.push(e.toArray() as P3);
    }
    out.push(q.toArray() as P3);
    return out;
  }, { width: 1, ...o });
}
export function circle(c: Pt, r: Live<number>, o: Any) {
  const ring = new Path(() => {
    const m = vec(pt(c));
    const n = vec(pt((o.normal ?? [0, 0, 1]) as Pt)).normalize();
    const [u, v] = sideways(n);
    const q = num(r, 1);
    return Array.from({ length: 97 }, (_, i) => m.clone().addScaledVector(u, q * Math.cos((i / 48) * Math.PI)).addScaledVector(v, q * Math.sin((i / 48) * Math.PI)).toArray() as P3);
  }, { at: 0.12, ...o }, undefined, () => pt(c));
  return ring;
}
/** The arc between two directions, seen from a corner. */
export function angle(corner: Pt, a: Pt, b: Pt, o: Any) {
  let size = 0;
  let turned = NaN; // flat: how far b has turned from a, also past half a turn
  const held = [a, b].some((p) => p instanceof Vector && p.o.drag);
  const label = o.label === true || o.label === undefined ? () => `${Math.round(size * 10) / 10}°` : o.label === false ? undefined : o.label;
  const end = (p: Pt) => (p instanceof Vector ? p.tip : pt(p));
  return new Path(() => {
    const c = vec(pt(corner));
    const u = vec(end(a)).sub(c);
    const v = vec(end(b)).sub(c);
    if (u.length() < 1e-9 || v.length() < 1e-9) return [];
    const r = num(o.radius, S.flat ? 0.16 * S.size : 0.2 * S.size);
    u.normalize();
    v.normalize();
    if (S.flat && !held) {
      const now = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
      const step = Math.atan2(Math.sin(now - turned), Math.cos(now - turned));
      turned = Math.abs(step) < 0.9 ? turned + step : now; // a jump: another step has begun
      if (Math.abs(turned) > 2 * Math.PI) turned -= 2 * Math.PI * Math.sign(turned);
      size = degrees(Math.abs(turned));
      const s = Math.atan2(u.y, u.x);
      const n = Math.max(40, Math.round(Math.abs(turned) * 16));
      return Array.from({ length: n + 1 }, (_, i) => [c.x + r * Math.cos(s + (turned * i) / n), c.y + r * Math.sin(s + (turned * i) / n) * round(), c.z] as P3);
    }
    const w = Math.acos(Math.max(-1, Math.min(1, u.dot(v))));
    size = degrees(w);
    let side = v.clone().addScaledVector(u, -u.dot(v));
    side = side.length() < 1e-6 ? sideways(u)[0] : side.normalize();
    return Array.from({ length: 41 }, (_, i) => {
      const k = (w * i) / 40;
      return c.clone().addScaledVector(u, r * Math.cos(k)).addScaledVector(side, r * Math.sin(k)).toArray() as P3;
    });
  }, { at: 0.5, color: "orange", ...o, label }, undefined, () => pt(corner));
}
/** The grid of space, moved by a matrix. */
export function space(m: Live<M>, o: Any) {
  const at = (p: P3): P3 => {
    const a = (typeof m === "function" ? m() : m) as M;
    const q = pt(apply(a, p));
    const k = Math.max(0, Math.min(1, num(grid.o.amount, 1)));
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  };
  /** Does it do anything with the height? Not every matrix in space does. */
  const deep = () => ((typeof m === "function" ? m() : m) as M)?.length === 3;
  const back = (p: P3): P3 | null => {
    const o0 = vec(at([0, 0, 0]));
    const e = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as P3[]).map((x) => vec(at(x)).sub(o0));
    const w = new THREE.Matrix4().makeBasis(e[0], e[1], e[2]);
    if (Math.abs(w.determinant()) < 1e-6) return null;
    return vec(p).sub(o0).applyMatrix4(w.invert()).toArray() as P3;
  };
  const grid: Path = new Path(
    () => [],
    { color: "blue", opacity: 0.55, width: 0.6, ...o },
    () => {
      const step = num(o.step, S.flat ? 1 : niceStep(S.size / 4));
      const n = Math.max(1, Math.round(num(o.size, S.size) / step));
      const e = n * step;
      const out: number[] = [];
      const go = (a: P3, b: P3) => out.push(...at(a), ...at(b));
      for (let i = -n; i <= n; i++) {
        const k = i * step;
        go([k, -e, 0], [k, e, 0]);
        go([-e, k, 0], [e, k, 0]);
        if (!S.flat && o.cube && o.cube !== "edges") for (let j = -n; j <= n; j += n) go([k, j * step, -e], [k, j * step, e]), go([j * step, k, -e], [j * step, k, e]);
      }
      // in space, the edges of a block of it show how much it leans and how high it goes
      if (!S.flat && o.cube !== false && (o.cube || deep())) {
        const h = Math.max(1, Math.floor(n / 2.5)) * step;
        const c: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
        c.forEach(([x, y], i) => {
          const [u, v] = c[(i + 1) % 4];
          go([x, y, 0], [x, y, h]);
          go([x, y, h], [u, v, h]);
        });
        for (let k = -h + step; k < h - step / 2; k += step) go([k, -h, h], [k, h, h]), go([-h, k, h], [h, k, h]);
      }
      return out;
    },
  );
  grid.moves = { at, back };
  // what stands in space goes with it
  const list = (x: unknown): Thing[] => (x instanceof Thing ? [x] : Array.isArray(x) ? x.flatMap(list) : x && typeof x === "object" && "list" in x ? list((x as { list: unknown }).list) : []);
  list(o.carry).forEach((t) => (t.carrier = grid.moves));
  return grid;
}
/** Little arrows that show a field: electric, magnetic, wind, slopes. */
export class Field extends Shape {
  shafts: THREE.InstancedMesh;
  heads: THREE.InstancedMesh;
  spots: P3[];
  constructor(public f: (x: number, y: number, z: number, t: number) => Pt, o: Any) {
    super(o);
    timed(f as never, 3);
    const n = Math.min(40, num(o.n, S.flat ? 15 : 7));
    const line = (r: unknown, d: [number, number], axis: number) => {
      const k = Array.isArray(o.n) ? Math.max(1, Math.min(40, Number(o.n[axis] ?? 1))) : n;
      const [a, b] = Array.isArray(r) ? [Number(r[0]), Number(r[1])] : typeof r === "number" ? [r, r] : d;
      return a === b || k < 2 ? [(a + b) / 2] : Array.from({ length: k }, (_, i) => a + ((b - a) * i) / (k - 1));
    };
    const s = S.size * 0.9;
    const xs = line(o.x, S.flat ? S.box.x : [-s, s], 0);
    const ys = line(o.y, S.flat ? S.box.y : [-s, s], 1);
    const zs = line(o.z, S.flat ? [0, 0] : [-s, s], 2);
    this.spots = xs.flatMap((x) => ys.flatMap((y) => zs.map((z) => [x, y, z] as P3)));
    if (this.spots.length > 4000) throw new SimError(`This field has ${this.spots.length} arrows; keep it under 4000 (use a smaller n).`);
    // in space the arrows stand before each other, so they are thin and let the rest through
    const see = num(o.opacity, S.flat ? 1 : 0.6);
    const extra = see < 1 ? { transparent: true, opacity: see, depthWrite: false } : {};
    const mat = () => (S.flat ? new THREE.MeshBasicMaterial(extra) : solid(extra));
    this.shafts = new THREE.InstancedMesh(TUBE, mat(), this.spots.length);
    this.heads = new THREE.InstancedMesh(CONE, mat(), this.spots.length);
    this.shafts.frustumCulled = this.heads.frustumCulled = false;
    this.root.add(this.shafts, this.heads);
  }
  now: number[] = [];
  mark() {
    return few(this.now);
  }
  draw() {
    const k2 = round();
    const v = this.spots.map((p) => vec(pt(this.f(p[0], p[1], p[2], S.t), "field")));
    this.now = v.flatMap((x) => x.toArray());
    const top = num(this.o.max) || Math.max(1e-12, ...v.map((x) => x.length()).filter(Number.isFinite).sort((a, b) => a - b).slice(0, Math.ceil(v.length * 0.95)));
    const gap = this.spots.length > 1 ? Math.max(1e-9, Math.min(...[0, 1, 2].map((k) => [...new Set(this.spots.map((p) => p[k]))]).flatMap((l, i) => (l.length > 1 ? [Math.abs(l[1] - l[0]) / (i === 1 ? k2 : 1)] : [])))) : S.size / 5;
    const squash = new THREE.Matrix4().makeScale(1, k2, 1); // arrows are made for equal scales, then fitted to these
    const own = this.o.color !== undefined ? new THREE.Color(this.tint) : null;
    const [m, q, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Color()];
    const r = S.flat ? Math.min(gap * 0.05, 0.012 * S.size) : Math.min(gap * 0.022, 0.007 * S.size);
    v.forEach((w, i) => {
      const len = w.length();
      const k = Math.min(1, len / top);
      const l = Number.isFinite(len) && len > 0 ? gap * 0.86 * (0.25 + 0.75 * k) * this.grown : 0;
      const d = l ? new THREE.Vector3(w.x, w.y / k2, w.z).normalize() : UP.clone();
      if (l) q.setFromUnitVectors(UP, d);
      const p = vec(this.spots[i]);
      p.y /= k2;
      const hl = l * 0.38;
      m.compose(p.clone().addScaledVector(d, -hl / 2), q, new THREE.Vector3(l ? r : 0, l - hl, l ? r : 0));
      this.shafts.setMatrixAt(i, m.premultiply(squash));
      m.compose(p.clone().addScaledVector(d, l / 2 - hl / 2), q, new THREE.Vector3(l ? r * 2.6 : 0, hl, l ? r * 2.6 : 0));
      this.heads.setMatrixAt(i, m.premultiply(squash));
      c.copy(own ?? c.setHSL(0.6 - 0.55 * k, 0.75, S.look.dark ? 0.6 : 0.48));
      this.shafts.setColorAt(i, c);
      this.heads.setColorAt(i, c);
    });
    for (const x of [this.shafts, this.heads]) {
      x.instanceMatrix.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    }
  }
}
/** The path something leaves behind. */
export function trail(target: Pt, o: Any) {
  S.alive = true;
  let seen: { p: P3; t: number }[] = [];
  const keep = num(o.seconds, 6);
  S.ticks.push(() => {
    const p = pt(target);
    const last = seen[seen.length - 1];
    if (!good(p) || (last && Math.hypot(p[0] - last.p[0], p[1] - last.p[1], p[2] - last.p[2]) < S.size * 0.002)) {
      if (last) last.t = S.t;
      return;
    }
    seen.push({ p, t: S.t });
    if (seen.length > 3000) seen = seen.slice(500);
  });
  return new Path(() => {
    seen = seen.filter((x) => S.t - x.t <= keep);
    return seen.map((x) => x.p);
  }, { width: 0.8, opacity: 0.85, ...o });
}
/** Beads that move along a path, for currents and flows. */
export class Flow extends Shape {
  beads: THREE.InstancedMesh;
  at = 0;
  constructor(public path: () => P3[], public pace: Live<number>, o: Any) {
    super({ color: "yellow", ...o });
    this.kind = "beads";
    S.alive = true;
    this.beads = new THREE.InstancedMesh(S.flat ? DISC : BALL, new THREE.MeshBasicMaterial(), 400);
    this.beads.frustumCulled = false;
    this.root.add(this.beads);
    S.ticks.push((dt) => {
      // measured in real seconds, so slowed-down scenes still show the beads moving
      this.at += num(this.pace) * dt * S.slow;
    });
  }
  mark() {
    return [...(this.path()[0] ?? [0, 0, 0]), this.at];
  }
  draw() {
    const p = this.path();
    const l: number[] = [0];
    for (let i = 1; i < p.length; i++) l.push(l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]));
    const all = l[l.length - 1];
    const gap = num(this.o.gap, 0.09 * S.size);
    const n = Math.min(400, Math.max(1, Math.round(all / gap)));
    const each = all / n;
    const r = num(this.o.radius, 0.016 * S.size) * this.grown;
    const m = new THREE.Matrix4();
    const first = (((this.at / gap) % 1) + 1) % 1;
    let k = 1;
    for (let i = 0; i < n; i++) {
      const d = (i + first) * each;
      while (k < l.length - 1 && l[k] < d) k++;
      const u = l[k] > l[k - 1] ? (d - l[k - 1]) / (l[k] - l[k - 1]) : 0;
      const [a, b] = [p[k - 1], p[k]];
      m.makeScale(r, r * round(), r).setPosition(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u + (S.flat ? 0.02 : 0));
      this.beads.setMatrixAt(i, m);
    }
    this.beads.count = all > 0 ? n : 0;
    this.beads.instanceMatrix.needsUpdate = true;
    (this.beads.material as THREE.MeshBasicMaterial).color.set(this.tint);
  }
}
class Floor extends Shape {
  slab: THREE.Mesh;
  constructor(o: Any) {
    super({ color: "grey", ...o });
    this.slab = mesh(S.flat ? new THREE.PlaneGeometry(1, 1) : CUBE, true, { roughness: 0.95 });
    this.slab.castShadow = false;
    this.root.add(this.slab);
  }
  draw() {
    const h = num(this.o.height ?? this.o.z ?? this.o.y, 0);
    const s = num(this.o.size, 4 * S.size);
    if (S.flat) {
      const big = 20 * Math.max(S.box.x[1] - S.box.x[0], S.box.y[1] - S.box.y[0]);
      this.slab.position.set((S.box.x[0] + S.box.x[1]) / 2, h - big / 2, -30);
      this.slab.scale.set(big, big, 1);
    } else {
      this.slab.position.set(S.target[0], S.target[1], h - 0.012 * S.size);
      this.slab.scale.set(s, s, 0.02 * S.size);
    }
    const c = new THREE.Color(this.tint).lerp(new THREE.Color(S.look.bg), 0.68);
    paint(this.slab, `#${c.getHexString()}`, this.clear);
  }
}
export const ground = (o: Any) => new Floor(o);
export function label(text: Live<unknown>, at: Pt, o: Any) {
  // the two are easily swapped, and a place may come as { at: [1, 2] }
  if (Array.isArray(text) && !Array.isArray(at)) [text, at] = [at, text as Pt];
  if (at && typeof at === "object" && !Array.isArray(at) && !(at instanceof Thing) && "at" in at) (o = { ...(at as Any), ...o }), (at = o.at as Pt);
  const t = new Point(at, { size: 0, color: "ink", ...o, label: undefined });
  t.ball.scale.setScalar(0);
  t.draw = () => void (t.ball.visible = false);
  t.tags.push(new Label(text, () => t.value, { color: () => t.tint, owner: t, dy: num(o.dy, 0), dx: num(o.dx, 0), cls: o.big ? "big" : "", free: "middle" }));
  return t;
}
const PLACES = ["top left", "top", "top right", "left", "middle", "right", "bottom left", "bottom", "bottom right"];
/** Words and formulas written on the picture itself, at a side of it: they stay there when the camera moves. */
export class Writing extends Shape {
  el = document.createElement("div");
  shown = "";
  constructor(public text: Live<unknown>, o: Any) {
    super({ color: "ink", ...o, label: undefined });
    this.kind = "writing";
    const said = String(o.at ?? "top right").toLowerCase().replace(/[-_]+/g, " ").replace("center", "middle").replace(/^(right|left) (top|bottom)$/, "$2 $1");
    const at = PLACES.includes(said) ? said : "top right";
    if (at !== said) warn(`write() can stand at ${PLACES.map((p) => `"${p}"`).join(", ")}. For a place in the drawing use label(text, [x, y]).`);
    const id = `at-${at.replace(" ", "-")}`;
    let zone = document.getElementById(id);
    if (!zone) {
      zone = document.createElement("div");
      zone.id = id;
      zone.className = "zone";
      document.getElementById("over")!.append(zone);
    }
    this.el.className = "written";
    zone.append(this.el);
  }
  mark() {
    return [0, 0, 0];
  }
  skin() {
    return `${super.skin()} ${typeof this.text === "function" ? (this.text as () => unknown)() : this.text}`;
  }
  draw() {
    const text = String(typeof this.text === "function" ? (this.text as () => unknown)() : (this.text ?? ""));
    if (text !== this.shown || this.el.style.display === "none") remeasure();
    if (text !== this.shown) this.el.innerHTML = rich((this.shown = text));
    const s = this.el.style;
    s.display = "";
    s.color = this.tint;
    s.fontSize = `${num(this.o.size, 1) > 4 ? Math.min(44, num(this.o.size)) : 21 * num(this.o.size, 1)}px`;
    s.transform = this.flash > 0 ? `scale(${1 + 0.09 * this.pulse})` : "";
    // it is written from left to right, and goes out all at once
    s.clipPath = this.grown < 1 && !this.waiting ? `inset(-4px ${100 - 100 * this.grown}% -4px -4px)` : "";
    s.opacity = this.waiting ? String(this.grow) : String(num(this.o.opacity, 1));
  }
  away() {
    this.el.style.display = "none";
  }
  remove() {
    this.el.remove();
    super.remove();
  }
}
/** Several things that show and hide together. */
export function group(list: Thing[]) {
  const real = list.flat().filter((x): x is Thing => x instanceof Thing);
  return {
    list: real,
    hide: () => (real.forEach((t) => t.hide()), undefined),
    show: () => (real.forEach((t) => t.show()), undefined),
    remove: () => real.forEach((t) => t.remove()),
  };
}
/** Any three.js object, for what isn't here. */
export function add(object: THREE.Object3D) {
  if (!object || !(object as THREE.Object3D).isObject3D) {
    warn("add() takes a three.js object, like add(new THREE.Mesh(...)).");
    throw new SimError("add() takes a three.js object, like add(new THREE.Mesh(...)).");
  }
  class Own extends Thing {
    get value() {
      return object.position.toArray() as P3;
    }
    draw() {}
  }
  const t = new Own();
  t.root.add(object);
  return t;
}
