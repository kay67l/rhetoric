import { useMemo, useRef, useState } from "react";
import { all, create, type Matrix } from "mathjs";
import { Calculator } from "lucide-react";

/** A scientific calculator in the style of a school calculator, plus solver,
 *  calculus, matrix, statistics and conversion tabs. All maths is local (mathjs). */

const math = create(all, { number: "number" });
const KEY = "rhetoric.sci";

type Angle = "DEG" | "RAD";
type Tab = "calc" | "solve" | "calculus" | "matrix" | "stats" | "convert";

interface Saved {
  angle: Angle;
  mem: number;
  hist: { q: string; a: string; err?: boolean }[];
}
const load = (): Saved => ({ angle: "DEG", mem: 0, hist: [], ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });
const persist = (s: Saved) => localStorage.setItem(KEY, JSON.stringify(s));

/** Functions that depend on DEG/RAD, plus a few engineering helpers. */
function angleScope(angle: Angle) {
  const k = angle === "DEG" ? Math.PI / 180 : 1;
  const m = math as unknown as Record<string, (v: unknown) => unknown>;
  const wrap = (name: string, f: (x: number) => number) => (x: unknown) => (typeof x === "number" ? f(x * k) : m[name](x));
  const inv = (f: (x: number) => number) => (x: number) => f(x) / k;
  return {
    sin: wrap("sin", Math.sin),
    cos: wrap("cos", Math.cos),
    tan: wrap("tan", Math.tan),
    asin: inv(Math.asin),
    acos: inv(Math.acos),
    atan: inv(Math.atan),
    atan2: (y: number, x: number) => Math.atan2(y, x) / k,
    // parallel resistors / impedances: par(2k, 3k)
    par: (...xs: unknown[]) => math.divide(1, xs.map((x) => math.divide(1, x as number) as number).reduce((a, b) => math.add(a, b) as number)),
    // polar to complex: pol(10, 30) = 10∠30
    pol: (r: number, th: number) => math.complex({ r, phi: th * k }),
    nCr: (n: number, r: number) => math.combinations(n, r),
    nPr: (n: number, r: number) => math.permutations(n, r),
    root: (x: number, n: number) => math.nthRoot(x, n),
  };
}

function fmt(r: unknown, angle: Angle): string {
  if (r === undefined) return "";
  if (typeof r === "function") return "function defined";
  if (typeof r === "number") return math.format(r, { precision: 12, lowerExp: -9, upperExp: 12 });
  if (r && typeof r === "object" && "re" in r && "im" in r) {
    const c = r as { re: number; im: number };
    const mag = Math.hypot(c.re, c.im);
    const ph = Math.atan2(c.im, c.re) * (angle === "DEG" ? 180 / Math.PI : 1);
    return `${math.format(r, { precision: 10 })}   (${math.format(mag, { precision: 8 })} ∠ ${math.format(ph, { precision: 8 })}${angle === "DEG" ? "°" : " rad"})`;
  }
  return math.format(r, { precision: 12 });
}

/* ---------- keypad ---------- */

interface Key {
  l: string; // label
  i?: string; // insert
  s?: string; // shifted insert
  sl?: string; // shifted label
  a?: string; // action
  c?: string; // class
}

const KEYS: Key[][] = [
  [{ l: "SHIFT", a: "shift", c: "fn" }, { l: "DEG", a: "angle", c: "fn" }, { l: "(", i: "(" }, { l: ")", i: ")" }, { l: "DEL", a: "del", c: "warn" }, { l: "AC", a: "ac", c: "warn" }],
  [{ l: "sin", i: "sin(", sl: "sin⁻¹", s: "asin(" }, { l: "cos", i: "cos(", sl: "cos⁻¹", s: "acos(" }, { l: "tan", i: "tan(", sl: "tan⁻¹", s: "atan(" }, { l: "ln", i: "log(", sl: "eˣ", s: "e^(" }, { l: "log", i: "log10(", sl: "10ˣ", s: "10^(" }, { l: "logₙ", i: "log(x, b)", s: "log2(", sl: "log₂" }],
  [{ l: "x²", i: "^2", sl: "x³", s: "^3" }, { l: "xʸ", i: "^(", sl: "ʸ√x", s: "root(" }, { l: "√", i: "sqrt(", sl: "∛", s: "cbrt(" }, { l: "x⁻¹", i: "^-1", sl: "|x|", s: "abs(" }, { l: "x!", i: "!", sl: "%", s: "%" }, { l: "hyp", i: "sinh(", sl: "cosh", s: "cosh(" }],
  [{ l: "π", i: "pi", sl: "e", s: "e" }, { l: "nCr", i: "nCr(", sl: "nPr", s: "nPr(" }, { l: "EE", i: "e", sl: "i", s: "i" }, { l: "∠", i: "pol(", sl: "par", s: "par(" }, { l: ",", i: ", " }, { l: "Ans", i: "ans", sl: "Rnd", s: "random()" }],
  [{ l: "7", i: "7", c: "num" }, { l: "8", i: "8", c: "num" }, { l: "9", i: "9", c: "num" }, { l: "÷", i: " / ", c: "op" }, { l: "M+", a: "m+", c: "fn" }, { l: "MR", a: "mr", c: "fn" }],
  [{ l: "4", i: "4", c: "num" }, { l: "5", i: "5", c: "num" }, { l: "6", i: "6", c: "num" }, { l: "×", i: " * ", c: "op" }, { l: "M−", a: "m-", c: "fn" }, { l: "MC", a: "mc", c: "fn" }],
  [{ l: "1", i: "1", c: "num" }, { l: "2", i: "2", c: "num" }, { l: "3", i: "3", c: "num" }, { l: "−", i: " - ", c: "op" }, { l: "x", i: "x" }, { l: "=", i: " = " }],
  [{ l: "0", i: "0", c: "num" }, { l: ".", i: ".", c: "num" }, { l: "×10ˣ", i: "*10^", c: "num" }, { l: "+", i: " + ", c: "op" }, { l: "EXE", a: "exe", c: "eq wide" }],
];

function CalcTab({ st, setSt }: { st: Saved; setSt: (s: Saved) => void }) {
  const [input, setInput] = useState("");
  const [shift, setShift] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const vars = useRef<Record<string, unknown>>({});
  const scope = () => Object.assign(vars.current, angleScope(st.angle), { ans: vars.current.ans ?? 0, M: st.mem });

  const live = useMemo(() => {
    if (!input.trim() || /[^=!<>]=[^=]/.test(input)) return "";
    try {
      const open = (input.match(/\(/g) ?? []).length - (input.match(/\)/g) ?? []).length;
      return fmt(math.evaluate(input + ")".repeat(Math.max(0, open)), { ...scope() }), st.angle);
    } catch {
      return "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, st.angle, st.mem]);

  const insert = (t: string) => {
    const el = field.current;
    const a = el?.selectionStart ?? input.length;
    const b = el?.selectionEnd ?? input.length;
    const next = input.slice(0, a) + t + input.slice(b);
    setInput(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(a + t.length, a + t.length);
    });
  };

  const evalNow = (): number | undefined => {
    if (!input.trim()) return;
    // close any open brackets, like a school calculator does
    const open = (input.match(/\(/g) ?? []).length - (input.match(/\)/g) ?? []).length;
    const expr = input + ")".repeat(Math.max(0, open));
    let a: string;
    let err = false;
    let val: unknown;
    try {
      val = math.evaluate(expr, scope());
      a = fmt(val, st.angle);
      if (typeof val !== "function") vars.current.ans = val;
    } catch (e) {
      a = String((e as Error).message ?? e);
      err = true;
    }
    setSt({ ...st, hist: [{ q: expr, a, err }, ...st.hist].slice(0, 60) });
    setInput("");
    return typeof val === "number" ? val : undefined;
  };

  const press = (k: Key) => {
    const ins = shift && k.s ? k.s : k.i;
    if (ins) insert(ins);
    switch (k.a) {
      case "shift":
        setShift((s) => !s);
        return;
      case "angle":
        setSt({ ...st, angle: st.angle === "DEG" ? "RAD" : "DEG" });
        break;
      case "del":
        setInput((s) => s.slice(0, -1));
        break;
      case "ac":
        setInput("");
        break;
      case "exe":
        evalNow();
        break;
      case "m+":
      case "m-": {
        const v = input.trim() ? evalNow() : typeof vars.current.ans === "number" ? (vars.current.ans as number) : undefined;
        if (v !== undefined) setSt({ ...load(), mem: st.mem + (k.a === "m+" ? v : -v) });
        break;
      }
      case "mr":
        insert("M");
        break;
      case "mc":
        setSt({ ...st, mem: 0 });
        break;
    }
    setShift(false);
  };

  return (
    <div className="sci">
      <div className="sci-screen">
        <div className="sci-flags">
          <span className={shift ? "on" : ""}>S</span>
          <span className="on">{st.angle}</span>
          {st.mem !== 0 && <span className="on">M = {fmt(st.mem, st.angle)}</span>}
        </div>
        <input
          ref={field}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && evalNow()}
          placeholder="sin(30) + 2^3"
          spellCheck={false}
        />
        <div className="sci-result">{live ? `= ${live}` : st.hist[0] && !st.hist[0].err ? st.hist[0].a : "\u00a0"}</div>
      </div>
      <div className="sci-body">
        <div className="sci-keys">
          {KEYS.map((row, r) => (
            <div className="sci-row" key={r}>
              {row.map((k) => (
                <button key={k.l} className={`sci-key ${k.c ?? ""} ${k.a === "shift" && shift ? "lit" : ""}`} onClick={() => press(k)}>
                  {k.sl && <small className={shift ? "lit" : ""}>{k.sl}</small>}
                  {k.a === "angle" ? st.angle : k.l}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="sci-hist">
          {st.hist.length === 0 && <div className="empty">History shows here. Click a line to reuse it.</div>}
          {st.hist.map((h, i) => (
            <button key={i} className="calc-row" onClick={() => setInput(h.q)} title="Use again">
              <span>{h.q}</span>
              <b className={h.err ? "err" : ""}>{h.err ? h.a : `= ${h.a}`}</b>
            </button>
          ))}
          {st.hist.length > 0 && (
            <button className="btn ghost small" onClick={() => setSt({ ...st, hist: [] })}>
              Clear history
            </button>
          )}
        </div>
      </div>
      <p className="hint">
        Units work too: <code>5 kN / 2 m^2 to kPa</code>. Complex: <code>(3+4i)*pol(2,30)</code>. Parallel resistors: <code>par(2kohm, 3kohm)</code>. Store a value: <code>R = 220 ohm</code>.
      </p>
    </div>
  );
}

/* ---------- equation solver ---------- */

function solveRoots(f: (x: number) => number, lo: number, hi: number): number[] {
  const N = 4000;
  const roots: number[] = [];
  let px = lo;
  let py = f(px);
  const bisect = (a: number, b: number) => {
    let fa = f(a);
    for (let i = 0; i < 100; i++) {
      const m = (a + b) / 2;
      const fm = f(m);
      if (Math.sign(fm) === Math.sign(fa)) {
        a = m;
        fa = fm;
      } else b = m;
    }
    return (a + b) / 2;
  };
  for (let i = 1; i <= N; i++) {
    const x = lo + ((hi - lo) * i) / N;
    const y = f(x);
    if (Number.isFinite(py) && Number.isFinite(y)) {
      if (y === 0) roots.push(x);
      else if (Math.sign(y) !== Math.sign(py) && py !== 0) {
        const r = bisect(px, x);
        // skip poles: |f| should be small at a real root
        if (Math.abs(f(r)) < 1e-6 * (1 + Math.abs(py) + Math.abs(y))) roots.push(r);
      }
    }
    px = x;
    py = y;
  }
  return roots.filter((r, i) => i === 0 || Math.abs(r - roots[i - 1]) > 1e-7);
}

function SolveTab({ angle }: { angle: Angle }) {
  const [eq, setEq] = useState(localStorage.getItem("rhetoric.sci.eq") ?? "x^3 - 2x - 5 = 0");
  const [range, setRange] = useState("-100, 100");
  const [sys, setSys] = useState("2x + 3y = 8\nx - y = -1");
  const out = useMemo(() => {
    localStorage.setItem("rhetoric.sci.eq", eq);
    try {
      const [l, r = "0"] = eq.split("=");
      const node = math.parse(`(${l}) - (${r})`);
      const code = node.compile();
      const sc = angleScope(angle);
      const f = (x: number) => Number(code.evaluate({ ...sc, x }));
      const [lo, hi] = range.split(",").map((s) => Number(s.trim()));
      const roots = solveRoots(f, lo, hi);
      let poly = "";
      try {
        const p = math.rationalize(node, {}, true) as unknown as { coefficients: number[] };
        if (p.coefficients.length >= 2 && p.coefficients.length <= 4) {
          const rs = (math.polynomialRoot as (...c: number[]) => unknown[])(...p.coefficients);
          poly = rs.map((z) => fmt(z, angle).split("   ")[0]).join(",   ");
        }
      } catch {
        /* not a polynomial */
      }
      return { roots, poly, err: "" };
    } catch (e) {
      return { roots: [], poly: "", err: String((e as Error).message) };
    }
  }, [eq, range, angle]);

  const sysOut = useMemo(() => {
    try {
      const lines = sys.split("\n").map((s) => s.trim()).filter(Boolean);
      const names = Array.from(new Set(lines.flatMap((l) => (l.match(/[a-zA-Z_]\w*/g) ?? []).filter((v) => !(v in math))))).sort();
      if (!names.length) return "";
      const A: number[][] = [];
      const b: number[] = [];
      for (const l of lines) {
        const [lhs, rhs = "0"] = l.split("=");
        const g = math.parse(`(${lhs}) - (${rhs})`).compile();
        const zero = Object.fromEntries(names.map((n) => [n, 0]));
        const c0 = Number(g.evaluate(zero));
        A.push(names.map((n) => Number(g.evaluate({ ...zero, [n]: 1 })) - c0));
        b.push(-c0);
      }
      const x = math.lusolve(A, b) as number[][];
      return names.map((n, i) => `${n} = ${fmt(x[i][0], angle)}`).join("    ");
    } catch (e) {
      return `Could not solve: ${(e as Error).message}`;
    }
  }, [sys, angle]);

  return (
    <div className="sci-pane">
      <label>Equation in x</label>
      <input className="sci-in" value={eq} onChange={(e) => setEq(e.target.value)} spellCheck={false} />
      <label>Search between</label>
      <input className="sci-in short" value={range} onChange={(e) => setRange(e.target.value)} />
      {out.err ? (
        <div className="error">{out.err}</div>
      ) : (
        <div className="sci-out">
          <b>Real roots:</b> {out.roots.length ? out.roots.map((r) => fmt(r, angle)).join(",   ") : "none found in this range"}
          {out.poly && (
            <div>
              <b>All roots (polynomial):</b> {out.poly}
            </div>
          )}
        </div>
      )}
      <label>Simultaneous linear equations (one per line)</label>
      <textarea className="sci-in" rows={3} value={sys} onChange={(e) => setSys(e.target.value)} spellCheck={false} />
      {sysOut && <div className="sci-out">{sysOut}</div>}
    </div>
  );
}

/* ---------- calculus ---------- */

function simpson(f: (x: number) => number, a: number, b: number) {
  const n = 2000;
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

function CalculusTab({ angle }: { angle: Angle }) {
  const [expr, setExpr] = useState("x^2 * sin(x)");
  const [at, setAt] = useState("1");
  const [a, setA] = useState("0");
  const [b, setB] = useState("pi");
  const [sum, setSum] = useState("1/n^2");
  const [n0, setN0] = useState("1");
  const [n1, setN1] = useState("100");
  const out = useMemo(() => {
    try {
      const sc = angleScope(angle);
      const d = math.derivative(expr, "x");
      const d2 = math.derivative(d, "x");
      const fx = math.compile(expr);
      const f = (x: number) => Number(fx.evaluate({ ...sc, x }));
      const x0 = Number(math.evaluate(at, sc));
      const lo = Number(math.evaluate(a, sc));
      const hi = Number(math.evaluate(b, sc));
      const lim = (f(x0 + 1e-7) + f(x0 - 1e-7)) / 2;
      return {
        d: d.toString(),
        d2: d2.toString(),
        dv: fmt(Number(d.evaluate({ ...sc, x: x0 })), angle),
        fv: fmt(f(x0), angle),
        lim: fmt(lim, angle),
        int: fmt(simpson(f, lo, hi), angle),
        err: "",
      };
    } catch (e) {
      return { err: String((e as Error).message) } as Record<string, string>;
    }
  }, [expr, at, a, b, angle]);
  const sumOut = useMemo(() => {
    try {
      const c = math.compile(sum);
      let s = 0;
      for (let n = Number(n0); n <= Number(n1); n++) s += Number(c.evaluate({ n }));
      return fmt(s, angle);
    } catch (e) {
      return (e as Error).message;
    }
  }, [sum, n0, n1, angle]);

  return (
    <div className="sci-pane">
      <label>f(x) (calculus always uses radians)</label>
      <input className="sci-in" value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} />
      {out.err ? (
        <div className="error">{out.err}</div>
      ) : (
        <div className="sci-out">
          <div><b>f′(x) =</b> {out.d}</div>
          <div><b>f″(x) =</b> {out.d2}</div>
        </div>
      )}
      <div className="sci-inline">
        <label>at x =</label>
        <input className="sci-in short" value={at} onChange={(e) => setAt(e.target.value)} />
        {!out.err && <span>f = {out.fv}, f′ = {out.dv}, limit ≈ {out.lim}</span>}
      </div>
      <div className="sci-inline">
        <label>∫ from</label>
        <input className="sci-in short" value={a} onChange={(e) => setA(e.target.value)} />
        <label>to</label>
        <input className="sci-in short" value={b} onChange={(e) => setB(e.target.value)} />
        {!out.err && <span>= {out.int}</span>}
      </div>
      <div className="sci-inline">
        <label>Σ</label>
        <input className="sci-in" value={sum} onChange={(e) => setSum(e.target.value)} spellCheck={false} />
        <label>n =</label>
        <input className="sci-in short" value={n0} onChange={(e) => setN0(e.target.value)} />
        <label>to</label>
        <input className="sci-in short" value={n1} onChange={(e) => setN1(e.target.value)} />
        <span>= {sumOut}</span>
      </div>
    </div>
  );
}

/* ---------- matrices ---------- */

function rref(m: number[][]) {
  const A = m.map((r) => r.slice());
  let lead = 0;
  for (let r = 0; r < A.length && lead < A[0].length; r++) {
    let i = r;
    while (Math.abs(A[i][lead]) < 1e-12) {
      i++;
      if (i === A.length) {
        i = r;
        lead++;
        if (lead === A[0].length) return A;
      }
    }
    [A[i], A[r]] = [A[r], A[i]];
    const lv = A[r][lead];
    A[r] = A[r].map((v) => v / lv);
    for (let k = 0; k < A.length; k++) {
      if (k === r) continue;
      const f = A[k][lead];
      A[k] = A[k].map((v, j) => v - f * A[r][j]);
    }
    lead++;
  }
  return A.map((r) => r.map((v) => (Math.abs(v) < 1e-12 ? 0 : v)));
}

const parseM = (s: string) =>
  s
    .trim()
    .split(/\n|;/)
    .map((r) => r.trim().split(/[\s,]+/).filter(Boolean).map((v) => Number(math.evaluate(v))))
    .filter((r) => r.length);

function MatrixGrid({ m }: { m: unknown }) {
  const arr = (m && typeof m === "object" && "toArray" in m ? (m as Matrix).toArray() : m) as unknown;
  if (!Array.isArray(arr)) return <span>{fmt(arr, "RAD")}</span>;
  const rows = (Array.isArray(arr[0]) ? arr : [arr]) as unknown[][];
  return (
    <table className="mat">
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((v, j) => (
              <td key={j}>{fmt(v, "RAD")}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MatrixTab() {
  const [A, setA] = useState("2 1 -1\n-3 -1 2\n-2 1 2");
  const [B, setB] = useState("8\n-11\n-3");
  const [res, setRes] = useState<{ label: string; v: unknown } | null>(null);
  const run = (label: string, f: (a: number[][], b: number[][]) => unknown) => {
    try {
      setRes({ label, v: f(parseM(A), parseM(B)) });
    } catch (e) {
      setRes({ label, v: `Error: ${(e as Error).message}` });
    }
  };
  const ops: [string, (a: number[][], b: number[][]) => unknown][] = [
    ["det A", (a) => math.det(a)],
    ["A⁻¹", (a) => math.inv(a)],
    ["Aᵀ", (a) => math.transpose(a)],
    ["rref A", (a) => rref(a)],
    ["rank A", (a) => rref(a).filter((r) => r.some((v) => Math.abs(v) > 1e-10)).length],
    ["eigenvalues", (a) => (math.eigs(a) as unknown as { values: unknown }).values],
    ["A + B", (a, b) => math.add(a, b)],
    ["A − B", (a, b) => math.subtract(a, b)],
    ["A × B", (a, b) => math.multiply(a, b)],
    ["solve Ax = B", (a, b) => math.lusolve(a, b)],
    ["rref [A|B]", (a, b) => rref(a.map((r, i) => [...r, ...(b[i] ?? [])]))],
  ];
  return (
    <div className="sci-pane">
      <div className="mat-ins">
        <div>
          <label>Matrix A (rows on new lines)</label>
          <textarea className="sci-in" rows={4} value={A} onChange={(e) => setA(e.target.value)} spellCheck={false} />
        </div>
        <div>
          <label>Matrix B</label>
          <textarea className="sci-in" rows={4} value={B} onChange={(e) => setB(e.target.value)} spellCheck={false} />
        </div>
      </div>
      <div className="chips">
        {ops.map(([l, f]) => (
          <button key={l} className="btn small" onClick={() => run(l, f)}>
            {l}
          </button>
        ))}
      </div>
      {res && (
        <div className="sci-out">
          <b>{res.label}</b> <MatrixGrid m={res.v} />
        </div>
      )}
    </div>
  );
}

/* ---------- statistics ---------- */

function StatsTab() {
  const [data, setData] = useState("12, 15, 11, 18, 15, 20, 14");
  const out = useMemo(() => {
    const xs = data.split(/[\s,;]+/).map(Number).filter((v) => Number.isFinite(v));
    if (!xs.length) return [];
    const f = (v: unknown) => fmt(v, "RAD");
    return [
      ["n", xs.length],
      ["Σx", f(math.sum(xs))],
      ["Σx²", f(math.sum(xs.map((v) => v * v)))],
      ["mean", f(math.mean(xs))],
      ["median", f(math.median(xs))],
      ["mode", (math.mode(xs) as number[]).join(", ")],
      ["σ (population)", f(math.std(xs, "uncorrected"))],
      ["s (sample)", xs.length > 1 ? f(math.std(xs)) : "–"],
      ["variance (sample)", xs.length > 1 ? f(math.variance(xs)) : "–"],
      ["min / max", `${math.min(xs)} / ${math.max(xs)}`],
      ["range", f(math.max(xs) - math.min(xs))],
    ] as [string, string | number][];
  }, [data]);
  return (
    <div className="sci-pane">
      <label>Data (comma or space separated)</label>
      <textarea className="sci-in" rows={3} value={data} onChange={(e) => setData(e.target.value)} />
      <table className="stats">
        <tbody>
          {out.map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- conversions ---------- */

function ConvertTab() {
  const [u, setU] = useState("72 km/h");
  const [to, setTo] = useState("m/s");
  const [n, setN] = useState("255");
  const unitOut = useMemo(() => {
    try {
      return math.evaluate(`${u} to ${to}`).toString();
    } catch (e) {
      return (e as Error).message;
    }
  }, [u, to]);
  const bases = useMemo(() => {
    const s = n.trim().toLowerCase();
    const v = s.startsWith("0b") ? parseInt(s.slice(2), 2) : s.startsWith("0x") ? parseInt(s.slice(2), 16) : s.startsWith("0o") ? parseInt(s.slice(2), 8) : parseInt(s, 10);
    if (!Number.isFinite(v)) return null;
    return { dec: v.toString(10), bin: (v >>> 0).toString(2), oct: (v >>> 0).toString(8), hex: (v >>> 0).toString(16).toUpperCase() };
  }, [n]);
  return (
    <div className="sci-pane">
      <div className="sci-inline">
        <label>Convert</label>
        <input className="sci-in" value={u} onChange={(e) => setU(e.target.value)} />
        <label>to</label>
        <input className="sci-in short" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="sci-out">= {unitOut}</div>
      <p className="hint">
        Try <code>3 hp</code> to <code>W</code>, <code>100 degF</code> to <code>degC</code>, <code>1 atm</code> to <code>kPa</code>, <code>5 mA * 2 kohm</code> to <code>V</code>.
      </p>
      <div className="sci-inline">
        <label>Number base</label>
        <input className="sci-in short" value={n} onChange={(e) => setN(e.target.value)} placeholder="255, 0xFF, 0b1010" />
      </div>
      {bases && (
        <table className="stats">
          <tbody>
            <tr><td>Decimal</td><td>{bases.dec}</td></tr>
            <tr><td>Binary</td><td>{bases.bin}</td></tr>
            <tr><td>Octal</td><td>{bases.oct}</td></tr>
            <tr><td>Hex</td><td>{bases.hex}</td></tr>
          </tbody>
        </table>
      )}
    </div>
  );
}

const TABS: [Tab, string][] = [
  ["calc", "Calculate"],
  ["solve", "Solve"],
  ["calculus", "Calculus"],
  ["matrix", "Matrix"],
  ["stats", "Statistics"],
  ["convert", "Convert"],
];

export default function SciCalc() {
  const [tab, setTab] = useState<Tab>((localStorage.getItem("rhetoric.sci.tab") as Tab) ?? "calc");
  const [st, setStState] = useState<Saved>(load);
  const setSt = (s: Saved) => {
    setStState(s);
    persist(s);
  };
  return (
    <div className="card static tool">
      <h3>
        <Calculator size={16} color="var(--accent)" /> Scientific calculator
      </h3>
      <div className="tabs small">
        {TABS.map(([k, l]) => (
          <button
            key={k}
            className={tab === k ? "on" : ""}
            onClick={() => {
              setTab(k);
              localStorage.setItem("rhetoric.sci.tab", k);
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {tab === "calc" && <CalcTab st={st} setSt={setSt} />}
      {tab === "solve" && <SolveTab angle={st.angle} />}
      {tab === "calculus" && <CalculusTab angle="RAD" />}
      {tab === "matrix" && <MatrixTab />}
      {tab === "stats" && <StatsTab />}
      {tab === "convert" && <ConvertTab />}
    </div>
  );
}
