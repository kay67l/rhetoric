import { emit } from "@tauri-apps/api/event";
import { api } from "../api";
import { loners, questionsOf, readMap } from "../maps";

/** Preview only: pretend the agent asks about the map that is open. */
export async function playDemoMap(prompt: string) {
  const file = /in (\S+-questions\.md)/.exec(prompt)?.[1];
  if (!file) return;
  const rel = file.replace(/-questions\.md$/, ".canvas");
  const m = readMap(await api.readText(rel));
  const name = (id: string) => m.ideas.find((i) => i.id === id)!.text;
  const vague = m.arrows.find((a) => !a.label.trim());
  const first = m.arrows.find((a) => a !== vague);
  const out = [
    first && `- [ ] (${name(first.from)} → ${name(first.to)}) You say "${first.label}". What happens to ${name(first.to)} when ${name(first.from)} changes? Does your word say that?`,
    vague && `- [ ] (${name(vague.from)} → ${name(vague.to)}) What does this arrow mean: that one causes the other, or that one needs it?`,
    ...loners(m).slice(0, 1).map((i) => `- [ ] (${i.text}) This stands alone. What would you need it for in a real problem?`),
    "- [ ] (missing) How would you find out, before solving anything, whether there is one answer, none, or endlessly many? Is that on your map?",
  ].filter(Boolean);
  await new Promise((r) => setTimeout(r, 2600));
  const about = questionsOf(rel);
  await api.writeText(about, `# Questions about my map\n${out.join("\n")}\n`);
  await emit("vault://changed", [about]);
}
