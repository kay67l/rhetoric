import { Marked, type TokenizerAndRendererExtension } from "marked";
import markedKatex from "marked-katex-extension";
import DOMPurify from "dompurify";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** [[Page]], [[Page#Heading|label]] and ![[embed.png]] (Obsidian syntax). */
const wikilink: TokenizerAndRendererExtension = {
  name: "wikilink",
  level: "inline",
  start(src: string) {
    const i = src.search(/!?\[\[/);
    return i < 0 ? undefined : i;
  },
  tokenizer(src: string) {
    const m = /^(!?)\[\[([^\]\n]+?)\]\]/.exec(src);
    if (!m) return undefined;
    const [target, label] = m[2].split("|");
    const [page, heading] = target.split("#");
    return {
      type: "wikilink",
      raw: m[0],
      embed: m[1] === "!",
      page: page.trim(),
      heading: heading?.trim() ?? "",
      label: (label ?? (heading && !page ? heading : page)).trim(),
    };
  },
  renderer(token) {
    const page = escapeHtml(token.page as string);
    const label = escapeHtml(token.label as string);
    if (token.embed) {
      return `<span class="embed" data-embed="${page}">${label}</span>`;
    }
    return `<a class="wikilink" href="#" data-wikilink="${page}">${label}</a>`;
  },
};

const md = new Marked({ gfm: true, breaks: false });
md.use(markedKatex({ throwOnError: false, nonStandard: true }));
md.use({ extensions: [wikilink] });

export interface Rendered {
  html: string;
  properties: [string, string][];
}

/** Split YAML frontmatter into simple key/value pairs shown above the page. */
function splitFrontmatter(text: string): { body: string; properties: [string, string][] } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { body: text, properties: [] };
  const properties: [string, string][] = [];
  let lastKey = "";
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (kv) {
      lastKey = kv[1];
      properties.push([kv[1], kv[2]]);
    } else if (/^\s+-\s+/.test(line) && lastKey) {
      const p = properties[properties.length - 1];
      p[1] = p[1] ? `${p[1]}, ${line.replace(/^\s+-\s+/, "")}` : line.replace(/^\s+-\s+/, "");
    }
  }
  return { body: text.slice(m[0].length), properties };
}

/** "**What:** ..." and "**Why:** ..." are two lines, also when the agent leaves no empty line between them. */
export const ownLines = (text: string) => text.replace(/([^\n])[ \t]*\n(?=[ \t]*\*\*(?:what|why|check)\b[^*\n]{0,20}\*\*)/gi, "$1  \n");

export function renderMarkdown(text: string): Rendered {
  const { body, properties } = splitFrontmatter(text);
  // Each top-level block carries the source line it starts on, so a note can be
  // reopened at the same line, in Read or in Edit.
  let line = text.slice(0, text.length - body.length).split("\n").length - 1;
  let raw = "";
  for (const token of md.lexer(body)) {
    raw += (md.parser([token]) as string).replace(/^(\s*<[a-z][a-z0-9]*)/i, `$1 data-line="${line}"`);
    line += token.raw.split("\n").length - 1;
  }
  const html = DOMPurify.sanitize(raw, {
    ADD_ATTR: ["data-wikilink", "data-embed", "data-line", "target"],
  });
  return { html, properties };
}

/** Turn Obsidian callouts (> [!note] Title) into styled boxes, in place. */
export function decorateCallouts(root: HTMLElement) {
  root.querySelectorAll("blockquote").forEach((bq) => {
    const first = bq.querySelector("p");
    if (!first) return;
    const m = /^\[!(\w+)\]([+-]?)[ \t]*([^\n]*)\n?([\s\S]*)$/.exec(first.innerHTML);
    if (!m) return;
    const kind = m[1].toLowerCase();
    bq.classList.add("callout", `callout-${kind}`);
    const title = document.createElement("div");
    title.className = "callout-title";
    title.innerHTML = m[3] || kind.charAt(0).toUpperCase() + kind.slice(1);
    first.innerHTML = m[4];
    if (!first.innerHTML.trim()) first.remove();
    bq.prepend(title);
  });
}
