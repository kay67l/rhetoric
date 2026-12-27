import { parse, type Node } from "acorn";
import { mendFormulas } from "./strings";

/** A script that never ends would freeze the whole app, so every loop checks the clock. */

export interface Bad {
  message: string;
  line?: number;
}

const LOOPS = new Set(["ForStatement", "WhileStatement", "DoWhileStatement", "ForInStatement", "ForOfStatement"]);

export function clean(raw: string): string {
  let s = raw.replace(/^\uFEFF/, "");
  const fence = /^\s*```[a-z]*\s*\n([\s\S]*?)\n?```\s*$/i.exec(s); // agents like to wrap code
  if (fence) s = fence[1];
  return mendFormulas(s)
    .replace(/^[ \t]*import\s[^\n]*$/gm, (l) => `// ${l.trim()}`)
    .replace(/^([ \t]*)export\s+(default\s+)?(?=(const|let|var|function|class|async)\b)/gm, "$1");
}

/** The script with a check in every loop. Throws a Bad when it can't be read. */
export function guard(source: string): string {
  let tree: Node;
  try {
    tree = parse(source, { ecmaVersion: "latest", sourceType: "script", allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true, locations: true });
  } catch (e) {
    const x = e as Error & { loc?: { line: number } };
    throw { message: x.message.replace(/ \(\d+:\d+\)$/, ""), line: x.loc?.line } satisfies Bad;
  }
  const cuts: { at: number; text: string }[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const node = n as Node & { body?: Node; loc?: { start: { line: number } } };
    if (typeof node.type !== "string") return;
    if (LOOPS.has(node.type) && node.body) {
      const b = node.body;
      const check = `__loop(${node.loc?.start.line ?? 0});`;
      if (b.type === "BlockStatement") cuts.push({ at: b.start + 1, text: check });
      else cuts.push({ at: b.start, text: `{${check}` }, { at: b.end, text: "}" });
    }
    for (const [k, v] of Object.entries(node)) if (k !== "loc" && k !== "type") walk(v);
  };
  walk(tree);
  let out = source;
  // from the end, so that earlier places stay right; inner closing brackets come first
  cuts.sort((a, b) => b.at - a.at || (a.text === "}" ? -1 : 1));
  for (const c of cuts) out = out.slice(0, c.at) + c.text + out.slice(c.at);
  return out;
}

let count = 0;
let began = 0;
const MOST = 2500; // ms for one go
export const startClock = () => (began = performance.now());
export function loop(line: number) {
  if ((++count & 1023) === 0 && performance.now() - began > MOST) {
    began = performance.now();
    throw Object.assign(new Error("This loop never ends, or takes far too long, so Rhetoric stopped it."), { line });
  }
}

/** The name somebody probably meant. */
export function nearest(word: string, names: string[]): string | null {
  const far = (a: string, b: string) => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  const best = names.map((n) => [n, far(word, n)] as const).sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= Math.max(1, Math.floor(word.length / 3)) ? best[0] : null;
}
