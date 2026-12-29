import katex from "katex";
import { api, type Track } from "./api";
import { slug } from "./practiceFiles";
import { sourceOf, type Studied } from "./chapter";

/** Maps the reader draws: the ideas of a chapter, grouped and joined by arrows.
 *  A map is an Obsidian canvas (jsoncanvas.org) in <track>/maps/. The agent
 *  only ever asks questions about it: the drawing is where the learning is. */

export interface Idea {
  id: string;
  x: number;
  y: number;
  text: string;
  /** Stands out. A heading in the file, so that Obsidian shows it large too. */
  main?: boolean;
  /** "1" to "6", as in Obsidian. */
  color?: string;
  /** What else the file says about it, kept as it was. */
  rest?: Record<string, unknown>;
}
export interface Group {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  color?: string;
  rest?: Record<string, unknown>;
}
export interface Arrow {
  id: string;
  from: string;
  to: string;
  label: string;
  /** Drawn thick. */
  strong?: boolean;
  rest?: Record<string, unknown>;
}
export interface ConceptMap {
  ideas: Idea[];
  groups: Group[];
  arrows: Arrow[];
  /** A canvas made in Obsidian: what we don't draw (arrows to a group, for example) is kept. */
  rest?: { edges: Record<string, unknown>[]; top: Record<string, unknown> };
  /** What it is about, so that the agent can look it up. */
  about?: { title: string; rel?: string; from?: number; to?: number; pages?: number; notes?: string[] };
}

export const COLORS: Record<string, string> = { "1": "#e5645b", "2": "#e8924a", "3": "#d9b23b", "4": "#3fae78", "5": "#3b9fc4", "6": "#9a72e0" };
export const colorOf = (c?: string) => (c ? (COLORS[c] ?? (/^#[0-9a-f]{3,8}$/i.test(c) ? c : undefined)) : undefined);
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
export const emptyMap = (): ConceptMap => ({ ideas: [], groups: [], arrows: [] });

/* ---------- how big an idea is drawn ---------- */

export const LINE = 21;
const PAD_X = 14;
const PAD_Y = 10;
const WIDEST = 190;
let pen: CanvasRenderingContext2D | null = null;
const seen = new Map<string, { w: number; h: number }>();
const MATH = /\$([^$\n]+)\$/g;
const drawn = new Map<string, string>();
/** The words of an idea, safe to show, with any formula between dollar signs drawn. */
export function mapHtml(text: string): string {
  let html = drawn.get(text);
  if (html === undefined) {
    const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    let at = 0;
    html = "";
    for (const m of text.matchAll(MATH)) {
      html += safe(text.slice(at, m.index)) + katex.renderToString(m[1], { throwOnError: false, output: "html" });
      at = m.index + m[0].length;
    }
    html += safe(text.slice(at));
    if (drawn.size > 2000) drawn.clear();
    drawn.set(text, html);
  }
  return html;
}
let ruler: HTMLElement | null = null;
/** A formula can't be measured letter by letter. */
function measured(i: Pick<Idea, "text" | "main">) {
  ruler ??= document.body.appendChild(Object.assign(document.createElement("div"), { ariaHidden: "true" }));
  ruler.className = `map-idea map-ruler ${i.main ? "main" : ""}`;
  ruler.innerHTML = `<span>${mapHtml(i.text)}</span>`;
  const r = ruler.firstElementChild!.getBoundingClientRect();
  return { w: Math.ceil(Math.max(44, r.width + 4) + PAD_X * 2), h: Math.ceil(r.height + PAD_Y * 2) };
}
/** The right letters have arrived: measure again. */
export const forgetSizes = () => seen.clear();
/** The box round an idea. Worked out, not measured, so that arrows meet it exactly. */
export function sizeOf(i: Pick<Idea, "text" | "main">): { w: number; h: number } {
  const key = `${i.main ? "#" : ""}${i.text}`;
  const known = seen.get(key);
  if (known) return known;
  if (i.text.includes("$") && i.text.search(MATH) >= 0) {
    const m = measured(i);
    seen.set(key, m);
    return m;
  }
  pen ??= document.createElement("canvas").getContext("2d");
  const size = i.main ? 18 : 14.5;
  if (pen) pen.font = `${i.main ? 650 : 500} ${size}px "Inter Variable", Inter, sans-serif`;
  const wide = (t: string) => (pen ? pen.measureText(t).width : t.length * size * 0.55);
  let lines = 0;
  let widest = 0;
  for (const para of (i.text || " ").split("\n")) {
    let line = "";
    lines++;
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && wide(next) > WIDEST) {
        lines++;
        line = word;
      } else line = next;
      widest = Math.max(widest, Math.min(WIDEST + 40, wide(line)));
    }
  }
  const s = { w: Math.ceil(Math.max(44, widest + 2) + PAD_X * 2), h: Math.round(lines * (i.main ? 25 : LINE) + PAD_Y * 2) };
  if (seen.size > 3000) seen.clear();
  seen.set(key, s);
  return s;
}
export const boxOf = (i: Idea) => {
  const { width: w, height: h } = i.rest ?? {}; // a card made in Obsidian keeps its size
  return { x: i.x, y: i.y, ...(typeof w === "number" && typeof h === "number" && w > 0 && h > 0 ? { w, h } : sizeOf(i)) };
};
export const inside = (g: Group, i: Idea) => {
  const b = boxOf(i);
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2];
  return cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + g.h;
};

/* ---------- the file ---------- */

type Raw = Record<string, unknown>;
const num = (v: unknown, d = 0) => (typeof v === "number" && isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const omit = (o: Raw, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

export function readMap(text: string): ConceptMap {
  const m = emptyMap();
  if (!text.trim()) return m;
  const j = JSON.parse(text) as Raw;
  const ours = !!j.rhetoric;
  for (const n of (Array.isArray(j.nodes) ? j.nodes : []) as Raw[]) {
    if (!n || typeof n.id !== "string") continue;
    const at = { id: n.id, x: num(n.x), y: num(n.y), color: str(n.color) || undefined };
    if (n.type === "group") m.groups.push({ ...at, w: Math.max(80, num(n.width, 300)), h: Math.max(60, num(n.height, 200)), label: str(n.label), rest: omit(n, ["id", "x", "y", "width", "height", "color", "label", "type"]) });
    else {
      // cards with a file or a link, made in Obsidian, show their name
      const own = n.type === "text" || !n.type;
      const t = own ? str(n.text) : str(n.file).split("/").pop()!.replace(/\.md$/, "") || str(n.url);
      m.ideas.push({ ...at, text: t.replace(/^#{1,6}\s+/, "").trim(), main: own && /^#{1,6}\s/.test(t), rest: omit(n, ["id", "x", "y", "color", ...(own ? ["text", "type"] : []), ...(own && ours ? ["width", "height"] : [])]) });
    }
  }
  const ids = new Set(m.ideas.map((i) => i.id));
  const other: Raw[] = [];
  for (const e of (Array.isArray(j.edges) ? j.edges : []) as Raw[]) {
    if (!e) continue;
    if (!ids.has(str(e.fromNode)) || !ids.has(str(e.toNode))) {
      other.push(e);
      continue;
    }
    // an arrow drawn backwards in Obsidian is turned round
    const back = e.fromEnd === "arrow" && e.toEnd === "none";
    m.arrows.push({
      id: str(e.id) || newId(),
      from: str(back ? e.toNode : e.fromNode),
      to: str(back ? e.fromNode : e.toNode),
      label: str(e.label),
      strong: !!e.color || undefined,
      rest: omit(e, ["id", "fromNode", "toNode", "label", "fromSide", "toSide", ...(back ? ["fromEnd", "toEnd"] : [])]),
    });
  }
  const r = j.rhetoric as Raw | undefined;
  if (r && typeof r.title === "string") m.about = r as unknown as ConceptMap["about"];
  m.rest = { edges: other, top: omit(j, ["nodes", "edges", "rhetoric"]) };
  return m;
}

export function writeMap(m: ConceptMap): string {
  const byId = new Map(m.ideas.map((i) => [i.id, boxOf(i)]));
  const groups = new Set(m.groups.map((g) => g.id));
  const side = (a: string, b: string) => {
    const [p, q] = [byId.get(a)!, byId.get(b)!];
    const [dx, dy] = [q.x + q.w / 2 - p.x - p.w / 2, q.y + q.h / 2 - p.y - p.h / 2];
    return Math.abs(dx) * p.h > Math.abs(dy) * p.w ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
  };
  const R = Math.round;
  const nodes = [
    ...m.groups.map((g) => ({ ...g.rest, id: g.id, type: "group", x: R(g.x), y: R(g.y), width: R(g.w), height: R(g.h), label: g.label, ...(g.color ? { color: g.color } : {}) })),
    ...m.ideas.map((i) => {
      const s = sizeOf(i);
      const own = !i.rest?.type;
      return { ...i.rest, id: i.id, ...(own ? { type: "text", text: i.main ? `# ${i.text}` : i.text, width: i.rest?.width ?? s.w + 20, height: i.rest?.height ?? s.h + 16 } : {}), x: R(i.x), y: R(i.y), ...(i.color ? { color: i.color } : {}) };
    }),
  ];
  const edges = m.arrows
    .filter((a) => byId.has(a.from) && byId.has(a.to))
    .map((a) => ({ ...omit(a.rest ?? {}, ["color"]), id: a.id, fromNode: a.from, fromSide: side(a.from, a.to), toNode: a.to, toSide: side(a.to, a.from), ...(a.label ? { label: a.label } : {}), ...(a.strong ? { color: a.rest?.color ?? "1" } : {}) }));
  const kept = (m.rest?.edges ?? []).filter((e) => [e.fromNode, e.toNode].every((n) => byId.has(str(n)) || groups.has(str(n))));
  return `${JSON.stringify({ ...m.rest?.top, nodes, edges: [...edges, ...kept], ...(m.about ? { rhetoric: m.about } : {}) }, null, "\t")}\n`;
}

export const isMap = (rel: string) => /\.canvas$/i.test(rel);
export const mapName = (rel: string) => (rel.split("/").pop() ?? rel).replace(/\.canvas$/i, "");
export const mapDir = (t?: Track) => `${t?.rel ? `${t.rel}/` : ""}maps`;
export const questionsOf = (rel: string) => rel.replace(/\.canvas$/i, "-questions.md");

export interface MapFile {
  rel: string;
  name: string;
  map: ConceptMap;
  open: number; // questions that are not ticked
}
export async function listMaps(t: Track): Promise<MapFile[]> {
  const files = await api.listTree(mapDir(t)).catch(() => []);
  const names = new Set(files.map((f) => f.rel));
  return Promise.all(
    files
      .filter((f) => !f.is_dir && isMap(f.name))
      .map(async (f) => {
        const q = questionsOf(f.rel);
        const [map, asked] = await Promise.all([api.readText(f.rel).then(readMap).catch(emptyMap), names.has(q) ? api.readText(q).then(readQuestions).catch(() => []) : []]);
        return { rel: f.rel, name: map.about?.title || mapName(f.rel), map, open: asked.filter((x) => !x.done).length };
      }),
  );
}

/** Start a map about something, or go on with the one there is. */
export async function mapFor(s: Studied): Promise<string> {
  const rel = `${mapDir(s.track)}/${slug(s.title.replace(/['’]/g, ""))}.canvas`;
  const there = await api.readText(rel).then(() => true, () => false);
  if (!there) await api.writeText(rel, writeMap({ ...emptyMap(), about: { title: s.title.trim(), rel: s.rel, from: s.from, to: s.to, pages: s.pages, notes: s.notes } }));
  return rel;
}
/** The nearest place to this point where the words don't cover an idea. */
export function freeSpot(m: ConceptMap, idea: Pick<Idea, "text" | "main">, cx: number, cy: number) {
  const s = sizeOf(idea);
  const taken = m.ideas.map(boxOf);
  const clear = (x: number, y: number) => taken.every((b) => x + s.w + 26 < b.x || x > b.x + b.w + 26 || y + s.h + 22 < b.y || y > b.y + b.h + 22);
  for (let i = 0; i < 400; i++) {
    const turn = i * 2.4; // round and round, further out each time
    const far = 24 * Math.sqrt(i);
    const [x, y] = [cx - s.w / 2 + Math.cos(turn) * far * 1.7, cy - s.h / 2 + Math.sin(turn) * far];
    if (clear(x, y)) return { x: Math.round(x), y: Math.round(y) };
  }
  return { x: Math.round(cx), y: Math.round(cy) };
}

/** Put ideas on the map about this, unless they are there. Where they belong, and to what, is up to the reader. */
export async function addToMap(s: Studied, ideas: string[]): Promise<string> {
  const rel = await mapFor(s);
  const m = readMap(await api.readText(rel));
  const same = (a: string) => a.toLowerCase().replace(/\s+/g, " ").trim();
  for (const text of ideas) {
    if (!text.trim() || m.ideas.some((i) => same(i.text) === same(text))) continue;
    const all = m.ideas.map(boxOf);
    const [cx, cy] = all.length ? [all.reduce((n, b) => n + b.x + b.w / 2, 0) / all.length, all.reduce((n, b) => n + b.y + b.h / 2, 0) / all.length] : [0, 0];
    m.ideas.push({ id: newId(), text: text.trim(), ...freeSpot(m, { text: text.trim() }, cx, cy) });
  }
  await api.writeText(rel, writeMap(m));
  return rel;
}

/** From any page: open the map about this. */
export const offerMap = (s: Studied) => window.dispatchEvent(new CustomEvent<Studied>("rhetoric-map", { detail: s }));

/* ---------- what to do next ---------- */

export function loners(m: ConceptMap): Idea[] {
  const joined = new Set(m.arrows.flatMap((a) => [a.from, a.to]));
  return m.ideas.filter((i) => !joined.has(i.id));
}

/** One line about what the map still needs. */
export function nextStep(m: ConceptMap): string {
  const n = m.ideas.length;
  const alone = loners(m);
  if (!n) return "Close the book. Write down the ideas you remember, a few words each.";
  if (n < 5) return "Go on: write down five to twelve ideas. Leave the details out.";
  if (!m.arrows.length) return "Now drag from the edge of one idea to another. What causes, needs or changes what?";
  if (alone.length) return alone.length === 1 ? `"${alone[0].text}" stands alone. What does it have to do with the rest?` : `${alone.length} ideas still stand alone. What do they have to do with the rest?`;
  if (m.arrows.filter((a) => !a.label.trim()).length > m.arrows.length / 3) return "Give your arrows a word or two, such as causes, needs, or is part of.";
  if (!m.groups.length && n >= 6) return "Which ideas belong together? Press Group and draw a box round them.";
  if (!m.ideas.some((i) => i.main)) return "Which idea matters most? Click it and make it stand out.";
  return "This is a map. Now let your agent question it.";
}

/* ---------- questions from the agent ---------- */

/** The map in words, for an agent that can't see it. */
export function mapInWords(m: ConceptMap): string {
  const name = new Map(m.ideas.map((i) => [i.id, i.text.replace(/\s+/g, " ")]));
  const out = [`Ideas: ${m.ideas.map((i) => `${name.get(i.id)}${i.main ? " (drawn as the most important)" : ""}`).join("; ")}`];
  for (const g of m.groups) out.push(`Group "${g.label || "without a name"}": ${m.ideas.filter((i) => inside(g, i)).map((i) => name.get(i.id)).join("; ") || "empty"}`);
  out.push("Arrows:", ...(m.arrows.length ? m.arrows.map((a) => `- ${name.get(a.from)} → ${name.get(a.to)}: ${a.label.trim() || "(no words)"}${a.strong ? " (drawn thick)" : ""}`) : ["- none"]));
  const alone = loners(m);
  if (alone.length) out.push(`Without any arrow: ${alone.map((i) => name.get(i.id)).join("; ")}`);
  return out.join("\n");
}

export interface MapQuestion {
  where: string;
  text: string;
  done: boolean;
  line: number;
}
export function readQuestions(text: string): MapQuestion[] {
  const out: MapQuestion[] = [];
  text.split("\n").forEach((l, line) => {
    const item = /^\s*(?:[-*+]|\d+[.)])\s*(?:\[([ xX]?)\]\s*)?(.+)$/.exec(l);
    if (!item) return;
    let [, tick, say] = item;
    say = say.trim().replace(/^\*\*(.+?)\*\*/, "$1");
    let where = "";
    if (say[0] === "(") {
      let deep = 0;
      let end = -1;
      for (let i = 0; i < say.length && end < 0; i++) {
        if (say[i] === "(") deep++;
        else if (say[i] === ")" && --deep === 0) end = i;
      }
      if (end > 0) {
        where = say.slice(1, end).trim();
        say = say.slice(end + 1).replace(/^\s*[:\-–]\s*/, "").trim();
      }
    }
    if (say) out.push({ where, text: say, done: /x/i.test(tick ?? ""), line });
  });
  return out;
}
export function tick(text: string, line: number, done: boolean): string {
  const lines = text.split("\n");
  lines[line] = /\[[ xX]?\]/.test(lines[line]) ? lines[line].replace(/\[[ xX]?\]/, done ? "[x]" : "[ ]") : lines[line].replace(/^(\s*(?:[-*+]|\d+[.)])\s*)/, `$1${done ? "[x]" : "[ ]"} `);
  return lines.join("\n");
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** What on the map a question is about. */
export function placeOf(m: ConceptMap, where: string): { kind: "arrow" | "idea" | "group"; id: string } | null {
  const ends = where.split(/\s*(?:→|⟶|-+>|=+>|➝|➔)\s*/);
  const idea = (t: string) => {
    const p = plain(t);
    return p ? (m.ideas.find((i) => plain(i.text) === p) ?? m.ideas.find((i) => plain(i.text).startsWith(p) || p.startsWith(plain(i.text)))) : undefined;
  };
  if (ends.length === 2) {
    const [a, b] = ends.map(idea);
    const hit = a && b && (m.arrows.find((x) => x.from === a.id && x.to === b.id) ?? m.arrows.find((x) => x.from === b.id && x.to === a.id));
    if (hit) return { kind: "arrow", id: hit.id };
    return a ?? b ? { kind: "idea", id: (a ?? b)!.id } : null;
  }
  const one = idea(where.replace(/^(idea|arrow|group)\s*:?\s*/i, ""));
  if (one) return { kind: "idea", id: one.id };
  const g = m.groups.find((x) => x.label && plain(x.label) === plain(where.replace(/^group\s*:?\s*/i, "")));
  return g ? { kind: "group", id: g.id } : null;
}

export async function mapPrompt(rel: string, m: ConceptMap, title: string, pages: string, again: boolean): Promise<string> {
  const file = await api.absPath(questionsOf(rel));
  return (
    `Question my map of "${title}". I drew it myself, from memory, to see how the ideas hang together. Compare it with ${pages}\n\nMy map in words:\n${mapInWords(m)}\n\n` +
    `Find its weak places: an arrow that points the wrong way, says too little ("is related to") or is not true; an idea that stands alone or is in the wrong group; an important idea of this topic that is missing. ` +
    `Write at most six questions about them, the most important first, in ${file}${again ? ", in place of the questions that are there now" : ""}, and nothing else in that file but a heading and lines like these:\n\n` +
    `# Questions about my map: ${title}\n- [ ] (${exampleArrow(m)}) your question about this arrow\n- [ ] (${m.ideas[0]?.text.replace(/\s+/g, " ") ?? "An idea"}) your question about this idea\n- [ ] (missing) a question that makes me find the missing idea, without naming it\n\n` +
    `Between the brackets put the arrow or the idea exactly as my map spells it. Each question is one or two short sentences that I can answer by thinking. ` +
    `Never give the answer, never say which arrow or word to use, and don't draw, change or rewrite the map: ${await api.absPath(rel)} is mine. If the map is good, ask harder questions: what would happen if one of the ideas changed? ` +
    `When the file is saved, say in the chat only how many questions there are, and which one I should start with.`
  ).replace(/ {2,}/g, " ");
}
const exampleArrow = (m: ConceptMap) => {
  const name = (id: string) => m.ideas.find((i) => i.id === id)?.text.replace(/\s+/g, " ") ?? "";
  const a = m.arrows[0];
  return a ? `${name(a.from)} → ${name(a.to)}` : "Idea → Other idea";
};
export const aboutOf = (rel: string, m: ConceptMap, track?: Track): Studied => ({ track, title: m.about?.title || mapName(rel).replace(/-/g, " "), rel: m.about?.rel, from: m.about?.from, to: m.about?.to, pages: m.about?.pages, notes: m.about?.notes });
export const sourceOfMap = (rel: string, m: ConceptMap, track?: Track) => sourceOf(aboutOf(rel, m, track));
