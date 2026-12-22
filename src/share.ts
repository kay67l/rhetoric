import { api, extOf, isImage, stem } from "./api";
import { drawDiagrams } from "./diagrams";
import { decorateCallouts, renderMarkdown } from "./markdown";
import type { Face } from "./boardFace";

/** Sharing a note: one .html file that opens in any browser, on a phone too, and that
 *  Rhetoric can put back into a Track. The page is drawn from the note's text; the text
 *  itself travels in a data block, so nothing is lost on the way. */

export const SITE = "https://kay67l.github.io/rhetoric/";
const BLOCK = "rhetoric-note";
const FORMAT = 1;

export interface SharedNote {
  title: string;
  by: string;
  /** Day it was shared, YYYY-MM-DD. */
  on: string;
  text: string;
  /** Pictures by the name the text uses, as data: addresses. */
  pictures: Record<string, string>;
}

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif" };

const GREEK: Record<string, string> = Object.fromEntries("alpha α beta β gamma γ delta δ Delta Δ epsilon ε varepsilon ε theta θ lambda λ mu μ pi π rho ρ sigma σ Sigma Σ tau τ phi φ varphi φ omega ω Omega Ω".split(" ").flatMap((w, i, a) => (i % 2 ? [] : [[w, a[i + 1]]])));

export function titleOf(text: string, fallback: string) {
  const h = /^#\s+(.+)$/m.exec(text.replace(/```[\s\S]*?```/g, ""))?.[1];
  const words = (h ?? fallback).replace(/\\([A-Za-z]+)/g, (_, w: string) => GREEK[w] ?? w); // file names have no maths
  return words.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/[*_`$]/g, "").trim() || "Note";
}

function readBlob(b: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });
}

/** A phone photo is several MB; make big ones smaller so the file is easy to send. */
async function pack(rel: string): Promise<string> {
  const type = MIME[extOf(rel)] ?? "image/png";
  const blob = new Blob([await api.readBytes(rel)], { type });
  if (blob.size > 600_000 && /png|jpeg|webp|bmp/.test(type)) {
    try {
      const pic = await createImageBitmap(blob);
      const k = Math.min(1, 1800 / Math.max(pic.width, pic.height));
      const c = document.createElement("canvas");
      c.width = Math.round(pic.width * k);
      c.height = Math.round(pic.height * k);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(pic, 0, 0, c.width, c.height);
      const small = c.toDataURL("image/jpeg", 0.86);
      if (small.length < blob.size * 1.3) return small;
    } catch {
      /* send it as it is */
    }
  }
  return readBlob(blob);
}

// Code and display maths are left alone: [[1,2]] there is a matrix, not a link.
const LINKS = /(```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$)|(!?)\[\[([^\]\n]+?)\]\]|!\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;

/** What will be sent: no front matter, no links to pages the reader doesn't have, pictures packed in. */
export async function packNote(rel: string | null, raw: string, by: string, fallback = "Note"): Promise<SharedNote & { missing: number }> {
  const text = raw.replace(/^\uFEFF/, "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim() + "\n";
  const pictures: Record<string, string> = {};
  const names = new Map<string, string>();
  let missing = 0;
  const add = async (target: string): Promise<string | null> => {
    const known = names.get(target);
    if (known) return known;
    try {
      const data = await pack(target);
      const name = `picture-${names.size + 1}.${data.startsWith("data:image/jpeg") ? "jpg" : extOf(target)}`;
      names.set(target, name);
      pictures[name] = data;
      return name;
    } catch {
      return null;
    }
  };
  let out = "";
  let at = 0;
  for (const m of text.matchAll(LINKS)) {
    out += text.slice(at, m.index);
    at = m.index + m[0].length;
    if (m[1] !== undefined) {
      out += m[0];
      continue;
    }
    if (m[3] !== undefined) {
      const [target, label] = m[3].split("|");
      const [page, heading] = target.split("#");
      const name = page.trim();
      if (m[2] && isImage(name)) {
        const file = await api.resolveLink(name, rel ?? "").catch(() => null);
        const got = file && (await add(file));
        if (!got) missing++;
        out += got ? `![](${got})` : "";
      } else out += (label ?? (heading && !name ? heading : name.split("/").pop()!)).trim();
      continue;
    }
    const src = m[5];
    if (/^(https?:|data:)/i.test(src)) out += m[0];
    else {
      const dir = (rel ?? "").split("/").slice(0, -1);
      for (const part of decodeURIComponent(src).split("/")) {
        if (part === "..") dir.pop();
        else if (part !== ".") dir.push(part);
      }
      const got = isImage(src) ? await add(dir.join("/")) : null;
      if (!got) missing++;
      out += got ? `![${m[4]}](${got})` : m[4];
    }
  }
  out += text.slice(at);
  return { title: titleOf(out, rel ? stem(rel) : fallback), by: by.trim(), on: localDay(), text: out, pictures, missing };
}

/** Draw a shared note into `box`. */
export async function drawShared(note: SharedNote, box: HTMLElement) {
  box.innerHTML = renderMarkdown(note.text).html;
  decorateCallouts(box);
  box.querySelectorAll("img").forEach((img) => {
    const name = decodeURIComponent(img.getAttribute("src") ?? "");
    const data = note.pictures[name];
    if (data) {
      img.src = data;
      img.dataset.file = name;
    }
  });
  await drawDiagrams(box);
}

const woff = import.meta.glob("/node_modules/katex/dist/fonts/*.woff2", { query: "?url", import: "default" }) as Record<string, () => Promise<string>>;

async function dataUrl(url: string) {
  return (await readBlob(await (await fetch(url)).blob())).replace(/^data:[^;,]*/, "data:font/woff2");
}

/** KaTeX's style sheet with only the fonts this note uses, packed in. */
async function mathStyles(box: HTMLElement): Promise<string> {
  const used = new Set<string>();
  box.querySelectorAll<HTMLElement>(".katex, .katex *").forEach((e) => {
    const s = getComputedStyle(e);
    used.add(`${s.fontFamily.split(",")[0].replace(/["']/g, "").trim()}|${s.fontStyle === "italic" ? "italic" : "normal"}|${+s.fontWeight >= 600 ? 700 : 400}`);
  });
  if (!used.size) return "";
  const css = (await import("katex/dist/katex.min.css?raw")).default;
  const faces: string[] = [];
  for (const face of css.match(/@font-face\{[^}]*\}/g) ?? []) {
    const get = (k: string) => new RegExp(`${k}:\\s*["']?([^;"'}]+)`).exec(face)?.[1].trim() ?? "";
    const weight = get("font-weight") === "700" || get("font-weight") === "bold" ? 700 : 400;
    const key = `${get("font-family")}|${get("font-style") || "normal"}|${weight}`;
    if (!used.has(key)) continue;
    const file = /fonts\/([\w-]+\.woff2)/.exec(face)?.[1];
    const url = file && (await woff[`/node_modules/katex/dist/fonts/${file}`]?.());
    if (url) faces.push(`@font-face{font-family:${get("font-family")};font-style:${get("font-style") || "normal"};font-weight:${weight};src:url(${await dataUrl(url)}) format("woff2")}`);
  }
  return faces.join("\n") + css.replace(/@font-face\{[^}]*\}/g, "");
}

export type Paper = "note" | Face;

/** The whole page, ready to save. */
export async function buildPage(note: SharedNote, paper: Paper, hand = false): Promise<string> {
  const box = document.createElement("div");
  box.className = "prose";
  // In the page (so that computed styles exist) but out of sight.
  box.style.cssText = "position:fixed;left:-9999px;top:0;width:760px;visibility:hidden";
  document.body.append(box);
  try {
    await drawShared(note, box);
    const maths = await mathStyles(box);
    const first = box.firstElementChild;
    if (first?.tagName === "H1") first.remove(); // the page has its own title
    const caveat = hand || box.querySelector(".board-diagram svg") ? `@font-face{font-family:"Caveat Variable";font-weight:400 700;src:url(${await dataUrl((await import("@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2?url")).default)}) format("woff2")}\n` : "";
    box.querySelectorAll("[data-line]").forEach((e) => e.removeAttribute("data-line"));
    box.querySelectorAll("img").forEach((i) => {
      if (!/^(data:image\/|https:)/.test(i.getAttribute("src") ?? "")) i.remove(); // it would show as a broken picture
    });
    box.querySelectorAll("a[href]").forEach((a) => {
      if (!/^https?:/.test(a.getAttribute("href")!)) a.replaceWith(...a.childNodes);
      else a.setAttribute("rel", "noopener noreferrer");
    });
    const css = (await import("./shared-page.css?raw")).default;
    const logo = (await (await fetch("./logo.svg")).text()).replace(/^[\s\S]*?(?=<svg)/, "").trim();
    const { pictures: _, ...data } = note;
    void _;
    const day = new Date(`${note.on}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(note.title)}</title>
<style>
${caveat}${maths}
${css}
</style>
</head>
<body class="${paper}${hand ? " hand" : ""}">
<main>
<header>
<p class="from">${note.by ? `From ${escapeHtml(note.by)}, ` : ""}${day}</p>
<h1>${first?.tagName === "H1" ? first.innerHTML : escapeHtml(note.title)}</h1>
</header>
<article>
${box.innerHTML}
</article>
</main>
<footer>
<span class="logo" aria-hidden="true">${logo}</span>
<p>Made with <a href="${SITE}" rel="noopener noreferrer">Rhetoric</a>, a free study app. To keep this note in yours, open a Track, press <b>New note</b>, then <b>Add a note from a friend</b>, and choose this file.</p>
</footer>
<script type="application/json" id="${BLOCK}">${JSON.stringify({ rhetoric: FORMAT, ...data }).replace(/</g, "\\u003c")}</script>
</body>
</html>
`;
  } finally {
    box.remove();
  }
}

const LATIN = Object.fromEntries(Object.entries(GREEK).map(([w, g]) => [g, w]));

export const fileNameFor = (title: string) => `${title.replace(/[Α-ω]/g, (g) => LATIN[g] ?? g).replace(/[\\/:*?"<>|#^[\]\n\r\t]/g, " ").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 80) || "Note"}.html`;

const cleanName = (s: unknown) => String(s ?? "").replace(/[^\p{L}\p{N} .'’-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
const LIMIT = 40 * 1024 * 1024;

/** Read a file a friend sent: a page made by Share, or any Markdown note. Throws a sentence the user can read. */
export async function readShared(file: File): Promise<SharedNote> {
  if (file.size > LIMIT) throw new Error("That file is too big to be a note.");
  const raw = await file.text();
  const plain = file.name.replace(/\.[^.]+$/, "");
  if (/\.(md|markdown|txt)$/i.test(file.name)) {
    const text = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    return { title: titleOf(text, plain), by: "", on: localDay(), text, pictures: {} };
  }
  // DOMParser runs nothing and loads nothing.
  const doc = new DOMParser().parseFromString(raw, "text/html");
  const block = doc.getElementById(BLOCK)?.textContent;
  let data: Partial<SharedNote> & { rhetoric?: number } = {};
  try {
    data = JSON.parse(block ?? "null") ?? {};
  } catch {
    /* handled below */
  }
  if (typeof data.text !== "string") throw new Error("This file was not made with Rhetoric's Share button, so there is no note in it to add.");
  if ((data.rhetoric ?? 0) > FORMAT) throw new Error("This note was shared from a newer Rhetoric. Update the app, then add it again.");
  const pictures: Record<string, string> = {};
  doc.querySelectorAll<HTMLImageElement>("img[data-file]").forEach((img) => {
    const name = img.dataset.file!;
    const src = img.getAttribute("src") ?? "";
    if (/^picture-\d+\.\w{3,4}$/.test(name) && /^data:image\/(png|jpeg|gif|webp|bmp|avif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(src)) pictures[name] = src;
  });
  const title = String(data.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || plain;
  return { title, by: cleanName(data.by), on: /^\d{4}-\d\d-\d\d$/.test(data.on ?? "") ? data.on! : localDay(), text: data.text, pictures };
}

/** Put a friend's note into a folder of the vault; returns where it went. */
export async function keepShared(note: SharedNote, dir: string): Promise<string> {
  const base = fileNameFor(note.title).replace(/\.html$/, "");
  let rel = "";
  for (let i = 1; !rel; i++) {
    const name = i === 1 ? base : `${base} (${i})`;
    // A note of the same name stays as it is; this one gets a number.
    if (i < 50 && (await api.readText(`${dir ? `${dir}/` : ""}${name}.md`).then(() => true, () => false))) continue;
    rel = await api.createNote(dir, name);
  }
  const slug = stem(rel).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "note";
  let text = note.text;
  for (const [name, data] of Object.entries(note.pictures)) {
    const [head, b64] = data.split(",");
    const ext = extOf(name);
    let out = b64;
    if (head.includes("svg")) {
      // An SVG can carry scripts; keep only the drawing.
      const { default: DOMPurify } = await import("dompurify");
      const svg = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      const clean = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } });
      out = btoa([...new TextEncoder().encode(clean)].map((c) => String.fromCharCode(c)).join(""));
    }
    const file = `pictures/${slug}-${name.replace(/\D/g, "")}.${ext}`;
    await api.writeBase64(`${dir ? `${dir}/` : ""}${file}`, out);
    text = text.split(`](${name})`).join(`](${file})`);
  }
  const from = note.by ? `shared-by: ${note.by}\n` : "";
  await api.writeText(rel, `---\n${from}shared-on: ${note.on}\n---\n\n${/^\s*#\s/.test(text) ? "" : `# ${note.title}\n\n`}${text}`);
  return rel;
}

