import { api, type Track } from "./api";

/** A Track's learning path: a flowchart of what to learn, in order.
 *  Stored in `<track>/path.md` as a ```path JSON block the agent writes,
 *  plus any Markdown notes around it. */

export type StepStatus = "todo" | "learning" | "done";
export interface Step {
  id: string;
  title: string;
  after?: string[];
  group?: string; // block / unit / week
  why?: string; // short description
  notes?: string[]; // vault-relative files or [[links]]
  questions?: string; // question bank file
  cards?: string; // flashcard file
  status?: StepStatus;
  /** The last step of a broad topic, where its parts come together. */
  together?: boolean;
}
export interface PathData {
  steps: Step[];
}

export const pathRel = (t: Track) => (t.rel ? `${t.rel}/path.md` : "path.md");

export const BLOCK = /```path\s*\n([\s\S]*?)\n```/;

export function parsePath(text: string): { data: PathData | null; error: string } {
  const m = BLOCK.exec(text);
  if (!m) return { data: null, error: "No ```path block found in path.md." };
  try {
    const d = JSON.parse(m[1]) as PathData | Step[];
    const steps = Array.isArray(d) ? d : d.steps;
    if (!Array.isArray(steps)) throw new Error("steps must be a list");
    return { data: { steps: steps.filter((s) => s && s.id && s.title) }, error: "" };
  } catch (e) {
    return { data: null, error: `path.md has a mistake in its JSON: ${(e as Error).message}` };
  }
}

export const writeBack = (text: string, data: PathData) => text.replace(BLOCK, () => "```path\n" + JSON.stringify(data, null, 2) + "\n```");

export const pathFile = (title: string, steps: Step[], intro = "") =>
  `# ${title}: learning path\n\n${intro || "The order to learn this course in. Each box is a step; arrows show what comes first. Edit the JSON below or ask the agent to change it."}\n\n\`\`\`path\n${JSON.stringify({ steps }, null, 2)}\n\`\`\`\n`;

/** Quick local draft from the roadmap's headings (no agent needed). */
export function draftFromRoadmap(text: string): Step[] {
  const steps: Step[] = [];
  let group = "";
  for (const line of text.split("\n")) {
    const h2 = /^##\s+(.+)/.exec(line);
    const h3 = /^###\s+(.+)/.exec(line);
    const item = /^\s*[-*]\s+(?:\[[ x/]\]\s*)?(.+)/i.exec(line);
    if (h2) {
      group = h2[1].replace(/[*_`]/g, "").trim();
      continue;
    }
    const title = h3?.[1] ?? (item && /checkpoint|topic|week|lecture/i.test(item[1]) ? item[1] : null);
    if (!title) continue;
    const clean = title.replace(/[*_`[\]]/g, "").trim();
    const id = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || `s${steps.length}`;
    steps.push({ id: steps.some((s) => s.id === id) ? `${id}-${steps.length}` : id, title: clean, group, after: steps.length ? [steps[steps.length - 1].id] : [], status: "todo" });
  }
  if (!steps.length) {
    // headings only
    text.split("\n").forEach((l) => {
      const h = /^##\s+(.+)/.exec(l);
      if (h) {
        const id = `s${steps.length + 1}`;
        steps.push({ id, title: h[1].trim(), after: steps.length ? [steps[steps.length - 1].id] : [], status: "todo" });
      }
    });
  }
  return steps.slice(0, 80);
}

/* ---------- one idea in each step ---------- */

/** A step becomes one tutorial, so agents get the "learning-path" skill with every request about a path. */
const SMALL =
  `One step is one tutorial, so one step is ONE idea or ONE method that can be asked in an exam question by itself. Never pack several topics into one step to keep the path short: a title with "and", a comma, or a colon with a list behind it is more than one step. ` +
  `"Complex numbers: polar form, De Moivre's theorem, logarithms and powers" is wrong: polar form, powers with De Moivre's theorem, roots, logarithms and complex powers are five steps in the group "Complex numbers". A chapter gives 5 to 12 steps, a course of one semester 30 to 70.`;
const guideWords = (guide: string) => `Read ${guide} first: it says how to make a path in small steps, and how to check it. Follow it.`;

export const askPrompt = (t: Track, guide: string) =>
  `Draft my learning path for ${t.name} as a flowchart. ${guideWords(guide)} Then read the course hub, outline, roadmap, materials, notes and past questions in this folder.

${SMALL}

Write it to path.md in this Track folder in exactly this format (Rhetoric draws it as a flowchart):

# ${t.name}: learning path

One or two sentences on how the path is ordered.

\`\`\`path
{ "steps": [
  { "id": "sets-union", "title": "Sets: union", "group": "Sets", "after": ["sets-notation"], "why": "One line on what to learn and why it comes here", "notes": ["notes/sets.md"], "questions": "questions/01-sets.md", "status": "todo" }
] }
\`\`\`

Rules: a sensible order; "after" lists the ids that must come first (topics can branch and join); "group" is the broad topic, with the block or week from the roadmap in front if there is one; "notes" and "questions" point to real files in this Track when they exist; keep my "id" and "status" values if path.md already exists (tutorials and reviews are found by the id). Before you write the file, go through every title once more and split the ones that hold more than one topic. Then show me the steps by broad topic, and write the file when I agree.`;

export const improvePrompt = (guide: string) =>
  `Update path.md in this Track. ${guideWords(guide)} Re-read my outline, notes, roadmap and question banks, add missing topics, fix the order, and split every step that holds more than one topic. ${SMALL} ` +
  `Keep every step that is there with its id and status, because my tutorials and reviews are found by the id: put the small steps in front of the old one, and keep the old one behind them with "together": true. Show me what changes first.`;

/** What a title names: "Complex numbers: polar form, roots and logarithms" is three topics under one head. */
export function topicsIn(title: string): { head: string; parts: string[] } {
  const m = /^(.{3,60}?)(?::\s+|\s+[–—-]\s+)(.+)$/.exec(title.trim()) ?? /^(.{3,60}?)\s*\((.+)\)$/.exec(title.trim());
  const split = (s: string) => s.split(/\s*[,;&+]\s*(?:and\s+)?|\s+and\s+|\s+\/\s+/i).map((x) => x.trim().replace(/\.$/, "")).filter(Boolean);
  return m ? { head: m[1].trim(), parts: split(m[2]) } : { head: "", parts: split(title) };
}
/** On the map the broad topic stands under the title already. */
export const shortTitle = (s: Step) => {
  const { head } = topicsIn(s.title);
  return head && /:/.test(s.title) && s.group?.toLowerCase().endsWith(head.toLowerCase()) && !s.together ? capital(s.title.slice(s.title.indexOf(":") + 1).trim()) : s.title;
};
/** Several topics in one step: each would get a few lines of its tutorial. */
export const isCrowded = (s: Step) => {
  const { head, parts } = topicsIn(s.title);
  return !s.together && parts.length >= (head ? 2 : 3);
};

export interface Part {
  title: string;
  why?: string;
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A first list for a step that is split, from the words of its title. */
export function partsOfStep(s: Step): Part[] {
  const { head, parts } = topicsIn(s.title);
  return parts.map((p) => ({ title: head ? `${head}: ${p}` : capital(p) }));
}
/** Put small steps in front of a big one. With `keep` it stays behind them, with everything that hangs on its id. */
export function splitStep(steps: Step[], id: string, parts: Part[], keep: boolean): Step[] {
  const old = steps.find((s) => s.id === id);
  if (!old || !parts.length) return steps;
  const taken = new Set(steps.map((s) => s.id));
  const { head } = topicsIn(old.title);
  const group = head && !old.group?.toLowerCase().includes(head.toLowerCase()) ? (old.group ? `${old.group}: ${head}` : head) : old.group;
  const notes = [...(old.notes ?? []), ...(old.questions ? [old.questions] : [])];
  let before = old.after ?? [];
  const fresh = parts.map((p) => {
    const base = p.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "step";
    let own = base;
    for (let i = 2; taken.has(own); i++) own = `${base}-${i}`;
    taken.add(own);
    const s: Step = { id: own, title: p.title, ...(group ? { group } : {}), after: before, ...(p.why ? { why: p.why } : {}), ...(notes.length ? { notes } : {}), status: "todo" };
    before = [own];
    return s;
  });
  if (keep) return steps.flatMap((s) => (s === old ? [...fresh, { ...old, ...(group ? { group } : {}), after: before, together: true }] : [s]));
  return steps.flatMap((s) => (s === old ? fresh : [{ ...s, ...(s.after ? { after: s.after.map((a) => (a === id ? before[0] : a)) } : {}) }]));
}

/** The agent's finer list. It never touches path.md: Rhetoric puts the steps in when the reader agrees. */
export const SPLIT_FILE = ".rhetoric/path-split.txt";
export const splitPrompt = (vault: string, t: Track, big: Step[], guide: string) =>
  `On my learning path for ${t.name}, ${big.length > 1 ? "these steps are" : "this step is"} too big, because ${big.length > 1 ? "each" : "it"} holds more than one topic:\n${big.map((s) => `- ${s.id}: ${s.title}`).join("\n")}\n\n` +
  `${guideWords(guide)} Look in my outline, notes and past questions in this Track for what belongs in ${big.length > 1 ? "each" : "it"}, and add what a good textbook has there and my files forgot. ${SMALL}\n\n` +
  `Don't change path.md. Only write the small steps down, in the order I should learn them, and save them with your file-writing tool as ${vault.replace(/[\\/]$/, "")}/${SPLIT_FILE}, in exactly this form, with the id behind the # and nothing else in the file:\n\n` +
  `${big.map((s) => `# ${s.id}\ntitle of the first small step | one line on what I will be able to do\ntitle of the next one | one line`).join("\n\n")}\n\n` +
  `Leave out steps that are on my path already. Rhetoric shows me the list and puts the steps into my path when I agree. When it is saved, just say "The list is ready".`;
export function parseSplit(text: string): Map<string, Part[]> {
  const out = new Map<string, Part[]>();
  let now: Part[] | null = null;
  for (const l of text.split(/\r?\n/)) {
    const h = /^#+\s*(.+?)\s*$/.exec(l);
    if (h) out.set(h[1].replace(/[`*]/g, "").split(/[:\s]/)[0], (now = []));
    else if (now && l.trim() && !/^```/.test(l)) {
      const [title, ...why] = l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").split(/\s\|\s/);
      if (title.trim()) now.push({ title: title.trim(), why: why.join(" | ").trim() || undefined });
    }
  }
  return out;
}

/** The steps of a Track's path; none when there is no path yet. */
export const loadSteps = (t: Track): Promise<Step[]> =>
  api.readText(pathRel(t)).then(
    (text) => parsePath(text).data?.steps ?? [],
    () => [],
  );
