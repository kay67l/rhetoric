/**
 * The Mind graph, modelled on Obsidian's graph view: notes as circles sized by
 * their links, names that appear on hover or as you zoom in, a settings panel
 * with Filters, Groups, Display and Forces, a local graph with depth, smooth
 * zoom, panning with inertia, rotation, and a time-lapse "Animate".
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { ChevronDown, ChevronRight, Maximize2, Play, RotateCcw, RotateCw, Settings2, X } from "lucide-react";
import { api, prefixOf, trackOf, type Graph, type Track } from "../api";

interface Node extends SimulationNodeDatum {
  rel: string;
  title: string;
  kind: string;
  mtime: number;
  degree: number;
  colour: string;
  alpha: number; // current fade, eased toward its target every frame
  label: number; // current label opacity
}
type Link = SimulationLinkDatum<Node> & { s: Node; t: Node };

interface Group {
  query: string;
  colour: string;
}

export interface GraphSettings {
  search: string;
  orphans: boolean;
  attachments: boolean;
  existingOnly: boolean;
  byTrack: boolean;
  groups: Group[];
  arrows: boolean;
  textFade: number; // 0..1, higher = names appear later as you zoom
  nodeSize: number;
  linkWidth: number;
  center: number;
  repel: number;
  linkForce: number;
  linkDistance: number;
  depth: number;
}

const DEFAULTS: GraphSettings = {
  search: "",
  orphans: true,
  attachments: false,
  existingOnly: true,
  byTrack: true,
  groups: [],
  arrows: false,
  textFade: 0.5,
  nodeSize: 1,
  linkWidth: 1,
  center: 0.5,
  repel: 10,
  linkForce: 1,
  linkDistance: 120,
  depth: 2,
};
const KEY = "rhetoric.graph.v2";
const GROUP_COLOURS = ["#E0795B", "#3FA37C", "#D9A23B", "#B26BD6", "#3B9FC4", "#D35D8C"];

// Layout survives leaving and coming back, like Obsidian.
const positions = new Map<string, { x: number; y: number }>();

function loadSettings(): GraphSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

function matches(n: { rel: string; title: string }, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  if (q.startsWith("path:")) return n.rel.toLowerCase().includes(q.slice(5).trim());
  if (q.startsWith("file:")) return n.title.toLowerCase().includes(q.slice(5).trim());
  return n.title.toLowerCase().includes(q) || n.rel.toLowerCase().includes(q);
}

interface Props {
  tracks: Track[];
  current?: Track;
  /** The open note, for the local graph. */
  focusRel?: string | null;
  refreshKey: number;
  onOpen: (rel: string) => void;
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="gs-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="gs-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  );
}

export default function MindGraph({ tracks, current, focusRel, refreshKey, onOpen }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scope, setScope] = useState<"track" | "all" | "local">(current ? "track" : "all");
  const [settings, setSettings] = useState<GraphSettings>(loadSettings);
  const [panel, setPanel] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ Filters: true, Groups: false, Display: false, Forces: false });
  const [data, setData] = useState<Graph | null>(null);
  const [stats, setStats] = useState({ nodes: 0, links: 0 });
  const [animating, setAnimating] = useState(0);
  const s = useRef(settings);
  s.current = settings;
  const api2 = useRef<{ fit: () => void; rotate: (d: number) => void; reheat: () => void; redraw: () => void } | null>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  const set = (patch: Partial<GraphSettings>) =>
    setSettings((old) => {
      const next = { ...old, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });

  const canLocal = !!focusRel;
  useEffect(() => {
    if (scope === "local" && !canLocal) setScope(current ? "track" : "all");
  }, [canLocal, scope, current]);

  // Fetch the graph for the chosen scope.
  useEffect(() => {
    const prefix = scope === "track" && current ? prefixOf(current) : "";
    api.graph(prefix).then(setData).catch(() => setData({ nodes: [], edges: [] }));
  }, [scope, current, refreshKey]);

  // Which notes and links are shown, after filters and the local-graph depth.
  const view = useMemo(() => {
    if (!data) return null;
    const st = settings;
    let nodes = data.nodes.filter((n) => (n.kind !== "attachment" || st.attachments) && (n.kind !== "unresolved" || !st.existingOnly));
    let keep = new Set(nodes.map((n) => n.rel));
    let edges = data.edges.filter(([a, b]) => keep.has(a) && keep.has(b));
    if (scope === "local" && focusRel) {
      const adj = new Map<string, string[]>();
      for (const [a, b] of edges) {
        adj.set(a, [...(adj.get(a) ?? []), b]);
        adj.set(b, [...(adj.get(b) ?? []), a]);
      }
      const seen = new Set([focusRel]);
      let frontier = [focusRel];
      for (let d = 0; d < st.depth; d++) {
        const next: string[] = [];
        for (const r of frontier) for (const o of adj.get(r) ?? []) if (!seen.has(o)) (seen.add(o), next.push(o));
        frontier = next;
      }
      keep = seen;
    }
    if (st.search.trim()) keep = new Set([...keep].filter((r) => matches(nodes.find((n) => n.rel === r) ?? { rel: r, title: r }, st.search)));
    edges = edges.filter(([a, b]) => keep.has(a) && keep.has(b));
    const deg = new Map<string, number>();
    for (const [a, b] of edges) {
      deg.set(a, (deg.get(a) ?? 0) + 1);
      deg.set(b, (deg.get(b) ?? 0) + 1);
    }
    nodes = nodes.filter((n) => keep.has(n.rel) && (st.orphans || deg.get(n.rel) || n.rel === focusRel));
    return { nodes, edges, deg };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, scope, focusRel, settings.attachments, settings.existingOnly, settings.orphans, settings.search, settings.depth]);

  // Build the simulation and the drawing loop.
  useEffect(() => {
    if (!view) return;
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const col = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
    const theme = {
      text: col("--text", "#222"),
      muted: col("--faint", "#999"),
      accent: col("--accent", "#5b7cfa"),
      bg: col("--panel", "#fff"),
    };
    const dark = document.documentElement.dataset.theme === "dark";
    const grey = dark ? "#8e8e96" : "#9a9aa2";

    const colourOf = (n: { rel: string; title: string; kind: string }) => {
      const g = s.current.groups.find((gr) => matches(n, gr.query));
      if (g) return g.colour;
      if (n.kind === "unresolved") return dark ? "#55555c" : "#c9c9ce";
      if (n.kind === "attachment") return "#c9a23b";
      if (s.current.byTrack) return trackOf(tracks, n.rel)?.colour ?? grey;
      return grey;
    };

    const nodes: Node[] = view.nodes.map((n, i) => {
      const p = positions.get(n.rel);
      // New notes start on a sunflower spiral so the first frames don't explode.
      const a = i * 2.399963;
      const r = 12 * Math.sqrt(i + 1);
      return { ...n, degree: view.deg.get(n.rel) ?? 0, colour: colourOf(n), alpha: 1, label: 0, x: p?.x ?? r * Math.cos(a), y: p?.y ?? r * Math.sin(a) };
    });
    const byRel = new Map(nodes.map((n) => [n.rel, n]));
    const links: Link[] = view.edges.map(([a, b]) => ({ source: byRel.get(a)!, target: byRel.get(b)!, s: byRel.get(a)!, t: byRel.get(b)! }));
    const neighbours = new Map<Node, Set<Node>>(nodes.map((n) => [n, new Set<Node>()]));
    links.forEach((l) => {
      neighbours.get(l.s)!.add(l.t);
      neighbours.get(l.t)!.add(l.s);
    });
    setStats({ nodes: nodes.length, links: links.length });

    const radius = (n: Node) => s.current.nodeSize * (3.2 + Math.sqrt(n.degree) * 1.7);
    let visible = new Set(nodes); // for Animate

    const sim: Simulation<Node, Link> = forceSimulation<Node, Link>(nodes).velocityDecay(0.42).alphaDecay(0.018);
    const applyForces = () => {
      const st = s.current;
      sim
        .force("charge", forceManyBody<Node>().strength(-st.repel * 14).distanceMax(900).theta(0.9))
        .force("x", forceX<Node>(0).strength(st.center * 0.08))
        .force("y", forceY<Node>(0).strength(st.center * 0.08))
        .force("collide", forceCollide<Node>().radius((n) => radius(n) + 3).strength(0.7))
        .force(
          "link",
          forceLink<Node, Link>(links)
            .distance(st.linkDistance)
            .strength((l) => st.linkForce / Math.min(l.s.degree || 1, l.t.degree || 1)),
        );
    };
    applyForces();
    if (nodes.every((n) => positions.has(n.rel))) sim.alpha(0.08);

    // View transform; `goal` is where smooth zoom/rotation is heading.
    const v = { x: 0, y: 0, k: 1, rot: 0 };
    const goal = { x: 0, y: 0, k: 1, rot: 0 };
    let touched = false;
    let hover: Node | null = null;
    let drag: { node?: Node; sx: number; sy: number; gx: number; gy: number; rot0: number; rotate: boolean; moved: boolean; lx: number; ly: number } | null = null;
    let fling = { vx: 0, vy: 0 };
    let dirty = true;
    let resized = false; // the pane changed width: fit again unless the reader moved the view
    let raf = 0;
    let alive = true;

    const size = () => {
      const r = el.parentElement!.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.max(1, r.width * dpr);
      el.height = Math.max(1, r.height * dpr);
      el.style.width = `${r.width}px`;
      el.style.height = `${r.height}px`;
      dirty = true;
      resized = true;
    };
    size();
    const W = () => el.width / (window.devicePixelRatio || 1);
    const H = () => el.height / (window.devicePixelRatio || 1);

    const fit = (instant = false) => {
      const shown = nodes.filter((n) => visible.has(n));
      if (!shown.length) return;
      const xs = shown.map((n) => n.x!);
      const ys = shown.map((n) => n.y!);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const k = Math.min(2.5, Math.max(0.08, Math.min((W() - 60) / Math.max(40, x1 - x0), (H() - 60) / Math.max(40, y1 - y0))));
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const c = Math.cos(goal.rot);
      const sn = Math.sin(goal.rot);
      Object.assign(goal, { k, x: -(cx * c - cy * sn) * k, y: -(cx * sn + cy * c) * k });
      if (instant) Object.assign(v, goal);
      dirty = true;
    };

    // Screen <-> world, including rotation.
    const toWorld = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      const px = (cx - r.left - W() / 2 - v.x) / v.k;
      const py = (cy - r.top - H() / 2 - v.y) / v.k;
      const c = Math.cos(-v.rot);
      const sn = Math.sin(-v.rot);
      return { x: px * c - py * sn, y: px * sn + py * c };
    };
    const pick = (cx: number, cy: number) => {
      const p = toWorld(cx, cy);
      let best: Node | null = null;
      let bd = Infinity;
      for (const n of nodes) {
        if (!visible.has(n)) continue;
        const d = Math.hypot(n.x! - p.x, n.y! - p.y);
        const reach = Math.max(radius(n) + 2, 8 / v.k);
        if (d < reach && d < bd) {
          bd = d;
          best = n;
        }
      }
      return best;
    };

    const shownName = (n: Node) => (n.title.length > 42 ? `${n.title.slice(0, 40)}…` : n.title);
    const widths = new Map<string, number>(); // width of each name at 12 px
    const byLinks = [...nodes].sort((a, b) => b.degree - a.degree || a.title.localeCompare(b.title));
    /** Names are placed most-linked first, and one that would print over another is left out. */
    const namesWithRoom = (near: Set<Node> | null) => {
      const placed: [number, number, number, number][] = [];
      const room = new Set<Node>();
      const c = Math.cos(v.rot);
      const sn = Math.sin(v.rot);
      const px = 12 * Math.max(1, v.k / 1.6); // the size names are drawn at, on screen
      ctx.font = '12px Inter, Cantarell, "Noto Sans", sans-serif';
      const order = hover ? [hover, ...byLinks.filter((n) => near!.has(n))] : byLinks;
      for (const n of order) {
        if (!visible.has(n)) continue;
        const name = shownName(n);
        let w = widths.get(name);
        if (w === undefined) widths.set(name, (w = ctx.measureText(name).width));
        w = (w * px) / 12;
        const x = W() / 2 + v.x + (n.x! * c - n.y! * sn) * v.k;
        const y = H() / 2 + v.y + (n.x! * sn + n.y! * c) * v.k + radius(n) * v.k + 4;
        const box: [number, number, number, number] = [x - w / 2 - 4, y - 2, x + w / 2 + 4, y + px * 1.2 + 2];
        if (box[2] < 0 || box[0] > W() || box[3] < 0 || box[1] > H()) continue;
        if (n !== hover && placed.some((b) => box[0] < b[2] && b[0] < box[2] && box[1] < b[3] && b[1] < box[3])) continue;
        placed.push(box);
        room.add(n);
      }
      return room;
    };

    const draw = () => {
      const st = s.current;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W(), H());
      ctx.translate(W() / 2 + v.x, H() / 2 + v.y);
      ctx.scale(v.k, v.k);
      ctx.rotate(v.rot);

      const near = hover ? neighbours.get(hover)! : null;
      const roomy = namesWithRoom(near);
      // Ease each node's fade toward its target: smooth hover like Obsidian.
      let moving = false;
      const fadeLabelFrom = 0.55 + st.textFade * 1.9; // zoom level where names start to show
      for (const n of nodes) {
        const target = !hover || n === hover || near!.has(n) ? 1 : 0.12;
        const lt = !roomy.has(n) ? 0 : n === hover || (near?.has(n) ?? false) ? 1 : hover ? 0 : Math.max(0, Math.min(1, (v.k - fadeLabelFrom) / 0.5));
        n.alpha += (target - n.alpha) * 0.18;
        n.label += (lt - n.label) * 0.18;
        if (Math.abs(target - n.alpha) > 0.01 || Math.abs(lt - n.label) > 0.01) moving = true;
      }

      // Links
      const lw = (st.linkWidth * 1) / Math.sqrt(v.k);
      ctx.lineWidth = lw;
      for (const l of links) {
        if (!visible.has(l.s) || !visible.has(l.t)) continue;
        const lit = hover && (l.s === hover || l.t === hover);
        ctx.globalAlpha = lit ? 0.9 : Math.min(l.s.alpha, l.t.alpha) * 0.55;
        ctx.strokeStyle = lit ? theme.accent : theme.muted;
        ctx.lineWidth = lit ? lw * 1.6 : lw;
        ctx.beginPath();
        ctx.moveTo(l.s.x!, l.s.y!);
        ctx.lineTo(l.t.x!, l.t.y!);
        ctx.stroke();
        if (st.arrows) {
          const ang = Math.atan2(l.t.y! - l.s.y!, l.t.x! - l.s.x!);
          const rr = radius(l.t) + 2;
          const ax = l.t.x! - Math.cos(ang) * rr;
          const ay = l.t.y! - Math.sin(ang) * rr;
          const a = 5 / Math.sqrt(v.k);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - a * Math.cos(ang - 0.45), ay - a * Math.sin(ang - 0.45));
          ctx.lineTo(ax - a * Math.cos(ang + 0.45), ay - a * Math.sin(ang + 0.45));
          ctx.fill();
        }
      }
      // Nodes
      for (const n of nodes) {
        if (!visible.has(n)) continue;
        ctx.globalAlpha = n.alpha;
        ctx.fillStyle = n === hover ? theme.accent : n.colour;
        ctx.beginPath();
        ctx.arc(n.x!, n.y!, radius(n), 0, Math.PI * 2);
        ctx.fill();
        if (n.rel === focusRel) {
          ctx.strokeStyle = theme.accent;
          ctx.lineWidth = 2 / v.k;
          ctx.stroke();
        }
      }
      // Names: upright whatever the rotation, fading in with zoom.
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const fs = 12 / Math.min(v.k, 1.6);
      ctx.font = `${fs}px Inter, Cantarell, "Noto Sans", sans-serif`;
      for (const n of nodes) {
        if (!visible.has(n) || n.label < 0.02) continue;
        ctx.globalAlpha = n.label * (n === hover ? 1 : 0.85);
        ctx.fillStyle = theme.text;
        ctx.save();
        ctx.translate(n.x!, n.y!);
        ctx.rotate(-v.rot);
        const name = shownName(n);
        if (n === hover) {
          const w = ctx.measureText(name).width + 10 / v.k;
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = theme.bg;
          ctx.fillRect(-w / 2, radius(n) + 3 / v.k, w, fs * 1.35);
          ctx.globalAlpha = 1;
          ctx.fillStyle = theme.text;
        }
        ctx.fillText(name, 0, radius(n) + 4 / v.k);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      return moving;
    };

    const frame = () => {
      if (!alive) return;
      // Smooth zoom / rotate / pan toward the goal, plus fling inertia.
      if (!drag && (Math.abs(fling.vx) > 0.05 || Math.abs(fling.vy) > 0.05)) {
        goal.x += fling.vx;
        goal.y += fling.vy;
        fling.vx *= 0.9;
        fling.vy *= 0.9;
      }
      let viewMoving = false;
      for (const key of ["x", "y", "k", "rot"] as const) {
        const d = goal[key] - v[key];
        if (Math.abs(d) > (key === "k" ? 0.0005 : key === "rot" ? 0.0005 : 0.05)) {
          v[key] += d * 0.22;
          viewMoving = true;
        } else v[key] = goal[key];
      }
      const simMoving = sim.alpha() > sim.alphaMin();
      if (resized) {
        resized = false;
        if (!touched && !simMoving) fit(true);
      }
      if (simMoving || viewMoving || dirty) {
        const fading = draw();
        dirty = fading;
      }
      if (!touched && simMoving && sim.alpha() < 0.25 && sim.alpha() > 0.2) fit();
      raf = requestAnimationFrame(frame);
    };
    sim.on("tick", () => (dirty = true));
    sim.on("end", () => {
      nodes.forEach((n) => positions.set(n.rel, { x: n.x!, y: n.y! }));
      if (!touched) fit();
    });
    if (nodes.every((n) => positions.has(n.rel))) fit(true);
    raf = requestAnimationFrame(frame);

    const onMove = (e: PointerEvent) => {
      if (drag) {
        const dx = e.clientX - drag.sx;
        const dy = e.clientY - drag.sy;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        if (drag.node) {
          const p = toWorld(e.clientX, e.clientY);
          drag.node.fx = p.x;
          drag.node.fy = p.y;
          sim.alphaTarget(0.25).restart();
        } else if (drag.rotate) {
          const r = el.getBoundingClientRect();
          const cx = r.left + W() / 2;
          const cy = r.top + H() / 2;
          const a0 = Math.atan2(drag.sy - cy, drag.sx - cx);
          const a1 = Math.atan2(e.clientY - cy, e.clientX - cx);
          goal.rot = drag.rot0 + (a1 - a0);
          v.rot = goal.rot;
          // Keep the same point centred while turning.
          const c = Math.cos(a1 - a0);
          const sn = Math.sin(a1 - a0);
          goal.x = v.x = drag.gx * c - drag.gy * sn;
          goal.y = v.y = drag.gx * sn + drag.gy * c;
        } else {
          fling = { vx: e.clientX - drag.lx, vy: e.clientY - drag.ly };
          goal.x = v.x = drag.gx + dx;
          goal.y = v.y = drag.gy + dy;
        }
        drag.lx = e.clientX;
        drag.ly = e.clientY;
        dirty = true;
        return;
      }
      const h = pick(e.clientX, e.clientY);
      if (h !== hover) {
        hover = h;
        el.style.cursor = h ? "pointer" : "grab";
        dirty = true;
      }
    };
    const onDown = (e: PointerEvent) => {
      touched = true;
      fling = { vx: 0, vy: 0 };
      el.setPointerCapture(e.pointerId);
      const rotate = e.shiftKey || e.button === 2;
      drag = { node: rotate ? undefined : (pick(e.clientX, e.clientY) ?? undefined), sx: e.clientX, sy: e.clientY, gx: v.x, gy: v.y, rot0: v.rot, rotate, moved: false, lx: e.clientX, ly: e.clientY };
      if (!drag.node) el.style.cursor = rotate ? "alias" : "grabbing";
    };
    const onUp = () => {
      if (drag?.node) {
        if (!drag.moved) onOpenRef.current(drag.node.rel);
        drag.node.fx = null;
        drag.node.fy = null;
        sim.alphaTarget(0);
      } else if (drag && !drag.moved) {
        fling = { vx: 0, vy: 0 };
      }
      drag = null;
      el.style.cursor = hover ? "pointer" : "grab";
    };
    const zoomAt = (factor: number, cx?: number, cy?: number) => {
      touched = true;
      const r = el.getBoundingClientRect();
      const mx = (cx ?? r.left + W() / 2) - r.left - W() / 2;
      const my = (cy ?? r.top + H() / 2) - r.top - H() / 2;
      const k = Math.min(8, Math.max(0.05, goal.k * factor));
      goal.x = mx - ((mx - goal.x) * k) / goal.k;
      goal.y = my - ((my - goal.y) * k) / goal.k;
      goal.k = k;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY);
    };
    const onLeave = () => {
      if (hover && !drag) {
        hover = null;
        dirty = true;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, .cm-editor, .agent")) return;
      const step = e.shiftKey ? 120 : 40;
      if (e.key === "+" || e.key === "=") zoomAt(1.25);
      else if (e.key === "-") zoomAt(0.8);
      else if (e.key === "ArrowLeft" && !e.altKey) goal.x += step;
      else if (e.key === "ArrowRight" && !e.altKey) goal.x -= step;
      else if (e.key === "ArrowUp") goal.y += step;
      else if (e.key === "ArrowDown") goal.y -= step;
      else return;
      touched = true;
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", onKey);
    const ro = new ResizeObserver(size);
    ro.observe(el.parentElement!);

    let animTimer = 0;
    api2.current = {
      fit: () => {
        touched = false;
        fit();
      },
      rotate: (d) => {
        touched = true;
        const c = Math.cos(d);
        const sn = Math.sin(d);
        const gx = goal.x;
        const gy = goal.y;
        goal.rot += d;
        goal.x = gx * c - gy * sn;
        goal.y = gx * sn + gy * c;
      },
      reheat: () => {
        applyForces();
        nodes.forEach((n) => (n.colour = colourOf(n)));
        sim.alpha(Math.max(sim.alpha(), 0.35)).restart();
        dirty = true;
      },
      redraw: () => {
        nodes.forEach((n) => (n.colour = colourOf(n)));
        dirty = true;
      },
    };
    // Animate: notes appear in the order they were last changed.
    const startAnimate = () => {
      const order = [...nodes].sort((a, b) => a.mtime - b.mtime);
      visible = new Set();
      let i = 0;
      const per = Math.max(1, Math.ceil(order.length / 120));
      const step = () => {
        for (let j = 0; j < per && i < order.length; j++) visible.add(order[i++]);
        dirty = true;
        sim.alpha(Math.max(sim.alpha(), 0.3)).restart();
        if (i < order.length) animTimer = window.setTimeout(step, 40);
      };
      step();
    };
    (api2.current as unknown as { animate: () => void }).animate = startAnimate;

    return () => {
      alive = false;
      window.clearTimeout(animTimer);
      cancelAnimationFrame(raf);
      sim.stop();
      nodes.forEach((n) => positions.set(n.rel, { x: n.x!, y: n.y! }));
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, tracks]);

  // Forces and look change live, without rebuilding.
  useEffect(() => {
    api2.current?.reheat();
  }, [settings.center, settings.repel, settings.linkForce, settings.linkDistance, settings.nodeSize]);
  useEffect(() => {
    api2.current?.redraw();
  }, [settings.groups, settings.byTrack, settings.arrows, settings.textFade, settings.linkWidth]);
  useEffect(() => {
    if (animating) (api2.current as unknown as { animate?: () => void })?.animate?.();
  }, [animating]);

  const section = (name: string, body: React.ReactNode) => (
    <div className="gs-section">
      <button className="gs-head" onClick={() => setOpen({ ...open, [name]: !open[name] })}>
        {open[name] ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {name}
      </button>
      {open[name] && <div className="gs-body">{body}</div>}
    </div>
  );

  return (
    <div className="graph-wrap">
      <div className="graph-bar">
        <div className="segmented">
          {current && (
            <button className={scope === "track" ? "on" : ""} onClick={() => setScope("track")}>
              {current.name}
            </button>
          )}
          <button className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>
            Whole vault
          </button>
          {canLocal && (
            <button className={scope === "local" ? "on" : ""} onClick={() => setScope("local")}>
              This note
            </button>
          )}
        </div>
        <span className="saved">
          {stats.nodes} notes · {stats.links} links
        </span>
        <span className="spacer" />
        <button className="icon-btn" title="Turn left (or Shift-drag / right-drag to rotate)" onClick={() => api2.current?.rotate(-Math.PI / 12)}>
          <RotateCcw size={16} />
        </button>
        <button className="icon-btn" title="Turn right" onClick={() => api2.current?.rotate(Math.PI / 12)}>
          <RotateCw size={16} />
        </button>
        <button className="icon-btn" title="Fit everything in view" onClick={() => api2.current?.fit()}>
          <Maximize2 size={16} />
        </button>
        <button className="icon-btn" title="Animate: notes appear in the order they changed" onClick={() => setAnimating((n) => n + 1)}>
          <Play size={16} />
        </button>
        <button className={`icon-btn ${panel ? "on" : ""}`} title="Graph settings" onClick={() => setPanel(!panel)}>
          <Settings2 size={16} />
        </button>
      </div>
      <div className="graph-canvas">
        <canvas ref={canvas} />
        {panel && (
          <div className="graph-settings">
            <div className="gs-top">
              <button className="btn small ghost" onClick={() => setSettings(() => (localStorage.setItem(KEY, JSON.stringify(DEFAULTS)), DEFAULTS))}>
                Restore defaults
              </button>
              <button className="icon-btn" onClick={() => setPanel(false)}>
                <X size={15} />
              </button>
            </div>
            {section(
              "Filters",
              <>
                <input className="graph-search" placeholder="Search files… (path: or file:)" value={settings.search} onChange={(e) => set({ search: e.target.value })} />
                <Toggle label="Attachments" value={settings.attachments} onChange={(v) => set({ attachments: v })} />
                <Toggle label="Existing files only" value={settings.existingOnly} onChange={(v) => set({ existingOnly: v })} />
                <Toggle label="Orphans" value={settings.orphans} onChange={(v) => set({ orphans: v })} />
                {scope === "local" && <Slider label={`Depth ${settings.depth}`} value={settings.depth} min={1} max={5} step={1} onChange={(v) => set({ depth: v })} />}
              </>,
            )}
            {section(
              "Groups",
              <>
                <Toggle label="Colour by Track" value={settings.byTrack} onChange={(v) => set({ byTrack: v })} />
                {settings.groups.map((g, i) => (
                  <div key={i} className="gs-group">
                    <input type="color" value={g.colour} onChange={(e) => set({ groups: settings.groups.map((x, j) => (j === i ? { ...x, colour: e.target.value } : x)) })} />
                    <input className="graph-search" placeholder="path:questions" value={g.query} onChange={(e) => set({ groups: settings.groups.map((x, j) => (j === i ? { ...x, query: e.target.value } : x)) })} />
                    <button className="icon-btn" onClick={() => set({ groups: settings.groups.filter((_, j) => j !== i) })}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button className="btn small" onClick={() => set({ groups: [...settings.groups, { query: "", colour: GROUP_COLOURS[settings.groups.length % GROUP_COLOURS.length] }] })}>
                  New group
                </button>
              </>,
            )}
            {section(
              "Display",
              <>
                <Toggle label="Arrows" value={settings.arrows} onChange={(v) => set({ arrows: v })} />
                <Slider label="Text fade threshold" value={settings.textFade} min={0} max={1} step={0.05} onChange={(v) => set({ textFade: v })} />
                <Slider label="Node size" value={settings.nodeSize} min={0.4} max={3} step={0.1} onChange={(v) => set({ nodeSize: v })} />
                <Slider label="Link thickness" value={settings.linkWidth} min={0.3} max={4} step={0.1} onChange={(v) => set({ linkWidth: v })} />
              </>,
            )}
            {section(
              "Forces",
              <>
                <Slider label="Center force" value={settings.center} min={0} max={1} step={0.02} onChange={(v) => set({ center: v })} />
                <Slider label="Repel force" value={settings.repel} min={0} max={20} step={0.5} onChange={(v) => set({ repel: v })} />
                <Slider label="Link force" value={settings.linkForce} min={0} max={1} step={0.02} onChange={(v) => set({ linkForce: v })} />
                <Slider label="Link distance" value={settings.linkDistance} min={30} max={500} step={5} onChange={(v) => set({ linkDistance: v })} />
              </>,
            )}
          </div>
        )}
      </div>
      <div className="graph-legend">Scroll to zoom · drag to move · Shift-drag or right-drag to rotate · hover to see links · click to open</div>
    </div>
  );
}
