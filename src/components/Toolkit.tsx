import { useEffect, useRef, useState } from "react";
import SciCalc from "./SciCalc";
import { FocusTimerCard } from "./FocusTimer";
import { all, create } from "mathjs";
import { LineChart } from "lucide-react";

const math = create(all, { number: "number" });

/* ---------- Function plotter ---------- */

const PLOT_COLOURS = ["#5B7CFA", "#E0795B", "#3FA37C", "#B26BD6", "#D9A23B"];

function Plotter() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [exprs, setExprs] = useState(localStorage.getItem("rhetoric.plot") ?? "sin(x); x^2/4 - 1");
  const [view, setView] = useState({ cx: 0, cy: 0, scale: 40 });
  const [error, setError] = useState("");
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    localStorage.setItem("rhetoric.plot", exprs);
    const el = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth;
    const h = el.clientHeight;
    el.width = w * dpr;
    el.height = h * dpr;
    const ctx = el.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.documentElement);
    const line = css.getPropertyValue("--line").trim();
    const muted = css.getPropertyValue("--muted").trim();
    ctx.fillStyle = css.getPropertyValue("--panel").trim();
    ctx.fillRect(0, 0, w, h);
    const { cx, cy, scale } = view;
    const toX = (x: number) => w / 2 + (x - cx) * scale;
    const toY = (y: number) => h / 2 - (y - cy) * scale;
    const x0 = cx - w / 2 / scale;
    const x1 = cx + w / 2 / scale;
    const y0 = cy - h / 2 / scale;
    const y1 = cy + h / 2 / scale;
    const raw = 80 / scale;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10;
    ctx.lineWidth = 1;
    ctx.font = "11px sans-serif";
    ctx.fillStyle = muted;
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.moveTo(toX(x), 0);
      ctx.lineTo(toX(x), h);
      ctx.stroke();
      if (Math.abs(x) > step / 2) ctx.fillText(String(+x.toPrecision(6)), toX(x) + 3, Math.min(h - 4, Math.max(12, toY(0) + 13)));
    }
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.moveTo(0, toY(y));
      ctx.lineTo(w, toY(y));
      ctx.stroke();
      if (Math.abs(y) > step / 2) ctx.fillText(String(+y.toPrecision(6)), Math.min(w - 30, Math.max(3, toX(0) + 4)), toY(y) - 3);
    }
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(toX(0), 0);
    ctx.lineTo(toX(0), h);
    ctx.moveTo(0, toY(0));
    ctx.lineTo(w, toY(0));
    ctx.stroke();

    let err = "";
    exprs
      .split(/[;\n]/)
      .map((s) => s.trim().replace(/^y\s*=\s*/, ""))
      .filter(Boolean)
      .forEach((src, i) => {
        let f: (x: number) => number;
        try {
          const code = math.compile(src);
          f = (x) => Number(code.evaluate({ x }));
          f(1);
        } catch (e) {
          err = `${src}: ${(e as Error).message}`;
          return;
        }
        ctx.strokeStyle = PLOT_COLOURS[i % PLOT_COLOURS.length];
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        let pen = false;
        let prev = NaN;
        for (let px = 0; px <= w; px += 1) {
          const x = x0 + px / scale;
          let y: number;
          try {
            y = f(x);
          } catch {
            y = NaN;
          }
          const py = toY(y);
          if (!Number.isFinite(y) || (Number.isFinite(prev) && Math.abs(py - prev) > h)) {
            pen = false;
          } else if (!pen) {
            ctx.moveTo(px, py);
            pen = true;
          } else ctx.lineTo(px, py);
          prev = Number.isFinite(y) ? py : NaN;
        }
        ctx.stroke();
      });
    setError(err);
  }, [exprs, view]);

  return (
    <div className="card static tool">
      <h3>
        <LineChart size={16} color="var(--accent)" /> Graph plotter
      </h3>
      <p>One function of x per line or separated by ";". Drag to move, scroll to zoom.</p>
      <textarea className="plot-input" rows={2} value={exprs} onChange={(e) => setExprs(e.target.value)} spellCheck={false} />
      {error && <div className="error">{error}</div>}
      <canvas
        ref={canvas}
        className="plot"
        onWheel={(e) => setView((v) => ({ ...v, scale: Math.min(4000, Math.max(2, v.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15))) }))}
        onMouseDown={(e) => (drag.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy })}
        onMouseMove={(e) => {
          const d = drag.current;
          if (d) setView((v) => ({ ...v, cx: d.cx - (e.clientX - d.x) / v.scale, cy: d.cy + (e.clientY - d.y) / v.scale }));
        }}
        onMouseUp={() => (drag.current = null)}
        onMouseLeave={() => (drag.current = null)}
      />
      <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setView({ cx: 0, cy: 0, scale: 40 })}>
        Reset view
      </button>
    </div>
  );
}

export default function Toolkit() {
  return (
    <div className="page-wrap" style={{ maxWidth: 1180 }}>
      <div className="hero">
        <div>
          <h1>Toolkit</h1>
          <p>Quick tools for working through problems.</p>
        </div>
      </div>
      <div className="tool-grid">
        <div className="span-2">
          <SciCalc />
        </div>
        <FocusTimerCard />
        <div className="span-2">
          <Plotter />
        </div>
      </div>
    </div>
  );
}
