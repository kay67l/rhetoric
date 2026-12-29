import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ArrowLeftRight, Bot, Check, CircleHelp, Group as GroupIcon, Loader2, Maximize, Minus, Pencil, Plus, Redo2, Spline, Star, Trash2, Undo2, X } from "lucide-react";
import { api, type Track } from "../api";
import {
  COLORS,
  aboutOf,
  boxOf,
  colorOf,
  forgetSizes,
  inside,
  mapHtml,
  mapPrompt,
  newId,
  nextStep,
  placeOf,
  questionsOf,
  readMap,
  readQuestions,
  sizeOf,
  tick,
  writeMap,
  type Arrow,
  type ConceptMap,
  type Idea,
} from "../maps";
import { pagesForAgent } from "./ChapterDone";

type Pick = { kind: "idea" | "arrow" | "group"; id: string } | null;
interface View {
  x: number;
  y: number;
  z: number;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Drag =
  | { k: "pan"; sx: number; sy: number; from: View; moved: boolean }
  | { k: "idea"; id: string; sx: number; sy: number; from: ConceptMap; moved: boolean }
  | { k: "group"; id: string; with: string[]; sx: number; sy: number; from: ConceptMap; moved: boolean }
  | { k: "size"; id: string; sx: number; sy: number; from: ConceptMap; moved: boolean }
  | { k: "link"; id: string }
  | { k: "box"; x: number; y: number };

/** In a narrow window the questions lie over the bottom of the board. */
const covered = () => {
  const el = document.querySelector<HTMLElement>(".map-asks");
  return el && getComputedStyle(el).position === "absolute" ? el.offsetHeight : 0;
};
const mid = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const clampZ = (z: number) => Math.min(2.2, Math.max(0.2, z));

/** Where the line from the middle of a box towards `to` leaves the box. */
function edgeOf(b: Box, to: { x: number; y: number }, gap: number) {
  const c = mid(b);
  const [dx, dy] = [to.x - c.x, to.y - c.y];
  const len = Math.hypot(dx, dy) || 1;
  const t = Math.min(dx ? (b.w / 2 + gap) / Math.abs(dx) : Infinity, dy ? (b.h / 2 + gap) / Math.abs(dy) : Infinity);
  return t * len >= len ? { x: c.x + dx * 0.5, y: c.y + dy * 0.5 } : { x: c.x + dx * t, y: c.y + dy * t };
}

/** An arrow between two ideas. One each way: they bend apart. */
function route(a: Box, b: Box, bend: number) {
  const [p, q] = [mid(a), mid(b)];
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  const len = Math.hypot(dx, dy) || 1;
  const c = { x: (p.x + q.x) / 2 - (dy / len) * bend * 2, y: (p.y + q.y) / 2 + (dx / len) * bend * 2 };
  const s = edgeOf(a, bend ? c : q, 3);
  const e = edgeOf(b, bend ? c : p, 7);
  const m = bend ? { x: s.x / 4 + c.x / 2 + e.x / 4, y: s.y / 4 + c.y / 2 + e.y / 4 } : { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 };
  const back = bend ? c : s;
  const turn = Math.atan2(e.y - back.y, e.x - back.x);
  const away = Math.atan2(s.y - (bend ? c.y : e.y), s.x - (bend ? c.x : e.x)); // for a line with an arrow at both ends
  return { s, away, d: bend ? `M${s.x},${s.y} Q${c.x},${c.y} ${e.x},${e.y}` : `M${s.x},${s.y} L${e.x},${e.y}`, m, e, turn };
}

function head({ x, y }: { x: number; y: number }, turn: number, size: number) {
  const at = (a: number, r: number) => `${x + Math.cos(turn + a) * r},${y + Math.sin(turn + a) * r}`;
  return `${at(0, size * 0.55)} ${at(2.62, size)} ${at(Math.PI, size * 0.5)} ${at(-2.62, size)}`;
}

/** The reader's own map of a topic. The agent asks about it, it never draws on it. */
export default function MapEditor({ rel, track, onAsk }: { rel: string; track?: Track; onAsk: (prompt: string, track?: Track) => void }) {
  const [map, setMapState] = useState<ConceptMap | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const [pick, setPick] = useState<Pick>(null);
  const [editing, setEditing] = useState<{ id: string; text: string; fresh?: boolean; then?: string } | null>(null);
  const [link, setLink] = useState<{ from: string; x: number; y: number; over?: string } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [grouping, setGrouping] = useState(false);
  const [typed, setTyped] = useState("");
  const [asks, setAsks] = useState("");
  const [showAsks, setShowAsks] = useState(true);
  const [asked, setAsked] = useState<"" | "reading" | "waiting">("");
  const [lit, setLit] = useState<Pick>(null);
  const board = useRef<HTMLDivElement>(null);
  const now = useRef<ConceptMap | null>(null);
  const drag = useRef<Drag | null>(null);
  const past = useRef<ConceptMap[]>([]);
  const future = useRef<ConceptMap[]>([]);
  const [, bump] = useState(0);
  const viewNow = useRef(view);
  viewNow.current = view;

  /* ---------- the file ---------- */

  const saved = useRef(""); // the file as it is, as far as we know
  const timer = useRef(0);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (!now.current) return;
    const text = writeMap(now.current);
    if (text === saved.current) return;
    saved.current = text;
    void api.writeText(rel, text).catch((e) => setError(`This map could not be saved: ${String(e)}`));
  }, [rel]);
  const show = useCallback((m: ConceptMap) => {
    now.current = m;
    setMapState(m);
  }, []);
  /** Change the map. `before` is what Undo goes back to; without it, it is a step on the way (a drag). */
  const change = useCallback(
    (m: ConceptMap, before?: ConceptMap | null) => {
      if (before) {
        past.current = [...past.current.slice(-99), before];
        future.current = [];
        bump((n) => n + 1);
      }
      show(m);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 500);
    },
    [show, flush],
  );
  const edit = useCallback((f: (m: ConceptMap) => ConceptMap) => now.current && change(f(now.current), now.current), [change]);
  const undo = (back: boolean) => {
    const [from, to] = back ? [past, future] : [future, past];
    const m = from.current.pop();
    if (!m || !now.current) return;
    to.current.push(now.current);
    setPick(null);
    setEditing(null);
    change(m);
    bump((n) => n + 1);
  };

  const fit = useCallback((m: ConceptMap | null = now.current) => {
    const r = board.current?.getBoundingClientRect();
    if (!r || !m) return;
    const all: Box[] = [...m.ideas.map(boxOf), ...m.groups];
    if (!all.length) return setView({ x: r.width / 2, y: r.height / 2 - 30, z: 1 });
    const [x0, y0] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y - (all.length > m.ideas.length ? 24 : 0)))];
    const [x1, y1] = [Math.max(...all.map((b) => b.x + b.w)), Math.max(...all.map((b) => b.y + b.h))];
    // room for the hint above, and for the box or the questions below
    const [top, w] = [r.width < 760 ? 104 : 78, r.width - 70];
    const h = Math.max(120, r.height - top - Math.max(92, covered() + 24));
    const z = clampZ(Math.min(1.1, w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0)));
    setView({ z, x: r.width / 2 - ((x0 + x1) / 2) * z, y: top + h / 2 - ((y0 + y1) / 2) * z });
  }, []);
  // The board gets smaller when the agent or its questions come up beside it: keep the map in sight.
  const opened = !!map;
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    let was = el.clientWidth;
    const look = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - was) < 60) return;
      was = el.clientWidth;
      fit();
    });
    look.observe(el);
    return () => look.disconnect();
  }, [opened, fit]);

  useEffect(() => {
    let alive = true;
    const load = async (first: boolean) => {
      const text = await api.readText(rel);
      if (!alive || (!first && (text === saved.current || timer.current))) return;
      const m = readMap(text);
      saved.current = text;
      show(m);
      if (first) requestAnimationFrame(() => alive && fit(m));
    };
    const questions = () => api.readText(questionsOf(rel)).then((t) => alive && setAsks(t), () => alive && setAsks(""));
    load(true).catch((e) => alive && setError(e instanceof SyntaxError ? "This file isn't a map that Rhetoric can read." : String(e)));
    void questions();
    // letters that arrive late have other sizes (the ones of a formula, for example)
    const again = () => alive && (forgetSizes(), bump((n) => n + 1));
    void document.fonts?.ready.then(again);
    document.fonts?.addEventListener("loadingdone", again);
    const un = listen<string[]>("vault://changed", (e) => {
      if (e.payload.includes(rel)) void load(false).catch(() => undefined); // drawn on in Obsidian, or half written: the next change reads it again
      if (e.payload.includes(questionsOf(rel))) {
        void questions();
        setAsked("");
        setShowAsks(true);
      }
    });
    return () => {
      alive = false;
      document.fonts?.removeEventListener("loadingdone", again);
      void un.then((f) => f());
    };
  }, [rel, show, fit]);
  useEffect(() => flush, [flush]); // leaving: save at once

  /* ---------- drawing ---------- */

  const at = (e: { clientX: number; clientY: number }) => {
    const r = board.current!.getBoundingClientRect();
    const v = viewNow.current;
    return { x: (e.clientX - r.left - v.x) / v.z, y: (e.clientY - r.top - v.y) / v.z };
  };
  const free = (text: string, main = false) => {
    const r = board.current!.getBoundingClientRect();
    const c = at({ clientX: r.left + r.width / 2, clientY: r.top + r.height * 0.45 });
    const s = sizeOf({ text, main });
    const taken = now.current!.ideas.map(boxOf);
    const clear = (x: number, y: number) => taken.every((b) => x + s.w + 26 < b.x || x > b.x + b.w + 26 || y + s.h + 22 < b.y || y > b.y + b.h + 22);
    for (let i = 0; i < 400; i++) {
      const turn = i * 2.4; // round and round, further out each time
      const far = 24 * Math.sqrt(i);
      const [x, y] = [c.x - s.w / 2 + Math.cos(turn) * far * 1.7, c.y - s.h / 2 + Math.sin(turn) * far];
      if (clear(x, y)) return { x: Math.round(x), y: Math.round(y) };
    }
    return { x: c.x, y: c.y };
  };
  const add = (text: string) => {
    if (!text.trim() || !now.current) return;
    const idea: Idea = { id: newId(), text: text.trim(), ...free(text.trim()) };
    edit((m) => ({ ...m, ideas: [...m.ideas, idea] }));
    setPick(null);
  };
  const setIdea = (id: string, p: Partial<Idea>) =>
    edit((m) => ({
      ...m,
      ideas: m.ideas.map((i) => {
        if (i.id !== id) return i;
        const next = { ...i, ...p };
        // new words need another box than the one Obsidian gave it
        if (p.text !== undefined && i.rest) next.rest = Object.fromEntries(Object.entries(i.rest).filter(([k]) => k !== "width" && k !== "height"));
        // it grows and shrinks round its middle
        const [a, b] = [boxOf(i), boxOf(next)];
        return { ...next, x: next.x + (a.w - b.w) / 2, y: next.y + (a.h - b.h) / 2 };
      }),
    }));
  const setArrow = (id: string, p: Partial<Arrow>) => edit((m) => ({ ...m, arrows: m.arrows.map((a) => (a.id === id ? { ...a, ...p } : a)) }));
  const remove = (p: Pick) => {
    if (!p) return;
    edit((m) =>
      p.kind === "idea"
        ? { ...m, ideas: m.ideas.filter((i) => i.id !== p.id), arrows: m.arrows.filter((a) => a.from !== p.id && a.to !== p.id) }
        : p.kind === "arrow"
          ? { ...m, arrows: m.arrows.filter((a) => a.id !== p.id) }
          : { ...m, groups: m.groups.filter((g) => g.id !== p.id) },
    );
    setPick(null);
  };
  const join = (from: string, to: string) => {
    if (from === to || !now.current) return;
    const there = now.current.arrows.find((a) => a.from === from && a.to === to);
    const id = there?.id ?? newId();
    if (!there) edit((m) => ({ ...m, arrows: [...m.arrows, { id, from, to, label: "" }] }));
    setPick({ kind: "arrow", id });
  };
  const doneEditing = (keep: boolean) => {
    const e = editing;
    if (!e) return;
    setEditing(null);
    const text = e.text.trim();
    if (keep && text) {
      if (text !== now.current?.ideas.find((i) => i.id === e.id)?.text) setIdea(e.id, { text });
      if (e.then) setPick({ kind: "arrow", id: e.then });
    } else if (e.fresh) {
      const back = past.current.pop();
      if (back) change(back);
      setPick(null);
    }
  };
  const fresh = (x: number, y: number, from?: string) => {
    const s = sizeOf({ text: "" });
    const id = newId();
    const arrow = from ? newId() : undefined;
    edit((m) => ({ ...m, ideas: [...m.ideas, { id, text: "", x: x - s.w / 2, y: y - s.h / 2 }], arrows: arrow ? [...m.arrows, { id: arrow, from: from!, to: id, label: "" }] : m.arrows }));
    setPick(null);
    setEditing({ id, text: "", fresh: true, then: arrow });
  };

  const down = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (e.button > 1 || !map || t.closest("input, textarea, button:not([data-handle]), .map-tools, .map-bar")) return;
    board.current!.focus({ preventScroll: true });
    const s = { sx: e.clientX, sy: e.clientY, from: map, moved: false };
    const id = (k: string) => t.closest<HTMLElement>(`[data-${k}]`)?.dataset[k];
    const [handle, idea, arrow, size, group] = [id("handle"), id("idea"), id("arrow"), id("size"), id("group")];
    const p = at(e);
    setLit(null);
    if (e.button === 1) drag.current = { k: "pan", ...s, from: view };
    else if (grouping) {
      drag.current = { k: "box", ...p };
      setBox({ ...p, w: 0, h: 0 });
    } else if (handle) {
      drag.current = { k: "link", id: handle };
      setLink({ from: handle, ...p });
    } else if (idea) {
      drag.current = { k: "idea", id: idea, ...s };
      setPick({ kind: "idea", id: idea });
    } else if (arrow) {
      setPick({ kind: "arrow", id: arrow });
      return;
    } else if (size) drag.current = { k: "size", id: size, ...s };
    else if (group) {
      const g = map.groups.find((x) => x.id === group)!;
      drag.current = { k: "group", id: group, with: map.ideas.filter((i) => inside(g, i)).map((i) => i.id), ...s };
      setPick({ kind: "group", id: group });
    } else {
      drag.current = { k: "pan", ...s, from: view };
      setPick(null);
    }
    board.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (d.k === "box") return setBox({ x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) });
    if (d.k === "link") {
      const over = now.current!.ideas.find((i) => {
        const b = boxOf(i);
        return i.id !== d.id && p.x > b.x - 8 && p.x < b.x + b.w + 8 && p.y > b.y - 8 && p.y < b.y + b.h + 8;
      })?.id;
      return setLink({ from: d.id, ...p, over });
    }
    const [dx, dy] = [e.clientX - d.sx, e.clientY - d.sy];
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    if (d.k === "pan") return setView({ ...d.from, x: d.from.x + dx, y: d.from.y + dy });
    const [mx, my] = [dx / view.z, dy / view.z];
    if (d.k === "idea") change({ ...d.from, ideas: d.from.ideas.map((i) => (i.id === d.id ? { ...i, x: i.x + mx, y: i.y + my } : i)) });
    else if (d.k === "group")
      change({ ...d.from, groups: d.from.groups.map((g) => (g.id === d.id ? { ...g, x: g.x + mx, y: g.y + my } : g)), ideas: d.from.ideas.map((i) => (d.with.includes(i.id) ? { ...i, x: i.x + mx, y: i.y + my } : i)) });
    else change({ ...d.from, groups: d.from.groups.map((g) => (g.id === d.id ? { ...g, w: Math.max(90, g.w + mx), h: Math.max(70, g.h + my) } : g)) });
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    bump((n) => n + 1); // the little bar comes back
    if (d.k === "link") {
      const over = link?.over;
      const from = now.current!.ideas.find((i) => i.id === d.id);
      const p = at(e);
      setLink(null);
      if (over) join(d.id, over);
      else if (from) {
        const b = boxOf(from);
        if (p.x < b.x - 30 || p.x > b.x + b.w + 30 || p.y < b.y - 30 || p.y > b.y + b.h + 30) fresh(p.x, p.y, d.id); // dropped on nothing: a new idea goes there
      }
    } else if (d.k === "box") {
      const b = box;
      setBox(null);
      setGrouping(false);
      if (!b || b.w < 60 || b.h < 50) return;
      const id = newId();
      edit((m) => ({ ...m, groups: [...m.groups, { id, ...b, label: "", color: String((m.groups.length % 6) + 1) }] }));
      setPick({ kind: "group", id });
    } else if (d.k !== "pan" && d.moved) {
      past.current = [...past.current.slice(-99), d.from];
      future.current = [];
      bump((n) => n + 1);
    }
  };
  const twice = (e: React.MouseEvent) => {
    // the board holds the pointer while it is down, so the event itself always names the board
    const t = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (!t || !board.current!.contains(t) || t.closest("input, textarea, button, .map-tools, .map-bar") || !map) return;
    const id = t.closest<HTMLElement>("[data-idea]")?.dataset.idea;
    const idea = map.ideas.find((i) => i.id === id);
    if (idea) !idea.rest?.type && setEditing({ id: idea.id, text: idea.text });
    else if (!t.closest("[data-arrow]")) {
      const p = at(e);
      fresh(p.x, p.y);
    }
  };

  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    const r = board.current!.getBoundingClientRect();
    const [x, y] = [cx ?? r.width / 2, cy ?? r.height / 2];
    setView((v) => {
      const z = clampZ(v.z * f);
      return { z, x: x - ((x - v.x) / v.z) * z, y: y - ((y - v.y) / v.z) * z };
    });
  }, []);
  const ready = !!map;
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setView((v) => ({ ...v, x: v.x - e.deltaX }));
      else zoomAt(Math.exp(-Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 30 : e.deltaY)) * 0.0016), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt, ready]);

  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, [contenteditable]") || !(t === document.body || t.closest(".map-editor"))) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && k === "z") undo(!e.shiftKey);
    else if (ctrl && k === "y") undo(false);
    else if ((e.key === "Delete" || e.key === "Backspace") && pick) remove(pick);
    else if (e.key === "Enter" && pick?.kind === "idea" && !t.closest("button")) {
      const i = map?.ideas.find((x) => x.id === pick.id);
      if (i && !i.rest?.type) setEditing({ id: i.id, text: i.text });
    } else if (e.key === "Escape") (setPick(null), setGrouping(false), setLit(null));
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  /* ---------- the agent's questions ---------- */

  const list = useMemo(() => readQuestions(asks), [asks]);
  const places = useMemo(() => (map ? list.map((q) => placeOf(map, q.where)) : []), [list, map]);
  const openAsks = list.filter((q) => !q.done).length;
  const sheet = showAsks && list.length > 0;
  useEffect(() => {
    if (sheet && covered()) fit();
  }, [sheet, fit]);
  const marked = new Set(places.filter((p, i) => p && !list[i].done).map((p) => `${p!.kind}:${p!.id}`));
  const question = async () => {
    if (!now.current || asked === "reading") return;
    flush();
    setAsked("reading");
    setShowAsks(true);
    const about = aboutOf(rel, now.current, track);
    try {
      const pages = await pagesForAgent(about).catch(() => "my notes and sources in this Track.");
      onAsk(await mapPrompt(rel, now.current, about.title, pages, list.length > 0), track);
      setAsked("waiting");
    } catch (e) {
      setError(String(e));
      setAsked("");
    }
  };
  const goTo = (p: Pick) => {
    setLit(p);
    if (!p || !map) return;
    const r = board.current!.getBoundingClientRect();
    const boxes = p.kind === "arrow" ? map.arrows.filter((a) => a.id === p.id).flatMap((a) => map.ideas.filter((i) => i.id === a.from || i.id === a.to).map(boxOf)) : p.kind === "idea" ? map.ideas.filter((i) => i.id === p.id).map(boxOf) : map.groups.filter((g) => g.id === p.id);
    if (!boxes.length) return;
    const [x0, y0] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
    const [x1, y1] = [Math.max(...boxes.map((b) => b.x + b.w)), Math.max(...boxes.map((b) => b.y + b.h))];
    const [top, end] = [r.width < 760 ? 104 : 64, r.height - Math.max(80, covered() + 14)];
    if (x0 * view.z + view.x > 10 && x1 * view.z + view.x < r.width - 10 && y0 * view.z + view.y > top && y1 * view.z + view.y < end) return;
    const z = clampZ(Math.min(view.z, (r.width - 40) / (x1 - x0), Math.max(60, end - top) / (y1 - y0)));
    setView({ z, x: r.width / 2 - ((x0 + x1) / 2) * z, y: (top + end) / 2 - ((y0 + y1) / 2) * z });
  };

  /* ---------- on screen ---------- */

  const boxes = new Map(map?.ideas.map((i) => [i.id, editing?.id === i.id ? { ...boxOf(i), ...growing(i, editing.text) } : boxOf(i)]) ?? []);
  const lines = (map?.arrows ?? []).flatMap((a) => {
    const [p, q] = [boxes.get(a.from), boxes.get(a.to)];
    if (!p || !q) return [];
    return [{ a, ...route(p, q, map!.arrows.some((b) => b.from === a.to && b.to === a.from) ? 26 : 0) }];
  });
  const screen = (x: number, y: number) => ({ left: x * view.z + view.x, top: y * view.z + view.y });
  const title = map ? aboutOf(rel, map, track).title : "";

  const tools = (() => {
    if (!pick || !map || drag.current || editing) return null;
    const colours = (now: string | undefined, set: (c?: string) => void) => (
      <span className="map-colours">
        {[undefined, ...Object.keys(COLORS)].map((c) => (
          <button key={c ?? "none"} className={(now ?? undefined) === c ? "on" : ""} style={{ ["--c" as string]: c ? COLORS[c] : "var(--panel)" }} title={c ? "Colour" : "No colour"} onClick={() => set(c)} />
        ))}
      </span>
    );
    if (pick.kind === "idea") {
      const i = map.ideas.find((x) => x.id === pick.id);
      if (!i) return null;
      const b = boxOf(i);
      return {
        at: screen(b.x + b.w / 2, b.y),
        below: screen(0, b.y + b.h).top,
        clear: [] as Box[],
        body: (
          <>
            {!i.rest?.type && (
              <>
                <button className={`icon-btn ${i.main ? "on" : ""}`} title={i.main ? "Make it like the others" : "Make it stand out: the most important idea"} onClick={() => setIdea(i.id, { main: !i.main })}>
                  <Star size={15} />
                </button>
                <button className="icon-btn" title="Change the words (Enter)" onClick={() => setEditing({ id: i.id, text: i.text })}>
                  <Pencil size={14} />
                </button>
              </>
            )}
            {colours(i.color, (color) => setIdea(i.id, { color }))}
            <button className="icon-btn" title="Delete (Del)" onClick={() => remove(pick)}>
              <Trash2 size={14} />
            </button>
          </>
        ),
      };
    }
    if (pick.kind === "arrow") {
      const l = lines.find((x) => x.a.id === pick.id);
      if (!l) return null;
      return {
        at: screen(l.m.x, l.m.y - 12),
        below: screen(0, l.m.y + 12).top,
        clear: [boxes.get(l.a.from)!, boxes.get(l.a.to)!],
        body: (
          <>
            <Words key={l.a.id} value={l.a.label} placeholder="causes, needs, is part of…" onDone={(label) => label !== l.a.label && setArrow(l.a.id, { label })} onLeave={() => setPick(null)} />
            <button className="icon-btn" title="Turn it round" onClick={() => setArrow(l.a.id, { from: l.a.to, to: l.a.from })}>
              <ArrowLeftRight size={15} />
            </button>
            <button className={`icon-btn ${l.a.strong ? "on" : ""}`} title={l.a.strong ? "Make it thin again" : "Make it thick: this link matters most"} onClick={() => setArrow(l.a.id, { strong: !l.a.strong || undefined })}>
              <Spline size={15} />
            </button>
            <button className="icon-btn" title="Delete (Del)" onClick={() => remove(pick)}>
              <Trash2 size={14} />
            </button>
          </>
        ),
      };
    }
    const g = map.groups.find((x) => x.id === pick.id);
    if (!g) return null;
    const setGroup = (p: { label?: string; color?: string }) => edit((m) => ({ ...m, groups: m.groups.map((x) => (x.id === g.id ? { ...x, ...p } : x)) }));
    return {
      at: screen(g.x + g.w / 2, g.y - 24),
      below: screen(0, g.y + g.h).top,
      clear: [] as Box[],
      body: (
        <>
          <Words key={g.id} value={g.label} placeholder="What do they share?" onDone={(label) => label !== g.label && setGroup({ label })} onLeave={() => setPick(null)} />
          {colours(g.color, (color) => setGroup({ color }))}
          <button className="icon-btn" title="Take the group away, keep the ideas" onClick={() => remove(pick)}>
            <Trash2 size={14} />
          </button>
        </>
      ),
    };
  })();

  // The little bar stays inside the board, however wide it is.
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [el, r] = [bar.current, board.current];
    if (!el || !r || !tools) return;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const [lo, hi, wide] = [56, r.clientHeight - h - 70, r.clientWidth - w - 8];
    const inX = (x: number) => Math.max(8, Math.min(wide, x));
    const [above, below, mid] = [tools.at.top - h - 12, tools.below + 12, tools.at.left - w / 2];
    // Above it, else below it; for an arrow also a little aside, so that both of its ideas can be read.
    const covers = (x: number, y: number) =>
      tools.clear.some((b) => {
        const [a, z] = [screen(b.x, b.y), screen(b.x + b.w, b.y + b.h)];
        return x < z.left + 4 && x + w > a.left - 4 && y < z.top + 4 && y + h > a.top - 4;
      });
    const spots = [0, -0.3, 0.3, -0.6, 0.6, -0.9, 0.9].flatMap((side) => [above, below].map((y) => ({ x: inX(mid + side * w), y }))).filter((p) => p.y >= lo && p.y <= hi);
    const spot = spots.find((p) => !covers(p.x, p.y)) ?? spots[0] ?? { x: inX(mid), y: Math.max(lo, Math.min(hi, above)) };
    el.style.left = `${spot.x}px`;
    el.style.top = `${spot.y}px`;
  });

  if (error && !map) return <div className="page-wrap error">{error}</div>;
  if (!map) return <div className="page-wrap empty">Opening your map…</div>;
  const wordy = map.ideas.filter((i) => !i.rest?.type && i.text.split(/\s+/).length > 7).length;

  return (
    <div className="map-editor">
      <div className={`map-board ${grouping ? "grouping" : ""} ${link ? "linking" : ""}`} ref={board} tabIndex={-1} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={twice} style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${26 * view.z}px ${26 * view.z}px` }}>
        <div className="map-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          {map.groups.map((g) => (
            <div key={g.id} data-group={g.id} className={`map-group ${pick?.id === g.id ? "on" : ""} ${lit?.id === g.id ? "lit" : ""}`} style={{ left: g.x, top: g.y, width: g.w, height: g.h, ["--c" as string]: colorOf(g.color) ?? "var(--muted)" }}>
              <span>{g.label || "Group"}</span>
              <i data-size={g.id} />
            </div>
          ))}
          <svg className="map-lines">
            {lines.map(({ a, d, s, away, e, turn }) => (
              <g key={a.id} data-arrow={a.id} className={`${pick?.id === a.id ? "on" : ""} ${lit?.id === a.id ? "lit" : ""} ${a.strong ? "strong" : ""}`}>
                <path d={d} className="hit" />
                <path d={d} className="ink" />
                {a.rest?.toEnd !== "none" && <polygon points={head(e, turn, a.strong ? 15 : 12)} />}
                {a.rest?.fromEnd === "arrow" && <polygon points={head(s, away, a.strong ? 15 : 12)} />}
              </g>
            ))}
            {link && boxes.get(link.from) && (() => {
              const to = link.over ? boxes.get(link.over)! : { x: link.x, y: link.y, w: 0, h: 0 };
              const r = route(boxes.get(link.from)!, to, 0);
              return (
                <g className="on">
                  <path d={r.d} className="ink" />
                  <polygon points={head(r.e, r.turn, 12)} />
                </g>
              );
            })()}
          </svg>
          {lines.map(({ a, m }) =>
            a.label || marked.has(`arrow:${a.id}`) ? (
              <div key={a.id} data-arrow={a.id} className={`map-word ${pick?.id === a.id ? "on" : ""} ${lit?.id === a.id ? "lit" : ""}`} style={{ left: m.x, top: m.y }}>
                {a.label && <span dangerouslySetInnerHTML={{ __html: mapHtml(a.label) }} />}
                {marked.has(`arrow:${a.id}`) && <CircleHelp size={15} className="map-q" />}
              </div>
            ) : null,
          )}
          {map.ideas.map((i) => {
            const b = boxes.get(i.id)!;
            const mine = editing?.id === i.id;
            return (
              <div
                key={i.id}
                data-idea={i.id}
                className={`map-idea ${i.main ? "main" : ""} ${pick?.id === i.id ? "on" : ""} ${lit?.id === i.id ? "lit" : ""} ${link?.over === i.id ? "over" : ""} ${colorOf(i.color) ? "tinted" : ""} ${i.rest?.width ? "sized" : ""}`}
                style={{ left: b.x, top: b.y, width: b.w, height: b.h, ["--c" as string]: colorOf(i.color) ?? "var(--accent)" }}
              >
                {mine ? (
                  <textarea
                    autoFocus
                    value={editing.text}
                    placeholder="An idea"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                    onBlur={() => doneEditing(true)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), doneEditing(true));
                      else if (e.key === "Escape") doneEditing(false);
                    }}
                  />
                ) : (
                  <span dangerouslySetInnerHTML={{ __html: mapHtml(i.text) }} />
                )}
                {marked.has(`idea:${i.id}`) && <CircleHelp size={16} className="map-q" />}
                {!mine && ["top", "right", "bottom", "left"].map((s) => <button key={s} data-handle={i.id} className={`map-handle ${s}`} title="Drag to another idea to draw an arrow" tabIndex={-1} />)}
              </div>
            );
          })}
          {box && <div className="map-box" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
        </div>

        <div className="map-hint" role="status" dangerouslySetInnerHTML={{ __html: mapHtml(grouping ? "Draw a box round the ideas that belong together." : link ? "Let go on another idea, or on an empty place for a new one." : wordy ? "Fewer words work better: say it in two to five." : nextStep(map)) }} />
        {tools && (
          <div className="map-tools" ref={bar} onDoubleClick={(e) => e.stopPropagation()}>
            {tools.body}
          </div>
        )}
        <form
          className="map-bar"
          onSubmit={(e) => {
            e.preventDefault();
            add(typed);
            setTyped("");
          }}
        >
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={map.ideas.length ? "Another idea" : "Type an idea, then Enter"} aria-label="A new idea" maxLength={120} autoFocus={!map.ideas.length} />
          <button className="icon-btn" title="Add the idea" disabled={!typed.trim()}>
            <Plus size={17} />
          </button>
          <i />
          <button type="button" className={`btn small ${grouping ? "primary" : ""}`} aria-label="Group" onClick={() => setGrouping((g) => !g)} title="Draw a box round the ideas that belong together" disabled={map.ideas.length < 2}>
            <GroupIcon size={15} /> <span>Group</span>
          </button>
          <button type="button" className="icon-btn" title="Undo (Ctrl+Z)" disabled={!past.current.length} onClick={() => undo(true)}>
            <Undo2 size={16} />
          </button>
          <button type="button" className="icon-btn" title="Redo (Ctrl+Shift+Z)" disabled={!future.current.length} onClick={() => undo(false)}>
            <Redo2 size={16} />
          </button>
          <i />
          <button type="button" className="icon-btn zoom" title="Smaller" onClick={() => zoomAt(0.8)}>
            <Minus size={16} />
          </button>
          <button type="button" className="icon-btn zoom" title="Larger" onClick={() => zoomAt(1.25)}>
            <Plus size={16} />
          </button>
          <button type="button" className="icon-btn" title="Show the whole map" onClick={() => fit()}>
            <Maximize size={15} />
          </button>
        </form>
        {(!showAsks || (!list.length && !asked)) && (
          <button className="btn primary map-ask" disabled={map.ideas.length < 3 || !!asked} onClick={() => (list.length ? setShowAsks(true) : void question())} title={map.ideas.length < 3 ? "Write down a few ideas first" : "Your agent asks about the weak places in your map. It never draws it for you"}>
            <CircleHelp size={16} /> {list.length ? `${openAsks || "No"} open ${openAsks === 1 ? "question" : "questions"}` : "Question my map"}
          </button>
        )}
        {error && <div className="error map-error">{error}</div>}
      </div>

      {showAsks && (list.length > 0 || asked) && (
        <aside className="map-asks" aria-label="Questions about your map">
          <header>
            <b>{asked ? "Your agent is looking" : openAsks ? "Think these through" : "All thought through"}</b>
            <button className="icon-btn" title="Hide the questions" onClick={() => (asked === "waiting" && setAsked(""), setShowAsks(false))}>
              <X size={16} />
            </button>
          </header>
          {asked && (
            <p className="map-wait">
              <Loader2 size={15} className="spin" /> {asked === "reading" ? "Getting the pages of your book…" : "It compares your map with the topic. The questions appear here."}
            </p>
          )}
          <ul>
            {list.map((q, n) => (
              <li key={q.line} className={`${q.done ? "done" : ""} ${lit && places[n]?.id === lit.id ? "lit" : ""}`}>
                <button
                  className="map-tick"
                  role="checkbox"
                  aria-checked={q.done}
                  title={q.done ? "Open it again" : "I thought about it and changed my map where it was needed"}
                  onClick={() => {
                    const next = tick(asks, q.line, !q.done);
                    setAsks(next);
                    void api.writeText(questionsOf(rel), next).catch(() => undefined);
                  }}
                >
                  {q.done && <Check size={13} strokeWidth={3} />}
                </button>
                <div>
                  {q.where && (
                    <button className="linkish" disabled={!places[n]} onClick={() => goTo(places[n])}>
                      {/^missing$/i.test(q.where) ? "Something is missing" : q.where}
                    </button>
                  )}
                  <span dangerouslySetInnerHTML={{ __html: mapHtml(q.text) }} />
                </div>
              </li>
            ))}
          </ul>
          {!asked && (
            <footer>
              <button className="btn small" onClick={() => void question()}>
                <Bot size={14} /> Question it again
              </button>
              <small>Change your map as you think. {title && "Your agent asks, you draw."}</small>
            </footer>
          )}
        </aside>
      )}
    </div>
  );
}

/** While it is typed in, a box is never smaller than what stands in it. */
const growing = (i: Idea, text: string) => {
  const [s, b] = [sizeOf({ text: text || "An idea", main: i.main }), boxOf(i)];
  return i.rest?.width ? { w: Math.max(b.w, 160), h: Math.max(b.h, 40) } : { w: s.w + 6, h: s.h };
};

/** A line to type in that keeps what was typed when it is left. */
function Words({ value, placeholder, onDone, onLeave }: { value: string; placeholder: string; onDone: (v: string) => void; onLeave: () => void }) {
  const [v, set] = useState(value);
  const last = useRef({ v, onDone });
  last.current = { v, onDone };
  const cancelled = useRef(false);
  // whatever takes this line away, a click beside it included, keeps the words
  useEffect(
    () => () => {
      if (!cancelled.current) last.current.onDone(last.current.v.trim());
    },
    [],
  );
  return (
    <input
      autoFocus
      value={v}
      placeholder={placeholder}
      maxLength={80}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") cancelled.current = true;
        if (e.key === "Enter" || e.key === "Escape") onLeave();
      }}
    />
  );
}
