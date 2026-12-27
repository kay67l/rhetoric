import { S, type Live, type P3, type Pt } from "./stage";
import * as T from "./things";
import type { M } from "./maths";

/** The names a script uses. They forgive a missing options object and a few other habits. */
export type { Common } from "./things";
export { Solid, add, group, ground, plane, sizes, trail } from "./things";

type Any = Record<string, unknown>;
const opts = (o: unknown): Any => (o && typeof o === "object" && !Array.isArray(o) ? (o as Any) : typeof o === "string" ? { color: o } : {});

export const vector = (v: Pt, o?: unknown) => new T.Vector(v, opts(o));
export const point = (p: Pt, o?: unknown) => new T.Point(p, opts(o));
export function line(points: Live<Pt[]>, a?: unknown, b?: unknown) {
  // line(a, b, options) is accepted too
  if (Array.isArray(points) && typeof (points as unknown[])[0] === "number" && a !== undefined) return T.line([points as Pt, a as Pt], opts(b));
  if (!Array.isArray(points) && a !== undefined && (Array.isArray(a) || typeof a === "function" || (a as { value?: unknown })?.value !== undefined)) return T.line([points as Pt, a as Pt], opts(b));
  return T.line(points, opts(a));
}
export const curve = (f: (u: number, t: number) => Pt, o?: unknown) => T.curve(f, opts(o));
export const graph = (f: (x: number, t: number) => number, o?: unknown) => T.graph(f, opts(o));
export const surface = (f: (x: number, y: number, t: number) => number, o?: unknown) => T.surface(f, opts(o));
export const area = (f: (x: number, t: number) => number, o?: unknown) => T.area(f, opts(o));
export const polygon = (p: Live<Pt[]>, o?: unknown) => T.polygon(p, opts(o));
export const parallelogram = (u: Pt, v: Pt, o?: unknown) => T.parallelogram(u, v, opts(o));
export const parallelepiped = (u: Pt, v: Pt, w: Pt, o?: unknown) => T.parallelepiped(u, v, w, opts(o));
export const box = (c: Pt, size: Live<unknown>, o?: unknown) => T.box(c, size, opts(o));
export const ball = (c: Pt, r: Live<number>, o?: unknown) => T.ball(c, r, opts(o));
export const cylinder = (a: Pt, b: Pt, r: Live<number>, o?: unknown) => T.cylinder(a, b, r, opts(o));
export const cone = (a: Pt, b: Pt, r: Live<number>, o?: unknown) => T.cone(a, b, r, opts(o));
export const spring = (a: Pt, b: Pt, o?: unknown) => T.spring(a, b, opts(o));
export const circle = (c: Pt, r: Live<number>, o?: unknown) => T.circle(c, r, opts(o));
export const angle = (c: Pt, a: Pt, b: Pt, o?: unknown) => T.angle(c, a, b, opts(o));
export const space = (m: Live<M>, o?: unknown) => T.space(m, opts(o));
export const field = (f: (x: number, y: number, z: number, t: number) => Pt, o?: unknown) => new T.Field(f, opts(o));
export const flow = (path: Live<Pt[]>, pace: Live<number>, o?: unknown) =>
  new T.Flow(() => ((typeof path === "function" ? path() : path) as unknown[]).map((p) => toP(p)), pace, opts(o));
export const write = (text: Live<unknown>, o?: unknown) => new T.Writing(text, typeof o === "string" ? { at: o } : opts(o));
export const label = (text: Live<unknown>, at: Pt, o?: unknown) => T.label(text, at, opts(o));
import { pt } from "./stage";
const toP = (p: unknown): P3 => pt(p);
void S;
