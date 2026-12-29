/** Working done by hand, on paper or on the writing pad. The agent copies it into the file as a
 *  numbered list and marks each line, so the steps stay readable when the picture is gone. */

/** Stands in the file for an answer that is on paper. */
export const ON_PAPER = "(on paper)";

export const stepRules = (where: string) =>
  `first write down under ${where} what I wrote, as a numbered list with one step on each line, exactly as I wrote it, also where it is wrong, with maths as LaTeX between dollar signs. ` +
  `End every line with ✓ when that step is right, or with ✗ and a few words on what is wrong with it. A step that is done properly but goes on from an earlier mistake gets ✓ (follows). ` +
  `For example: "2. $2x = 10$ ✗ take 3 away on both sides, so $2x = 4$". Where you can't read something, write (unreadable) and don't guess. ` +
  `If you can't open the pictures or can't see what is in them, tell me so here, and don't mark that work. `;

export interface Step {
  text: string;
  ok: boolean | null; // null = not marked
  note: string;
}
const LINE = /^\s*(?:[-*]\s+)?\d+[.)]\s+(.*)$/;
const MARKED = /^(.*?)\s*(?:([✓✔✅])|[✗✘❌✖])\s*(.*)$/;

/** The marked steps in an answer; null when there are none. */
export function stepsOf(text: string): Step[] | null {
  const steps: Step[] = [];
  for (const raw of text.replace(/\uFE0F/g, "").split("\n")) {
    const l = LINE.exec(raw);
    const last = steps[steps.length - 1];
    const line = l ? l[1] : raw.trim();
    if (!l && (!last || !line)) continue;
    const m = MARKED.exec(line);
    const now: Step = m ? { text: m[1].trim(), ok: !!m[2], note: m[3].replace(/^[-–—:,.\s]+/, "").trim() } : { text: line, ok: null, note: "" };
    if (l) steps.push(now);
    else if (last.ok === null) Object.assign(last, { text: `${last.text}\n${now.text}`, ok: now.ok, note: now.note });
    else last.note = `${last.note} ${line}`.trim();
  }
  return steps.some((s) => s.ok !== null) ? steps : null;
}

/** An answer without the line that only says where it was written. */
export const typedPart = (text: string) =>
  text
    .split("\n")
    .filter((l) => l.trim() !== ON_PAPER && !/^\s*!\[\[[^\]]+\.(png|jpe?g)\]\]\s*$/i.test(l))
    .join("\n")
    .trim();
