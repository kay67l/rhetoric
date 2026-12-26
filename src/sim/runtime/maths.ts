import { SimError, Thing, pt, type P3 } from "./stage";

/** Sums the scripts need all the time, so that nobody has to write them again (and wrongly). */

export type M = number[][];
const open = (v: unknown): unknown => {
  const a = typeof v === "function" ? (v as () => unknown)() : v;
  if (a instanceof Thing) return a.value;
  if (a && typeof a === "object" && !Array.isArray(a) && "value" in a) return (a as { value: unknown }).value;
  return a;
};
export function matrixOf(m: unknown): M {
  const a = open(m);
  if (!Array.isArray(a) || !Array.isArray(a[0])) throw new SimError(`A matrix is a list of rows, like [[1, 2], [3, 4]], but this is ${JSON.stringify(a)}.`);
  return (a as unknown[][]).map((r) => r.map(Number));
}
const listOf = (v: unknown): number[] => {
  const a = open(v);
  if (Array.isArray(a)) return a.map(Number);
  return pt(a);
};
const isMatrix = (v: unknown) => Array.isArray(v) && Array.isArray(v[0]);

/** A matrix times a vector of any length. */
export function apply(m: unknown, v: unknown): number[] {
  const a = matrixOf(m);
  const x = listOf(v);
  const out = a.map((r) => r.reduce((s, k, i) => s + k * (x[i] ?? 0), 0));
  if (a.length === 2 && a[0].length === 2 && x.length > 2) out.push(x[2]); // a 2×2 matrix leaves z alone
  return out;
}
export function mul(a: unknown, b: unknown): number | number[] | M {
  const [p, q] = [open(a), open(b)];
  if (typeof p === "number" && typeof q === "number") return p * q;
  if (isMatrix(p) && isMatrix(q)) {
    const [x, y] = [matrixOf(p), matrixOf(q)];
    if (x[0].length !== y.length) throw new SimError(`These matrices can't be multiplied: ${x.length}×${x[0].length} times ${y.length}×${y[0].length}.`);
    return x.map((r) => y[0].map((_, j) => r.reduce((s, k, i) => s + k * y[i][j], 0)));
  }
  if (isMatrix(p) && Array.isArray(q)) return apply(p, q);
  if (Array.isArray(p) && !Array.isArray(q)) return scale(p, Number(q));
  if (Array.isArray(q) && !Array.isArray(p)) return scale(q, Number(p));
  if (Array.isArray(p) && Array.isArray(q)) throw new SimError("mul() multiplies a matrix by a vector or a matrix. For two vectors use dot() or cross().");
  return Number(p) * Number(q);
}
const each = (a: unknown, b: unknown, f: (x: number, y: number) => number): number[] => {
  const [p, q] = [listOf(a), listOf(b)];
  return Array.from({ length: Math.max(p.length, q.length) }, (_, i) => f(p[i] ?? 0, q[i] ?? 0));
};
export const add = (...l: unknown[]): number[] => l.slice(1).reduce<number[]>((s, v) => each(s, v, (x, y) => x + y), listOf(l[0]));
export const sub = (a: unknown, b: unknown) => each(a, b, (x, y) => x - y);
export function scale(v: unknown, k: unknown): number[] | M {
  const a = open(v);
  const n = Number(open(k));
  return isMatrix(a) ? matrixOf(a).map((r) => r.map((x) => x * n)) : listOf(a).map((x) => x * n);
}
export const dot = (a: unknown, b: unknown) => each(a, b, (x, y) => x * y).reduce((s, x) => s + x, 0);
export function cross(a: unknown, b: unknown): P3 {
  const [u, v] = [pt(open(a)), pt(open(b))];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}
export const len = (v: unknown) => Math.hypot(...listOf(v));
export const unit = (v: unknown) => {
  const l = len(v);
  return (l ? scale(v, 1 / l) : listOf(v)) as number[];
};
export function lerp(a: unknown, b: unknown, p: unknown): number | number[] | M {
  const [x, y, k] = [open(a), open(b), Number(open(p))];
  if (isMatrix(x)) return matrixOf(x).map((r, i) => r.map((n, j) => n + (matrixOf(y)[i][j] - n) * k));
  if (Array.isArray(x)) return each(x, y, (m, n) => m + (n - m) * k);
  return Number(x) + (Number(y) - Number(x)) * k;
}
export function det(m: unknown): number {
  const a = matrixOf(m).map((r) => [...r]);
  let d = 1;
  for (let i = 0; i < a.length; i++) {
    let p = i;
    for (let r = i + 1; r < a.length; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    if (Math.abs(a[p][i]) < 1e-14) return 0;
    if (p !== i) [a[p], a[i]] = [a[i], a[p]], (d = -d);
    d *= a[i][i];
    for (let r = i + 1; r < a.length; r++) for (let c = a.length - 1; c >= i; c--) a[r][c] -= (a[r][i] / a[i][i]) * a[i][c];
  }
  return d;
}
/** The inverse, or null when there is none. */
export function inverse(m: unknown): M | null {
  const a = matrixOf(m);
  const n = a.length;
  const w = a.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(w[r][i]) > Math.abs(w[p][i])) p = r;
    if (Math.abs(w[p][i]) < 1e-12) return null;
    [w[p], w[i]] = [w[i], w[p]];
    const k = w[i][i];
    w[i] = w[i].map((x) => x / k);
    for (let r = 0; r < n; r++) if (r !== i) {
      const f = w[r][i];
      w[r] = w[r].map((x, c) => x - f * w[i][c]);
    }
  }
  return w.map((r) => r.slice(n));
}
export const transpose = (m: unknown): M => {
  const a = matrixOf(m);
  return a[0].map((_, j) => a.map((r) => r[j]));
};
export const identity = (n = 3): M => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));

/** Real eigenvalues, largest first, each with a direction of length 1. For 2×2 and 3×3. */
export function eigen(m: unknown): { value: number; vector: number[] }[] {
  const a = matrixOf(m);
  const n = a.length;
  let roots: number[];
  if (n === 2) {
    const h = (a[0][0] + a[1][1]) / 2;
    const d = h * h - det(a);
    if (d < -1e-12) return [];
    const r = Math.sqrt(Math.max(0, d));
    roots = r < 1e-9 ? [h] : [h + r, h - r];
  } else {
    // x³ - tr x² + c x - det = 0
    const tr = a[0][0] + a[1][1] + a[2][2];
    const c = a[0][0] * a[1][1] - a[0][1] * a[1][0] + a[0][0] * a[2][2] - a[0][2] * a[2][0] + a[1][1] * a[2][2] - a[1][2] * a[2][1];
    const d = det(a);
    const [p, q] = [c - (tr * tr) / 3, (-2 * tr ** 3) / 27 + (tr * c) / 3 - d];
    const disc = (q * q) / 4 + p ** 3 / 27;
    if (Math.abs(p) < 1e-10 && Math.abs(q) < 1e-10) roots = [tr / 3];
    else if (disc > 1e-10) {
      const s = Math.sqrt(disc);
      roots = [Math.cbrt(-q / 2 + s) + Math.cbrt(-q / 2 - s) + tr / 3];
    } else {
      const r = 2 * Math.sqrt(Math.max(0, -p / 3));
      const w = Math.acos(Math.max(-1, Math.min(1, (3 * q) / (p * r || 1)))) / 3;
      roots = [0, 1, 2].map((k) => r * Math.cos(w - (2 * Math.PI * k) / 3) + tr / 3);
    }
    roots = roots.sort((x, y) => y - x).filter((x, i, l) => !i || Math.abs(x - l[i - 1]) > 1e-6);
  }
  return roots.flatMap((value) => space0(a.map((r, i) => r.map((x, j) => x - (i === j ? value : 0)))).map((vector) => ({ value, vector })));
}
/** Directions a (singular) matrix sends to zero. */
function space0(a: M): number[][] {
  const n = a.length;
  const w = a.map((r) => [...r]);
  const big = Math.max(1e-9, ...a.flat().map(Math.abs));
  const lead: number[] = [];
  let r = 0;
  for (let c = 0; c < n && r < n; c++) {
    let p = r;
    for (let i = r + 1; i < n; i++) if (Math.abs(w[i][c]) > Math.abs(w[p][c])) p = i;
    if (Math.abs(w[p][c]) < 1e-6 * big) continue;
    [w[p], w[r]] = [w[r], w[p]];
    const k = w[r][c];
    w[r] = w[r].map((x) => x / k);
    for (let i = 0; i < n; i++) if (i !== r) {
      const f = w[i][c];
      w[i] = w[i].map((x, j) => x - f * w[r][j]);
    }
    lead.push(c);
    r++;
  }
  return Array.from({ length: n }, (_, c) => c).filter((c) => !lead.includes(c)).map((free) => {
    const v = Array.from({ length: n }, () => 0);
    v[free] = 1;
    lead.forEach((c, i) => (v[c] = -w[i][free]));
    const u = unit(v);
    return u[u.findIndex((x) => Math.abs(x) > 1e-9)] < 0 ? u.map((x) => -x) : u;
  });
}

export const degrees = (r: unknown) => (Number(open(r)) * 180) / Math.PI;
export const radians = (d: unknown) => (Number(open(d)) * Math.PI) / 180;
export const clamp = (x: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(open(x))));

/** Turn by degrees. In the plane a 2×2 matrix; about an axis ("x", "y", "z" or a vector) a 3×3 one. */
export function rotation(deg: unknown, axis?: unknown): M {
  const w = radians(deg);
  const [c, s] = [Math.cos(w), Math.sin(w)];
  if (axis === undefined) return [[c, -s], [s, c]];
  const u = unit(axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : axis === "z" ? [0, 0, 1] : axis);
  const [x, y, z] = u;
  const k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

/** A number as people write it: three figures, no 0.30000000000000004. */
export function fmt(n: unknown, digits = 3): string {
  const v = open(n);
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (isMatrix(v) && (v as unknown[][]).every((r) => r.length === 1)) return fmt((v as unknown[][]).map((r) => r[0]), digits);
  if (isMatrix(v)) return (v as unknown[][]).map((r) => `[${r.map((x) => fmt(x, digits)).join(", ")}]`).join(" ");
  if (Array.isArray(v)) return `(${v.map((x) => fmt(x, digits)).join(", ")})`;
  const x = Number(v);
  if (!Number.isFinite(x)) return x === Infinity ? "∞" : x === -Infinity ? "−∞" : "–";
  if (Math.abs(x) < 1e-9) return "0";
  if (Math.abs(x) >= 1e6 || Math.abs(x) < 1e-3) {
    const e = Math.floor(Math.log10(Math.abs(x)));
    return `${fmt(x / 10 ** e, digits)}×10${String(e).replace(/[-\d]/g, (c) => "⁻⁰¹²³⁴⁵⁶⁷⁸⁹"["-0123456789".indexOf(c)])}`;
  }
  const whole = Math.max(0, digits - 1 - Math.floor(Math.log10(Math.abs(x))));
  return String(+x.toFixed(whole)).replace("-", "−");
}
/** LaTeX for a number, a vector (as a column) or a matrix. */
export function tex(v: unknown, digits = 3): string {
  const a = open(v);
  const n = (x: unknown) => fmt(x, digits).replace("−", "-").replace(/×10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, (_, e: string) => `\\times 10^{${e.replace(/./g, (c) => "-0123456789"["⁻⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c)])}}`);
  if (isMatrix(a)) return `\\begin{pmatrix}${(a as unknown[][]).map((r) => r.map(n).join(" & ")).join(" \\\\ ")}\\end{pmatrix}`;
  if (Array.isArray(a)) return `\\begin{pmatrix}${a.map(n).join(" \\\\ ")}\\end{pmatrix}`;
  return n(a);
}
