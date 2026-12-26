import { api, readJson, writeJson } from "./api";

/** Tutorials for the labs: one Markdown file each, the same for ours and for the
 *  ones the agent writes. "- [ ] step" is something to tick, and "  > text" below
 *  it is what you should see, hidden until you ask. */
export interface GuideItem {
  text: string;
  see?: string;
  key: string;
  tick: boolean;
}
export interface GuidePart {
  title: string;
  items: GuideItem[];
  words: string;
}
export interface Guide {
  minutes?: number;
  about?: string;
  parts: GuidePart[];
}

const ours = import.meta.glob<string>("./guides/*.md", { query: "?raw", import: "default" });
const names = new Set(Object.keys(ours).map((k) => k.split("/").pop()!.replace(".md", "")));
/** Where the agent saves one for a lab that the reader added. */
export const guideFile = (id: string) => `.rhetoric/lab-guides/${id}.md`;
export const hasGuide = (id: string) => names.has(id);

export async function readGuide(id: string): Promise<Guide | null> {
  const text = hasGuide(id) ? await ours[`./guides/${id}.md`]() : await api.readText(guideFile(id)).catch(() => "");
  return text.trim() ? parseGuide(text) : null;
}

export function parseGuide(text: string): Guide {
  const g: Guide = { parts: [] };
  let part: GuidePart | null = null;
  let last: GuideItem | null = null;
  for (const raw of text.replace(/^---\n[\s\S]*?\n---\n/, "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    const head = /^##+\s+(.+)$/.exec(line);
    if (head) {
      g.parts.push((part = { title: head[1], items: [], words: "" }));
      last = null;
      continue;
    }
    if (!part) {
      const time = /^time:\s*(\d+)/i.exec(line);
      const about = /^for:\s*(.+)/i.exec(line);
      if (time) g.minutes = Number(time[1]);
      if (about) g.about = about[1];
      continue;
    }
    const item = /^\s*[-*]\s+(\[[ xX]\]\s+)?(.+)$/.exec(line) ?? /^\s*\d+[.)]\s+()(.+)$/.exec(line);
    const see = /^\s+>\s*(.*)$/.exec(raw) ?? (last ? /^>\s*(.*)$/.exec(raw) : null);
    if (see && last) last.see = `${last.see ? `${last.see} ` : ""}${see[1]}`;
    else if (item) part.items.push((last = { text: item[2], key: `${part.title}:${item[2].slice(0, 60)}`, tick: !!item[1] || /step|try|start/i.test(part.title) }));
    else if (line.trim()) {
      if (last) last.text += ` ${line.trim()}`;
      else part.words += `${line}\n`;
    }
  }
  return g;
}

/** What to ask the agent for a lab without a tutorial. */
export function guidePrompt(vaultPath: string, lab: { id: string; title: string; about: string; url: string }) {
  const file = `${vaultPath.replace(/[\\/]$/, "")}/${guideFile(lab.id)}`;
  return (
    `Write me a tutorial for the lab "${lab.title}" (${lab.url}), so that I can use it to the fullest. ${lab.about && lab.about !== lab.url ? `What it is: ${lab.about}. ` : ""}` +
    `Look at its own documentation first if you can open web pages, and use the exact names of its buttons. If you are not sure of a name, describe the button instead.\n\n` +
    `Save it with your file-writing tool as ${file}, in exactly this form; Rhetoric shows it beside the lab:\n\n` +
    `time: 10\nfor: what it is good for, in a few words\n\n## First steps\n- [ ] one thing to do, and what happens\n\n## Everything it can do\n- one feature\n\n## Try these\n- [ ] an experiment or exercise from my course, with real numbers\n  > what I should see, and why\n\n## Tips\n- one tip\n\n` +
    `Use 6 to 10 first steps and 3 to 5 experiments. Work out the numbers in the answers and check them. Short plain sentences.`
  );
}

const FILE = ".rhetoric/lab-progress.json";
type Progress = Record<string, string[]>;
export const loadTicks = () => readJson<Progress>(FILE, {});
export async function saveTick(id: string, key: string, on: boolean): Promise<Progress> {
  const p = await loadTicks();
  const old = p[id] ?? [];
  p[id] = on ? [...new Set([...old, key])] : old.filter((k) => k !== key);
  await writeJson(FILE, p);
  return p;
}
export const doneOf = (g: Guide, ticks: string[] = []) => {
  const all = g.parts.flatMap((p) => p.items.filter((i) => i.tick));
  return { done: all.filter((i) => ticks.includes(i.key)).length, of: all.length };
};
