import { S, Thing, pt, type Live, type P3, type Pt } from "./stage";
import * as T from "./things";
import type { M } from "./maths";

/** The names a script uses. They forgive a missing options object and a few other habits. */
export type { Common } from "./things";
export { Solid, add, group, ground, plane, sizes, trail } from "./things";

type Any = Record<string, unknown>;
/** Other names people give the same option. */
const SAME: Record<string, string> = { colour: "color", stroke: "color", fill: "color", name: "label", text: "label", thickness: "width", lineWidth: "width", strokeWidth: "width", linewidth: "width", alpha: "opacity", start: "from", origin: "from", tail: "from", end: "to", tip: "to", dash: "dashed", dashes: "dashed", draggable: "drag", rotation: "rotate" };
const own = (o: unknown): o is Any => !!o && typeof o === "object" && !Array.isArray(o) && !(o instanceof Thing);
const opts = (o: unknown): Any => {
  if (typeof o === "string") return { color: o };
  if (!own(o)) return {};
  const out: Any = { ...o };
  for (const [k, v] of Object.entries(SAME)) if (k in out && !(v in out)) out[v] = out[k];
  return out;
};
/** Something that stands for a place: a list, a thing that was drawn, a function. */
const place = (x: unknown): x is Pt => Array.isArray(x) || x instanceof Thing || typeof x === "function" || (own(x) && ("pos" in x || "value" in x || ("x" in x && "y" in x && !("color" in x))));
/** Numbers in a row, vector(2, 1), are one place. */
const joined = (l: unknown[]): unknown[] => {
  let n = 0;
  while (n < 3 && typeof l[n] === "number") n++;
  return n > 1 ? [l.slice(0, n), ...l.slice(n)] : l;
};
const between = (a: Pt, b: Pt) => {
  const live = [a, b].some((p) => !Array.isArray(p));
  const go = (): P3 => {
    const [p, q] = [a, b].map((x) => (x instanceof T.Vector ? x.tip : pt(x)));
    return [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  };
  return live ? go : go();
};

export function vector(...l: unknown[]) {
  const [v, a, b] = joined(l);
  // from one point to another: arrow([0, 0], [2, 1], options)
  if (place(a)) return new T.Vector(between(v as Pt, a), { ...opts(b), from: v });
  const o = opts(own(v) && !place(v) ? v : a);
  if (o.to !== undefined && place(o.to)) return new T.Vector(between((o.from ?? (place(v) ? v : [0, 0, 0])) as Pt, o.to), { from: place(v) ? v : undefined, ...o });
  return new T.Vector((place(v) ? v : (o.vector ?? o.components ?? o.direction ?? o.v ?? v)) as Pt, o);
}
export function point(...l: unknown[]) {
  const [p, o] = joined(l);
  const q = opts(own(p) && !place(p) ? p : o);
  return new T.Point((place(p) ? p : (q.at ?? q.position ?? p)) as Pt, q);
}
export function line(points: Live<Pt[]>, a?: unknown, b?: unknown) {
  // line(a, b, options) is accepted too
  if (Array.isArray(points) && typeof (points as unknown[])[0] === "number" && a !== undefined) return T.line([points as Pt, a as Pt], opts(b));
  if (!Array.isArray(points) && a !== undefined && (Array.isArray(a) || typeof a === "function" || (a as { value?: unknown })?.value !== undefined)) return T.line([points as Pt, a as Pt], opts(b));
  if (own(points) && "from" in points && "to" in points) return T.line([points.from as Pt, points.to as Pt], opts(points));
  return T.line(points, opts(a));
}
/** { x: [0, 3] } or { domain: [0, 3] } for from and to. */
const span = (o: Any): Any => {
  const r = [o.x, o.domain, o.range, o.xRange].find((v) => Array.isArray(v) && v.length === 2) as unknown[] | undefined;
  return r && o.from === undefined && o.to === undefined ? { ...o, from: r[0], to: r[1] } : o;
};
export const curve = (f: (u: number, t: number) => Pt, o?: unknown) => T.curve(f, opts(o));
export const graph = (f: (x: number, t: number) => number, o?: unknown) => T.graph(f, span(opts(o)));
export const surface = (f: (x: number, y: number, t: number) => number, o?: unknown) => T.surface(f, opts(o));
export const area = (f: (x: number, t: number) => number, o?: unknown) => T.area(f, span(opts(o)));
export function polygon(p: Live<Pt[]>, ...l: unknown[]) {
  // polygon(a, b, c, options)
  if (Array.isArray(p) && typeof (p as unknown[])[0] === "number") return T.polygon([p as Pt, ...l.filter(Array.isArray)] as Pt[], opts(l.find((x) => !Array.isArray(x))));
  return T.polygon(p, opts(l[0]));
}
export const parallelogram = (u: Pt, v: Pt, o?: unknown) => T.parallelogram(u, v, opts(o));
export const parallelepiped = (u: Pt, v: Pt, w: Pt, o?: unknown) => T.parallelepiped(u, v, w, opts(o));
export const box = (c: Pt, size: Live<unknown>, o?: unknown) => (own(size) && !("value" in size) ? T.box(c, (size.size ?? 1) as Live<unknown>, opts(size)) : T.box(c, size, opts(o)));
/** The radius, also when it came among the options. */
const far = (r: unknown, o: unknown): Live<number> => (own(r) && !("value" in r) ? ((r.radius ?? r.r ?? 1) as Live<number>) : r === undefined && own(o) ? ((o.radius ?? 1) as Live<number>) : (r as Live<number>));
export const ball = (c: Pt, r: Live<number>, o?: unknown) => T.ball(c, far(r, o), opts(own(r) && !("value" in r) ? r : o));
export const cylinder = (a: Pt, b: Pt, r: Live<number>, o?: unknown) => T.cylinder(a, b, r, opts(o));
export const cone = (a: Pt, b: Pt, r: Live<number>, o?: unknown) => T.cone(a, b, r, opts(o));
export const spring = (a: Pt, b: Pt, o?: unknown) => T.spring(a, b, opts(o));
export const circle = (c: Pt, r: Live<number>, o?: unknown) => T.circle(c, far(r, o), opts(own(r) && !("value" in r) ? r : o));
export const angle = (c: Pt, a: Pt, b: Pt, o?: unknown) => T.angle(c, a, b, opts(o));
export const space = (m: Live<M>, o?: unknown) => T.space(m, opts(o));
export const field = (f: (x: number, y: number, z: number, t: number) => Pt, o?: unknown) => new T.Field(f, opts(o));
export const flow = (path: Live<Pt[]>, pace: Live<number>, o?: unknown) =>
  new T.Flow(() => ((typeof path === "function" ? path() : path) as unknown[]).map((p) => toP(p)), pace, opts(o));
export const write = (text: Live<unknown>, o?: unknown) => new T.Writing(text, typeof o === "string" ? { at: o } : opts(o));
export const label = (text: Live<unknown>, at: Pt, o?: unknown) => T.label(text, at, opts(o));
const toP = (p: unknown): P3 => pt(p);
void S;

/** Part of a circle, from one angle to another: in degrees, or in radians when they are small. */
export function arc(c: Pt, r: Live<number>, a0: Live<number>, a1: Live<number>, o?: unknown) {
  const n = (x: Live<number>) => Number(typeof x === "function" ? x() : x);
  const live = typeof a0 === "function" || typeof a1 === "function";
  const k = !live && Math.max(Math.abs(n(a0)), Math.abs(n(a1))) > 2 * Math.PI + 0.01 ? Math.PI / 180 : 1;
  return T.line(() => {
    const m = pt(c);
    return Array.from({ length: 61 }, (_, i) => {
      const w = (n(a0) + ((n(a1) - n(a0)) * i) / 60) * k;
      return [m[0] + n(r) * Math.cos(w), m[1] + n(r) * Math.sin(w), m[2]] as P3;
    });
  }, { at: 0.5, ...opts(o) });
}
