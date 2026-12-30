import { api, type Track } from "./api";
import { frontmatter } from "./github";
import { LEARNING_PATH, type SkillTemplate } from "./skillTemplates";

/** A skill as a file that every agent may read, whatever folder it runs in. The reader's own
 *  copy in the library counts, or else the one that comes with Rhetoric. */
export async function skillGuide(vault: string, t: Track | undefined, skill: SkillTemplate): Promise<string> {
  const copies = (await api.listSkills(t?.rel ?? "").catch(() => [])).filter((s) => s.folder === skill.folder);
  const own = copies.find((s) => s.scope === "track") ?? copies[0];
  const text = own && frontmatter(await api.readText(own.rel).catch(() => "")).body.trim();
  const rel = `.rhetoric/${skill.folder}.md`;
  await api.writeText(rel, `${text || skill.body.trim()}\n`);
  return `${vault.replace(/[\\/]$/, "")}/${rel}`;
}
export const pathGuide = (vault: string, t?: Track) => skillGuide(vault, t, LEARNING_PATH);

/** For an agent that is asked for a path in the chat, without a button. */
export const pathRules = (vault: string) =>
  `When the user asks for a learning path, a study path or a roadmap for a course, or wants one changed, first read ${vault.replace(/[\\/]$/, "")}/.rhetoric/${LEARNING_PATH.folder}.md and follow it: every idea or method gets a step of its own, never several topics in one step, in the file path.md of that course. For any other request leave path.md as it is, also when a skill talks about teaching: tutorials, marks and reviews hang on the ids in it.`;
