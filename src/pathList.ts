import { isCrowded, topicsIn, type Step } from "./path";
import { alike, stems } from "./topicFiles";

/** The path as chapters with their steps, and finding a step by any word: with small steps a
 *  course has fifty of them, too many to look for on a flowchart. */

export interface Chapter {
  name: string;
  /** The block or week it is in, when the steps only say that. */
  within?: string;
  steps: Step[];
}
/** "Block 2" says when something comes, not what it is about. */
const PLAIN = /^(?:block|unit|week|part|module|chapter|section|semester|term|topic|level)\s*[\divxlc]*$/i;
export const LOOSE = "Other steps";
/** "Block 1: Complex numbers" is the chapter Complex numbers, in Block 1. */
const groupOf = (s: Step): { name: string; within?: string } => {
  const group = s.group?.trim() ?? "";
  const m = /^(.+?)\s*[:–—-]\s+(.+)$/.exec(group);
  return m && PLAIN.test(m[1]) ? { name: m[2], within: m[1] } : PLAIN.test(group) ? { name: "", within: group } : { name: group };
};
const headOf = (s: Step) => (s.title.includes(":") ? topicsIn(s.title).head : "").toLowerCase();

/** The order of the file, but never a step before the ones it needs. */
export function inOrder(steps: Step[]): Step[] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const out: Step[] = [];
  const seen = new Set<string>();
  const visit = (s: Step) => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    for (const a of s.after ?? []) if (byId.has(a)) visit(byId.get(a)!);
    out.push(s);
  };
  steps.forEach(visit);
  return out;
}

export function byChapter(steps: Step[]): Chapter[] {
  const heads = new Map<string, number>();
  const count = (name: string, n: number) => name && heads.set(name.toLowerCase(), (heads.get(name.toLowerCase()) ?? 0) + n);
  for (const s of steps) {
    count(headOf(s), 1);
    count(groupOf(s).name, 2); // the name of a chapter already, with one step or many
  }
  const out = new Map<string, Chapter & { withins: Set<string> }>();
  for (const s of inOrder(steps)) {
    const { name: group, within } = groupOf(s);
    // "Complex numbers: roots" in "Block 1" belongs to Complex numbers, and so does "Complex numbers" itself
    const head = s.title.includes(":") ? topicsIn(s.title).head : s.title.trim();
    const own = !group && (heads.get(head.toLowerCase()) ?? 0) > 1 ? head : "";
    const name = group || own || within || LOOSE;
    const c = out.get(name.toLowerCase()) ?? { name, withins: new Set<string>(), steps: [] };
    c.steps.push(s);
    if (within && within !== name) c.withins.add(within);
    out.set(name.toLowerCase(), c);
  }
  return [...out.values()]
    .map(({ withins, ...c }) => ({ ...c, ...(withins.size ? { within: [...withins].join(", ") } : {}) }))
    .sort((a, b) => Number(a.name === LOOSE) - Number(b.name === LOOSE));
}
/** The title of a step under the name of its chapter, which doesn't need saying twice. */
export function titleUnder(chapter: string, s: Step): string {
  const { head } = topicsIn(s.title);
  if (!head || !s.title.includes(":") || s.together || !chapter.toLowerCase().endsWith(head.toLowerCase())) return s.title;
  const rest = s.title.slice(s.title.indexOf(":") + 1).trim();
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Steps that hold several topics. In a chapter that is in small steps already, "Union and intersection" is fine as one. */
export const crowdedIn = (steps: Step[]): Step[] => {
  const small = new Set(byChapter(steps).filter((c) => c.name !== LOOSE && c.steps.length > 4).flatMap((c) => c.steps));
  return steps.filter((s) => isCrowded(s) && (topicsIn(s.title).parts.length > 2 || !small.has(s)));
};

/* ---------- finding a step ---------- */

export interface StepHit {
  step: Step;
  chapter: string;
  /** What the word was found in, when it is inside the tutorial of the step. */
  inside?: string;
}
const FILLER = new Set("a an the of in on to for with and or my step steps topic part about how what is".split(" "));
const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "");
/** "equations" finds "equation", and "logar" finds "logarithms". */
const has = (text: string, word: string) => plain(text).includes(word) || stems(word).some((w) => alike(w, stems(text)) === 1);

/** `inside`: what the tutorial of a step teaches, line by line. */
export function findSteps(steps: Step[], asked: string, inside: Map<string, string[]> = new Map()): StepHit[] {
  const all = plain(asked).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const words = all.filter((w) => !FILLER.has(w)).length ? all.filter((w) => !FILLER.has(w)) : all;
  if (!words.length) return [];
  const hits = byChapter(steps).flatMap((c) =>
    c.steps.map((step) => {
      const places: [string, number][] = [[step.title, 6], [`${c.name} ${c.within ?? ""}`, 3], [step.why ?? "", 2], [(step.notes ?? []).join(" "), 1]];
      let [found, score] = [0, 0];
      let line: string | undefined;
      for (const w of words) {
        const at = places.find(([text]) => has(text, w));
        const deep = at ? undefined : inside.get(step.id)?.find((l) => has(l, w));
        if (deep) line ??= deep;
        if (at || deep) found++;
        score += at?.[1] ?? (deep ? 1 : 0);
      }
      return { step, chapter: c.name, inside: line, found, score };
    }),
  );
  const most = Math.max(...hits.map((h) => h.found));
  // a word that only names the chapter would list all of it: steps that say more than that come first
  return most ? hits.filter((h) => h.found === most).sort((a, b) => b.score - a.score).map(({ step, chapter, inside }) => ({ step, chapter, ...(inside ? { inside } : {}) })) : [];
}

/* ---------- asking the agent ---------- */

export const whichPrompt = (asked: string) =>
  `Which step on my learning path (path.md in this Track) teaches "${asked.trim()}"? Give me its exact title, its chapter, and the steps just before and after it. If no step does, say between which two it belongs, and ask me before you add it. Don't change the file now.`;
export const chaptersPrompt =
  `Sort my learning path into chapters, so that I can find things. In path.md in this Track, give every step a "group": the broad topic it belongs to, in the same words for all its steps, such as "Complex numbers". 5 to 15 steps in each, and never just "Block 1" or "Week 2". ` +
  `Change nothing else: keep every step with its id, title, status, order and all other values, because my tutorials and reviews are found by the id. When it is saved, tell me the chapters in one line.`;
