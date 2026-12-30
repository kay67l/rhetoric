/**
 * A pretend backend so the app can run in a normal browser as a preview.
 * It serves a packed copy of a vault from memory; nothing touches a disk,
 * and the agent terminal only explains that it needs the desktop app.
 */
import { mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import type { Card, Entry, FileRef, Graph, Hit, Track, TrackSettings, VaultInfo, Version } from "../api";
import packed from "./vault.json";
import { version } from "../../package.json";
import { SKILL_TEMPLATES, skillFile } from "../skillTemplates";
import { pathFile } from "../path";

const ROOT = `/demo/${packed.name}`;
const files = new Map<string, string>(Object.entries(packed.files as Record<string, string>));
const dirs = new Set<string>(packed.dirs as string[]);
const mtimes = new Map<string, number>();
const pics = new Map<string, string>(); // written pictures, as base64
let target: { id: string } | null = null; // the question a phone would take a photo for
/** Preview only: what a phone does. `snap()` opens its camera page, `snap(jpeg)` sends a photo (base64). */
(window as unknown as { __rhetoricPhone: object }).__rhetoricPhone = {
  now: () => target,
  snap: async (jpeg?: string) => {
    await emit("ink://phone", { type: "camera" });
    if (!jpeg || !target) return;
    const rel = `.rhetoric/snaps/${Date.now()}.jpg`;
    pics.set(rel, jpeg);
    await emit("ink://phone", { type: "photo", id: target.id, rel });
  },
};
// Sample agent skills and a learning path, so those tabs have something to show.
files.set(
  "sem-1/math-140-algebra/questions/quizzes/2026-12-20-matrices.md",
  "# Quiz: matrices\n\n### Q1\nFind det of [[2,1],[5,3]].\n**My answer:** 1\n**Mark:** right\n\n### Q2\nIs [[1,2],[2,4]] invertible?\n**My answer:** yes\n**Mark:** wrong, det = 0\n\nscore:: 1/2\nrevise:: determinants\n",
);
for (const t of SKILL_TEMPLATES.filter((t) => ["teach-like-3blue1brown", "find-questions", "teach-like-the-best"].includes(t.folder))) files.set(`.claude/skills/${t.folder}/SKILL.md`, skillFile(t));
const M = "sem-1/math-140-algebra";
files.set(
  `${M}/path.md`,
  pathFile("MATH 140 Algebra", [
    { id: "sets", title: "Sets and number systems", group: "Block 1", after: [], why: "Notation used in every later topic.", status: "done" },
    { id: "indices", title: "Indices, surds and logarithms", group: "Block 1", after: ["sets"], why: "Manipulating powers and logs.", status: "done" },
    { id: "polys", title: "Polynomials and the remainder theorem", group: "Block 1", after: ["indices"], status: "learning" },
    { id: "quad", title: "Quadratic equations", group: "Block 1", after: ["polys"], why: "Roots, discriminant, sum and product of roots.", questions: "questions/02-matrices.md", status: "todo" },
    { id: "pf", title: "Partial fractions", group: "Block 1", after: ["polys"], status: "todo" },
    { id: "seq", title: "Sequences and series", group: "Block 2", after: ["indices"], status: "todo" },
    { id: "binom", title: "Binomial theorem", group: "Block 2", after: ["seq", "quad"], status: "todo" },
    { id: "mat", title: "Matrices and determinants", group: "Block 3", after: ["sets"], why: "Operations, determinants, inverse.", notes: ["notes/week-3-matrices.md"], questions: "questions/02-matrices.md", status: "learning" },
    { id: "lin", title: "Linear systems: echelon form", group: "Block 3", after: ["mat"], why: "Gaussian elimination, row echelon form, consistency.", status: "todo" },
    { id: "vec", title: "Vectors", group: "Block 3", after: ["mat"], status: "todo" },
    { id: "cx", title: "Complex numbers", group: "Block 4", after: ["quad", "vec"], status: "todo" },
    { id: "final", title: "Past papers: full revision", group: "Exam", after: ["binom", "pf", "lin", "cx"], status: "todo" },
  ]),
);
// A map somebody drew, with the questions the agent asked about it.
{
  const idea = (id: string, text: string, x: number, y: number, color?: string) => ({ id, type: "text", text, x, y, width: 150, height: 58, ...(color ? { color } : {}) });
  const arrow = (id: string, fromNode: string, toNode: string, label?: string) => ({ id, fromNode, toNode, ...(label ? { label } : {}) });
  files.set(
    `${M}/maps/systems-of-equations.canvas`,
    JSON.stringify({
      nodes: [
        { id: "g1", type: "group", x: -470, y: -150, width: 330, height: 300, label: "Ways to solve", color: "4" },
        { id: "g2", type: "group", x: 330, y: -170, width: 270, height: 350, label: "What can come out", color: "5" },
        idea("sys", "# System of equations", 10, -30, "3"),
        idea("elim", "Row reduction", -430, -110),
        idea("inv", "Inverse matrix", -330, 60),
        idea("det", "Determinant", -40, 190),
        idea("one", "One solution", 380, -120),
        idea("none", "No solution", 400, -10),
        idea("many", "Endlessly many", 380, 100),
      ],
      edges: [arrow("a1", "elim", "sys", "solves"), arrow("a2", "inv", "sys", "solves"), arrow("a3", "det", "inv", "must not be 0"), arrow("a4", "sys", "one", "lines cross"), arrow("a5", "sys", "none", "lines never meet"), arrow("a6", "sys", "many")],
      rhetoric: { title: "Systems of equations" },
    }),
  );
  dirs.add(`${M}/maps`);
}
// ?empty: start as a brand-new empty folder (used for the how-to video).
const EMPTY = typeof location !== "undefined" && new URLSearchParams(location.search).has("empty");
if (EMPTY) {
  files.clear();
  dirs.clear();
}
const VAULT_NAME = EMPTY ? "Uni" : packed.name;
const slugify = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
function addDir(rel: string) {
  const parts = rel.split("/");
  for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
}
function putNew(rel: string, text: string) {
  if (files.has(rel)) return;
  files.set(rel, text);
  mtimes.set(rel, Date.now());
  if (rel.includes("/")) addDir(rel.split("/").slice(0, -1).join("/"));
}
function createTrack(name: string, group: string): string {
  const slug = slugify(name);
  if (!slug) throw new Error("Give the Track a name");
  const g = slugify(group);
  const rel = g ? `${g}/${slug}` : slug;
  if (dirs.has(rel)) throw new Error(`A folder called ${rel} already exists`);
  for (const d of ["sources", "notes", "questions/flashcards", "questions/quizzes", "past-questions"]) addDir(`${rel}/${d}`);
  const title = name.trim();
  putNew(`${rel}/${slug}.md`, `# ${title}\n\nHub page for this course. Links to the main topics go here.\n\n- [[${slug}-roadmap]]\n`);
  putNew(`${rel}/${slug}-roadmap.md`, `# ${title} roadmap\n\n## Block 1\n- [ ] Topic 1\n- [ ] Topic 2\n`);
  putNew(`${rel}/questions/error-log.md`, "# Error log\n\nMistakes I made, what went wrong, and the fix.\n");
  putNew(`${rel}/notes/start-here.md`, `# Start here\n\nWrite your first ${title} note here, or ask the agent to summarise a PDF in \`sources/\` into a note.\n`);
  putNew("SCHEMA.md", "# How this vault works\n\nRules for me and for the AI agents that read this folder.\n");
  putNew("index.md", "# Index\n\nMy courses:\n");
  putNew("log.md", "# Log\n\n");
  dirs.add("concepts");
  files.set("index.md", `${files.get("index.md")!.trimEnd()}\n- [[${slug}]]\n`);
  return rel;
}
const start = Date.now();
[...files.keys()].forEach((rel, i) => mtimes.set(rel, start - (files.size - i) * 3600_000));

const COLOURS = ["#E0795B", "#5B7CFA", "#7A8B3C", "#B26BD6", "#D9A23B", "#3FA37C", "#3B9FC4", "#D35D8C"];
const LAYER = ["notes", "sources", "raw", "questions", "past-questions", "wiki", "practice", "queries"];
const ACRONYMS = new Set(["ai", "ict", "it", "dc", "ac", "cad", "ml", "ii"]);
const overrides: Record<string, TrackSettings> = {};

const stemOf = (rel: string) => rel.split("/").pop()!.replace(/\.(md|markdown|txt)$/i, "");
const isMd = (rel: string) => /\.(md|markdown|txt)$/i.test(rel);
const under = (rel: string, prefix: string) => !prefix || rel.startsWith(prefix);

function pretty(folder: string) {
  const p = folder.split(/[-_]/).filter(Boolean);
  const word = (w: string) => (ACRONYMS.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1));
  if (p.length >= 3 && /^[a-z]{1,5}$/.test(p[0]) && /^\d+$/.test(p[1])) return `${p[0].toUpperCase()} ${p[1]} ${p.slice(2).map(word).join(" ")}`;
  return p.map(word).join(" ");
}

function tracks(): Track[] {
  const subject = [...dirs].filter((d) => {
    const name = d.split("/").pop()!;
    if (LAYER.includes(name) || name.startsWith("_")) return false;
    return LAYER.filter((l) => dirs.has(`${d}/${l}`)).length >= 2;
  });
  return subject.map((rel, i) => {
    const name = rel.split("/").pop()!;
    const has = (l: string) => (dirs.has(`${rel}/${l}`) ? `${rel}/${l}` : null);
    const hub = [...files.keys()].find((f) => f.startsWith(`${rel}/`) && !f.slice(rel.length + 1).includes("/") && name.startsWith(stemOf(f)));
    const o = overrides[rel] ?? {};
    return {
      id: rel,
      name: o.name ?? pretty(name),
      rel,
      colour: o.colour ?? COLOURS[i % COLOURS.length],
      icon: "",
      sources: has("sources") ?? has("raw"),
      wiki: dirs.has("concepts") ? "concepts" : has("wiki"),
      notes: has("notes"),
      practice: has("practice") ?? has("questions") ?? has("past-questions"),
      schema: files.has("SCHEMA.md") ? "SCHEMA.md" : null,
      index: hub ?? null,
      log: files.has("log.md") ? "log.md" : null,
      group: rel.split("/").slice(0, -1).join("/"),
    };
  });
}

const info = (): VaultInfo => ({ path: EMPTY ? "/home/me/Uni" : ROOT, name: VAULT_NAME, tracks: tracks(), custom: false });

function tree(rel: string): Entry[] {
  const prefix = rel ? `${rel}/` : "";
  const kids = new Map<string, Entry>();
  for (const d of dirs) if (d.startsWith(prefix) && !d.slice(prefix.length).includes("/") && d !== rel) kids.set(d, { name: d.split("/").pop()!, rel: d, is_dir: true, children: tree(d) });
  for (const f of files.keys()) if (f.startsWith(prefix) && !f.slice(prefix.length).includes("/")) kids.set(f, { name: f.split("/").pop()!, rel: f, is_dir: false, children: [] });
  return [...kids.values()].sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name));
}

const titleOf = (rel: string) => /^#\s+(.+)$/m.exec(files.get(rel) ?? "")?.[1]?.trim() ?? stemOf(rel);

function resolve(target: string, from: string): string | null {
  const t = target.split("#")[0].split("|")[0].trim().toLowerCase();
  const fromDir = from.split("/").slice(0, 2).join("/");
  const hits = [...files.keys()].filter((f) => isMd(f) && (stemOf(f).toLowerCase() === t || f.toLowerCase() === t || f.toLowerCase() === `${t}.md`));
  hits.sort((a, b) => Number(b.startsWith(fromDir)) - Number(a.startsWith(fromDir)) || a.length - b.length);
  return hits[0] ?? null;
}

const linksOf = (rel: string) => [...(files.get(rel) ?? "").matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => resolve(m[1], rel)).filter(Boolean) as string[];

function cards(dirList: string[]): Card[] {
  const out: Card[] = [];
  for (const [rel, text] of files) {
    if (!isMd(rel) || !dirList.some((d) => under(rel, d ? `${d}/` : ""))) continue;
    const lines = text.split("\n");
    lines.forEach((l, i) => {
      const qa = /^Q:\s*(.+)$/.exec(l);
      if (qa && /^A:\s*/.test(lines[i + 1] ?? "")) out.push({ id: `${rel}#${qa[1]}`, rel, line: i + 1, question: qa[1], answer: lines[i + 1].replace(/^A:\s*/, "") });
      const inline = /^(.+\s.+?)\s::\s(.+)$/.exec(l);
      if (inline) out.push({ id: `${rel}#${inline[1]}`, rel, line: i + 1, question: inline[1], answer: inline[2] });
    });
  }
  return out;
}

function search(query: string, prefix?: string): Hit[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const hits: (Hit & { score: number })[] = [];
  for (const [rel, text] of files) {
    if (!isMd(rel) || !under(rel, prefix ?? "")) continue;
    const title = titleOf(rel);
    const at = text.toLowerCase().indexOf(q);
    if (!title.toLowerCase().includes(q) && at < 0) continue;
    const s = Math.max(0, at - 40);
    const esc = (x: string) => x.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const snippet = at < 0 ? esc(text.slice(0, 100)) : `${esc(text.slice(s, at))}<mark>${esc(text.slice(at, at + q.length))}</mark>${esc(text.slice(at + q.length, at + q.length + 60))}`;
    hits.push({ rel, title, snippet: snippet.replace(/\n/g, " "), score: title.toLowerCase().includes(q) ? 0 : 1 });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, 30);
}

const ref = (rel: string): FileRef => ({ rel, title: titleOf(rel), mtime: mtimes.get(rel) ?? start });

function graph(prefix: string): Graph {
  const nodes = [...files.keys()].filter((f) => isMd(f) && (under(f, prefix) || (f.startsWith("concepts/") && prefix !== "")));
  const set = new Set(nodes);
  const edges: [string, string][] = [];
  for (const n of nodes) for (const t of linksOf(n)) if (set.has(t) && t !== n) edges.push([n, t]);
  return { nodes: nodes.map((rel) => ({ rel, title: titleOf(rel), mtime: mtimes.get(rel) ?? start, kind: "note" as const })), edges };
}

function todayPlus(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Example plans so Today and Schedule have something to show.
if (!EMPTY) files.set(
  ".rhetoric/schedule.json",
  JSON.stringify([
    { id: "e1", title: "Applied Electricity mid-sem", kind: "exam", track: "sem-1/elec-130-applied-electricity", date: todayPlus(8) },
    { id: "e2", title: "Algebra quiz", kind: "exam", track: "sem-1/math-140-algebra", date: todayPlus(3) },
    { id: "s1", title: "Revise determinants", kind: "study", track: "sem-1/math-140-algebra", date: todayPlus(0), start: "09:00", end: "10:30" },
    { id: "s2", title: "Kirchhoff's laws problems", kind: "study", track: "sem-1/elec-130-applied-electricity", date: todayPlus(0), start: "14:00", end: "15:00" },
    { id: "c1", title: "Basic Mechanics lecture", kind: "class", track: "sem-1/mech-125-basic-mechanics", date: todayPlus(1), start: "08:00", end: "10:00" },
    { id: "s3", title: "Past questions", kind: "study", track: "sem-1/mech-125-basic-mechanics", date: todayPlus(2), start: "16:00", end: "17:00" },
  ]),
);

const NOTE = "\x1b[1mThis is a preview in your browser.\x1b[0m\r\n\r\nIn the Rhetoric desktop app this panel runs Claude Code or Antigravity\r\ninside the course folder, so the agent can read all of that course's notes,\r\nsources and questions. The preview can't run programs, so the agent is off here.\r\n";

const versions: (Version & { body: string })[] = [];
/** Keep a note as it was, the way the app does. */
function keep(rel: string, by: Version["by"], at = Date.now()) {
  const body = files.get(rel);
  const last = versions.filter((v) => v.rel === rel).pop();
  if (!body?.trim() || !isMd(rel) || rel.startsWith(".rhetoric/") || (by === "you" && last?.by === "you" && at - last.at < 300_000)) return;
  versions.push({ id: versions.length + 1, rel, at, by, title: titleOf(rel), words: body.split(/\s+/).length, body });
}

export function installDemoBackend() {
  (window as unknown as { __rhetoricDemo?: boolean }).__rhetoricDemo = true;
  mockIPC(
    async (cmd, raw) => {
      const a = (raw ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      switch (cmd) {
        case "startup_vault":
          return ROOT;
        case "open_vault":
        case "rescan":
        case "set_tracks":
          return info();
        case "save_track_settings":
          overrides[a.id] = a.settings;
          return info();
        case "list_dirs":
          return [...dirs].sort();
        case "list_tree":
          return tree(a.rel);
        case "read_board":
          return files.get(".rhetoric/board.md") ?? "";
        case "list_sims":
          return [...files.keys()]
            .filter((k) => /^\.rhetoric\/sims\/[^/]+\.js$/.test(k))
            .map((k) => ({ file: k.split("/").pop()!, title: /title\("([^"]+)"/.exec(files.get(k)!)?.[1] ?? k.split("/").pop()!, saved: mtimes.get(k) ?? 0 }))
            .sort((a, b) => b.saved - a.saved);
        case "tutorial_pages":
        case "list_tutorials":
        case "delete_tutorial": {
          const dir = `.rhetoric/tutorials/${a.track as string}/`;
          const mine = [...files.keys()].filter((k) => k.startsWith(dir) && k.endsWith(".md")).sort((x, y) => x.localeCompare(y));
          if (cmd === "list_tutorials") {
            const ids = mine.map((k) => k.slice(dir.length).split("/")[0]);
            return [...new Set(ids)].map((id) => ({ id, pages: ids.filter((x) => x === id).length }));
          }
          const pages = mine.filter((k) => k.startsWith(`${dir}${a.topic as string}/`));
          if (cmd === "tutorial_pages") return pages.map((k) => ({ file: k.split("/").pop()!, text: files.get(k)!, saved: mtimes.get(k) ?? 0 }));
          pages.forEach((k) => files.delete(k));
          return null;
        }
        case "delete_sim":
          files.delete(`.rhetoric/sims/${a.file as string}`);
          return null;
        case "clear_board":
          files.delete(".rhetoric/board.md");
          return null;
        case "read_text":
          if (!files.has(a.rel)) throw new Error("not found");
          return files.get(a.rel);
        case "history":
          return versions.filter((v) => v.rel === a.rel && v.by !== "deleted").reverse();
        case "history_deleted":
          return versions.filter((v) => v.by === "deleted" && !files.has(v.rel) && under(v.rel, a.prefix));
        case "history_text":
          return versions.find((v) => v.id === a.id)?.body;
        case "history_restore": {
          const v = versions.find((x) => x.id === a.id)!;
          keep(v.rel, "restore");
          files.set(v.rel, v.body);
          mtimes.set(v.rel, Date.now());
          return v.rel;
        }
        case "write_text":
          keep(a.rel, a.by ?? "you");
          files.set(a.rel, a.content);
          mtimes.set(a.rel, Date.now());
          return null;
        case "voice_status":
          return { ready: false, path: "" };
        case "voice_download":
          throw new Error("Voice works in the desktop app, not in this preview.");
        case "create_track": {
          const rel = createTrack(a.name, a.group);
          return [rel, info()];
        }
        case "import_files":
          return (a.paths as string[]).map((p) => {
            const rel = `${a.dest}/${p.split(/[\\/]/).pop()}`;
            files.set(rel, "");
            mtimes.set(rel, Date.now());
            addDir(a.dest);
            return rel;
          });
        case "plugin:dialog|open":
          return ["/home/me/Downloads/Stroud - Engineering Mathematics.pdf", "/home/me/Downloads/MATH 140 course outline.pdf", "/home/me/Downloads/Week 1 slides.pptx"];
        case "create_note": {
          const rel = `${a.dir ? `${a.dir}/` : ""}${a.title}.md`;
          files.set(rel, `# ${a.title}\n\n`);
          mtimes.set(rel, Date.now());
          return rel;
        }
        case "search":
          return search(a.query, a.prefix);
        case "backlinks":
          return [...files.keys()].filter((f) => f !== a.rel && isMd(f) && linksOf(f).includes(a.rel)).map(ref);
        case "resolve_link":
          return resolve(a.target, a.from);
        case "recent":
          return [...files.keys()]
            .filter((f) => isMd(f) && under(f, a.prefix) && !f.startsWith(".rhetoric/"))
            .sort((x, y) => (mtimes.get(y) ?? 0) - (mtimes.get(x) ?? 0))
            .slice(0, a.limit)
            .map(ref);
        case "track_stats":
          return {
            pages: [...files.keys()].filter((f) => isMd(f) && under(f, a.prefix)).length,
            log: a.log ? (files.get(a.log) ?? "").split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3)).reverse().slice(0, 5) : [],
          };
        case "cards":
          return cards(a.dirs);
        case "graph":
          return graph(a.prefix);
        case "abs_path":
          return a.rel;
        case "list_skills": {
          const bases = [".claude/skills", ...(a.trackRel ? [`${a.trackRel}/.claude/skills`] : [])];
          return [...files.keys()]
            .filter((f) => bases.some((b) => f.startsWith(`${b}/`)) && /\/SKILL\.md$/.test(f) && f.split("/").length === (f.startsWith(".claude") ? 4 : a.trackRel.split("/").length + 4))
            .map((rel) => {
              const folder = rel.split("/").slice(-2)[0];
              const text = files.get(rel) ?? "";
              return {
                rel,
                folder,
                name: /^name:\s*(.*)$/m.exec(text)?.[1] ?? folder,
                description: /^description:\s*(.*)$/m.exec(text)?.[1] ?? "",
                scope: rel.startsWith(".claude/") ? "vault" : "track",
              };
            });
        }
        case "delete_skill": {
          const dir = a.rel.replace(/\/SKILL\.md$/, "/");
          [...files.keys()].filter((f) => f.startsWith(dir)).forEach((f) => files.delete(f));
          return null;
        }
        case "clear_reading":
          return null;
        case "snap_target":
          target = a.target;
          return null;
        case "clear_snaps":
          (a.these ?? []).forEach((r: string) => pics.delete(r));
          return null;
        case "clear_draft":
          files.delete(".rhetoric/schedule-draft.json");
          return null;
        case "write_base64":
          pics.set(a.rel, a.data);
          return null;
        case "read_bytes": {
          const pic = pics.get(a.rel);
          if (!pic) throw new Error("not found");
          return Uint8Array.from(atob(pic), (c) => c.charCodeAt(0)).buffer;
        }
        case "save_shared": {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(new Blob([a.html], { type: "text/html" }));
          link.download = a.name;
          link.click();
          return a.name;
        }
        case "plugin:app|version":
          return version;
        case "update_check":
          return new URLSearchParams(location.search).has("update") ? { version: "9.9.9", notes: "- **A new thing.** What it does.\n- Another one.", kind: "rpm" } : null;
        case "update_download":
          for (let i = 0; i <= 100; i += 5) {
            await new Promise((r) => setTimeout(r, 60));
            a.progress?.onmessage?.(i);
          }
          return null;
        case "update_install":
          throw "cancelled";
        case "ink_server_start":
          if (new URLSearchParams(location.search).has("phone")) return "http://192.168.1.20:8765/?t=preview";
          throw new Error("The phone link needs the desktop app (it runs a small server on your laptop's Wi-Fi).");
        case "open_timer_window":
        case "open_web_window":
          throw new Error("Needs the desktop app");
        case "prepare_agent":
          return [];
        case "agent_version":
          return null;
        case "pty_spawn":
          setTimeout(() => void emit("pty://data", { id: a.id, data: NOTE }), 50);
          return null;
        case "plugin:opener|open_url":
          window.open(a.url, "_blank", "noopener");
          return null;
        default:
          return null;
      }
    },
    { shouldMockEvents: true },
  );
  Object.assign((window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__, {
    convertFileSrc: (path: string) => (pics.has(path) ? `data:image/${path.split(".").pop()};base64,${pics.get(path)}` : path),
  });
}
