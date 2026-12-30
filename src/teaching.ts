import { api, readJson, writeJson, type Skill, type Track } from "./api";
import { frontmatter } from "./github";
import { LIKE_3B1B, SKILL_TEMPLATES, ULTIMATE_TEACHER, skillFile, type SkillTemplate } from "./skillTemplates";

/** How tutorials teach. A style is a skill: one of those that come with Rhetoric, or
 *  any SKILL.md in the reader's own library. The agent gets its whole text with the request. */

export interface Style {
  /** The name of the skill's folder. */
  id: string;
  /** What the reader sees. */
  name: string;
  about: string;
  /** The file, once there is one. The built-in ones work without. */
  rel?: string;
  own: boolean;
}

export const LIKE_THE_BEST = "teach-like-the-best";
export const ULTIMATE = ULTIMATE_TEACHER.folder;
export const FILMS = LIKE_3B1B.folder;
const BUILT_IN: { t: SkillTemplate; name: string; about: string }[] = [
  { t: ULTIMATE_TEACHER, name: "Ultimate teacher", about: "The whole topic from A to Z, like a lecture: see it, then learn to spot it in a question and solve every kind, with nothing left out." },
  { t: LIKE_3B1B, name: "3Blue1Brown", about: "Every point is a live animation that plays while it is explained. Formulas come last." },
  { t: SKILL_TEMPLATES.find((t) => t.folder === LIKE_THE_BEST)!, name: "Teach like the best", about: "A live simulation, then what we do and why at every step, and where marks are lost." },
];
/** For those who never chose one. */
const FIRST = ULTIMATE;
const isBuiltIn = (id: string) => BUILT_IN.some((b) => b.t.folder === id);

const pretty = (s: string) => {
  const w = s.replace(/[-_]+/g, " ").trim();
  return w.charAt(0).toUpperCase() + w.slice(1);
};
const TEACHES = /teach|tutor|explain|lesson|lectur|instruct|professor|socrat|feynman/i;

/** The ones that come with Rhetoric, then everything in the library, the ones about teaching first. */
export function stylesFrom(skills: Skill[]): Style[] {
  const own = skills
    .filter((s) => !isBuiltIn(s.folder))
    .map((s) => ({ id: s.folder, name: pretty(s.name), about: s.description, rel: s.rel, own: true }))
    .sort((a, b) => Number(TEACHES.test(`${b.name} ${b.about}`)) - Number(TEACHES.test(`${a.name} ${a.about}`)) || a.name.localeCompare(b.name));
  // the same folder in a Track and in the vault: the Track's one counts
  const seen = new Map<string, Style>();
  own.forEach((s) => (!seen.has(s.id) || !s.rel!.startsWith(".claude/")) && seen.set(s.id, s));
  return [...BUILT_IN.map(({ t, name, about }) => ({ id: t.folder, name, about, rel: skills.find((s) => s.folder === t.folder && s.scope === "track")?.rel ?? skills.find((s) => s.folder === t.folder)?.rel, own: false })), ...seen.values()];
}
export const stylesFor = async (t: Track | undefined) => stylesFrom(await api.listSkills(t?.rel ?? "").catch(() => []));
export const nameOfStyle = (id: string | undefined, list: Style[]) => list.find((s) => s.id === id)?.name ?? (id ? pretty(id) : "");

/** The skill as the agent has to read it, without its header. */
export async function styleText(s: Style): Promise<string> {
  const file = s.rel ? await api.readText(s.rel).catch(() => null) : null;
  if (file?.trim()) return frontmatter(file).body.trim() || file.trim();
  return BUILT_IN.find((b) => b.t.folder === s.id)?.t.body.trim() ?? "";
}
/** A file to open and change. A built-in one gets its own copy in the library first. */
export async function editable(s: Style): Promise<string> {
  if (s.rel) return s.rel;
  const t = BUILT_IN.find((b) => b.t.folder === s.id)!.t;
  const rel = `.claude/skills/${t.folder}/SKILL.md`;
  await api.writeText(rel, skillFile(t));
  return rel;
}

/* ---------- the reader's choice ---------- */

const FILE = ".rhetoric/teaching.json";
const CHANGED = "rhetoric-teaching";
export const chosenStyle = async () => (await readJson<{ style?: string }>(FILE, {})).style ?? FIRST;
export async function chooseStyle(id: string) {
  await writeJson(FILE, { ...(await readJson(FILE, {})), style: id });
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: id }));
}
export function onStyle(f: (id: string) => void) {
  const g = (e: Event) => f((e as CustomEvent<string>).detail);
  window.addEventListener(CHANGED, g);
  return () => window.removeEventListener(CHANGED, g);
}
export async function setOutside(outside: boolean) {
  await writeJson(FILE, { ...(await readJson(FILE, {})), outside });
}
/** The one to teach with: the wish, or the first one when that skill is gone. */
export const pickStyle = (id: string | undefined, list: Style[]) => list.find((s) => s.id === id) ?? list[0];

/** The agent asks how the reader wants to be taught, and writes the skill. */
export const WRITE_TEACHING =
  "Help me write a teaching skill: how I want tutorials to teach me. Interview me with a few short questions, one at a time: whose lessons I like and what they do, in what order things should come, how it should sound, how much I want to try myself, and what I never want. " +
  "Then write it as .claude/skills/<short-name>/SKILL.md in this folder, with name and description in the frontmatter (the description starts with \"Teaching style:\" and stands between double quotes, because of the colon), then the headings \"The order\", \"How it sounds\", \"Always\" and \"Never\". At most one page. Show me the file before saving. When it is saved, tell me that I can choose it under \"Teach me like\" on the Path.";

/* ---------- in the request ---------- */

const MOST = 14_000;
/** The whole skill, so that an agent that doesn't look for skills follows it too. */
export async function styleWords(vault: string, s: Style): Promise<string> {
  const text = await styleText(s);
  const file = s.rel ? `${vault.replace(/[\\/]$/, "")}/${s.rel}` : "";
  const cut = text.length > MOST;
  return (
    `HOW TO TEACH. I chose the teaching style "${s.name}". This is the whole skill. Follow it on every page: it decides how you explain, in what order, and how it sounds. Where it says something else than the plan for the pages below, the skill wins; only the files and their format must stay as I say.\n\n` +
    `<<< ${s.name}\n${cut ? text.slice(0, MOST) : text}\n>>>\n\n` +
    `${cut ? `That was only the first part. Read the rest in ${file} before you start.\n\n` : ""}${s.own && file && /\]\((?!https?:)[^)]+\)|references\/|scripts\//.test(text) ? `Files it talks about are in ${file.replace(/\/[^/]+$/, "")}.\n\n` : ""}`
  );
}
