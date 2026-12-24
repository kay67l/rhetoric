/**
 * Question banks in the LLM-wiki layout: one file per topic in a course's
 * questions/ folder, each question a "### Q1" block with Dataview fields:
 *
 *   ### Q1 (checkpoint)
 *   - status:: unsolved | attempted | solved | review | mastered
 *   - difficulty:: medium
 *   - source:: past-question 2025
 *   - last-attempt:: 2026-10-19
 *   - error-type:: sign
 *   **Question:** ...
 *   **Attempt:** ...
 *   **Solution:** ...
 */
import { api, type Entry, type Track } from "./api";

export const STATUSES = ["unsolved", "attempted", "solved", "review", "mastered"] as const;
export type Status = (typeof STATUSES)[number];

export interface BankQuestion {
  bank: string; // file rel
  heading: string; // "Q1 (checkpoint)"
  line: number; // 0-based line of the ### heading
  fields: Record<string, string>;
  status: Status;
  checkpoint: boolean;
  parts: Record<string, string>; // Question, Attempt, Solution, …
}

export interface Bank {
  rel: string;
  title: string;
  block: number | null;
  questions: BankQuestion[];
}

const HEAD = /^###\s+(Q[^\n]*)$/;
const FIELD = /^\s*[-*]\s+([\w-]+)::\s*(.*)$/;
const PART = /^\*\*([^*]+?):\*\*\s?(.*)$/;

function frontmatter(text: string): Record<string, string> {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const out: Record<string, string> = {};
  m?.[1].split("\n").forEach((l) => {
    const kv = /^([\w-]+):\s*(.*)$/.exec(l);
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  });
  return out;
}

export function parseBank(rel: string, text: string): Bank {
  const fm = frontmatter(text);
  const lines = text.split("\n");
  const questions: BankQuestion[] = [];
  let cur: BankQuestion | null = null;
  let part: string | null = null;
  let inCode = false;
  lines.forEach((l, i) => {
    if (l.trim().startsWith("```")) inCode = !inCode;
    const h = !inCode && HEAD.exec(l);
    if (h) {
      cur = { bank: rel, heading: h[1].trim(), line: i, fields: {}, status: "unsolved", checkpoint: /checkpoint/i.test(h[1]), parts: {} };
      questions.push(cur);
      part = null;
      return;
    }
    if (!cur) return;
    const q: BankQuestion = cur;
    if (!inCode && /^#{1,3}\s/.test(l)) {
      cur = null;
      return;
    }
    const f = !part && FIELD.exec(l);
    if (f) {
      q.fields[f[1]] = f[2].trim();
      return;
    }
    const p = !inCode && PART.exec(l);
    if (p) {
      part = p[1].trim();
      q.parts[part] = p[2];
      return;
    }
    if (part) q.parts[part] += `\n${l}`;
  });
  for (const q of questions) {
    for (const k of Object.keys(q.parts)) q.parts[k] = q.parts[k].trim();
    const s = (q.fields.status ?? "").toLowerCase().trim() as Status;
    q.status = STATUSES.includes(s) ? s : "unsolved";
  }
  const title = fm.title || /^#\s+(.+)$/m.exec(text)?.[1] || rel.split("/").pop()!.replace(/\.md$/, "");
  return { rel, title, block: fm.block ? Number(fm.block) : null, questions };
}

/** Only questions that have been written (template blanks are skipped). */
export const realQuestions = (b: Bank) => b.questions.filter((q) => (q.parts.Question ?? "").trim().length > 0);

/** Change one question's fields and/or its Attempt text, keeping everything else as written. */
export function updateQuestion(text: string, q: BankQuestion, change: { fields?: Record<string, string>; attempt?: string }) {
  const lines = text.split("\n");
  let end = lines.length;
  for (let i = q.line + 1; i < lines.length; i++) {
    if (/^#{1,3}\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const section = lines.slice(q.line + 1, end);
  for (const [key, value] of Object.entries(change.fields ?? {})) {
    const idx = section.findIndex((l) => new RegExp(`^\\s*[-*]\\s+${key}::`).test(l));
    if (idx >= 0) section[idx] = section[idx].replace(/::.*$/, `:: ${value}`);
    else {
      const lastField = section.reduce((a, l, i) => (FIELD.test(l) ? i : a), -1);
      section.splice(lastField + 1, 0, `- ${key}:: ${value}`);
    }
  }
  if (change.attempt !== undefined) {
    const at = section.findIndex((l) => /^\*\*Attempt:\*\*/.test(l));
    const body = change.attempt.trim();
    if (at >= 0) {
      let stop = section.length;
      for (let i = at + 1; i < section.length; i++) {
        if (PART.test(section[i])) {
          stop = i;
          break;
        }
      }
      section.splice(at, stop - at, `**Attempt:** ${body}`, "");
    } else {
      const qi = section.findIndex((l) => /^\*\*Question:\*\*/.test(l));
      section.splice(qi >= 0 ? qi + 1 : section.length, 0, "", `**Attempt:** ${body}`, "");
    }
  }
  return [...lines.slice(0, q.line + 1), ...section, ...lines.slice(end)].join("\n");
}

function mdFiles(entries: Entry[]): string[] {
  return entries.flatMap((e) => (e.is_dir ? mdFiles(e.children) : /\.md$/i.test(e.name) ? [e.rel] : []));
}

/** The question-bank folder of a Track: questions/ inside it, if there is one. */
export const bankDir = (t: Track) => {
  const q = `${t.rel ? `${t.rel}/` : ""}questions`;
  return t.practice && t.practice.endsWith("/questions") ? t.practice : q;
};

export async function loadBanks(t: Track): Promise<Bank[]> {
  let entries: Entry[];
  try {
    entries = await api.listTree(bankDir(t));
  } catch {
    return [];
  }
  const banks = await Promise.all(
    mdFiles(entries)
      .filter((rel) => !/\/(flashcards|quizzes|explained|guesses)\//.test(rel)) // practice files, not banks
      .map(async (rel) => {
      try {
        return parseBank(rel, await api.readText(rel));
      } catch {
        return null;
      }
    }),
  );
  return (banks.filter((b) => b && b.questions.length) as Bank[]).sort((a, b) => (a.block ?? 99) - (b.block ?? 99) || a.rel.localeCompare(b.rel));
}

export function countStatuses(qs: BankQuestion[]) {
  const c: Record<Status, number> = { unsolved: 0, attempted: 0, solved: 0, review: 0, mastered: 0 };
  qs.forEach((q) => c[q.status]++);
  return c;
}

export const STATUS_COLOUR: Record<Status, string> = {
  unsolved: "var(--faint)",
  attempted: "var(--warn)",
  solved: "var(--accent)",
  review: "var(--bad)",
  mastered: "var(--good)",
};
