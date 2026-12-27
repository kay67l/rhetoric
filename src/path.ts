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

export const askPrompt = (t: Track) =>
  `Draft my learning path for ${t.name} as a flowchart. Read the course hub, outline, roadmap, materials, notes and past questions in this folder first.

Write it to path.md in this Track folder in exactly this format (Rhetoric draws it as a flowchart):

# ${t.name}: learning path

One or two sentences on how the path is ordered.

\`\`\`path
{ "steps": [
  { "id": "sets", "title": "Sets and number systems", "group": "Block 1", "after": [], "why": "One line on what to learn and why it comes here", "notes": ["notes/sets.md"], "questions": "questions/01-sets.md", "status": "todo" }
] }
\`\`\`

Rules: one step per topic I must learn, in a sensible order; "after" lists the ids that must come first (topics can branch and join); "group" is the block, unit or week from the roadmap; "notes" and "questions" point to real files in this Track when they exist; keep my "id" and "status" values if path.md already exists (tutorials and reviews are found by the id). Show me the steps before writing the file.`;

/** The steps of a Track's path; none when there is no path yet. */
export const loadSteps = (t: Track): Promise<Step[]> =>
  api.readText(pathRel(t)).then(
    (text) => parsePath(text).data?.steps ?? [],
    () => [],
  );
