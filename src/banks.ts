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
 *   - quiz:: [[2026-10-19-matrices]] Q3        the quizzes it was asked in
 *   **Question:** ...
 *   **Attempt:** ...
 *   **Mark:** wrong, ...                        what the agent said about it
 *   **Solution:** ...
 *
 * This is the store of every question. A quiz takes a handful from it, or adds
 * new ones to it, and puts the results back (see bankStore.ts).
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

/** Change one question's fields and parts, keeping everything else as written. */
export function updateQuestion(text: string, q: BankQuestion, change: { fields?: Record<string, string>; attempt?: string; mark?: string }) {
  const lines = text.split("\n");
  let end = lines.length;
  let inCode = false;
  for (let i = q.line + 1; i < lines.length; i++) {
    if (lines[i].trim().startsWith("```")) inCode = !inCode;
    if (!inCode && /^#{1,3}\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const section = lines.slice(q.line + 1, end);
  for (const [key, value] of Object.entries(change.fields ?? {})) {
    const idx = section.findIndex((l) => new RegExp(`^\\s*[-*]\\s+${key}::`).test(l));
    if (idx >= 0) section[idx] = section[idx].replace(/::.*$/, () => `:: ${value}`);
    else {
      const lastField = section.reduce((a, l, i) => (FIELD.test(l) ? i : a), -1);
      section.splice(lastField + 1, 0, `- ${key}:: ${value}`);
    }
  }
  if (change.attempt !== undefined) setPart(section, "Attempt", change.attempt, "Question");
  if (change.mark !== undefined && (change.mark.trim() || section.some((l) => /^\*\*Mark:\*\*/.test(l)))) setPart(section, "Mark", change.mark, "Attempt");
  return [...lines.slice(0, q.line + 1), ...section, ...lines.slice(end)].join("\n");
}

/** Where a part of a question stops: at the next one. */
function partEnd(section: string[], from: number) {
  let inCode = false;
  for (let i = from; i < section.length; i++) {
    if (i > from && !inCode && PART.test(section[i])) return i;
    if (section[i].trim().startsWith("```")) inCode = !inCode;
  }
  return section.length;
}
function setPart(section: string[], name: string, text: string, after: string) {
  const line = `**${name}:** ${guard(text.trim())}`.trimEnd();
  const at = section.findIndex((l) => l.startsWith(`**${name}:**`));
  if (at >= 0) return void section.splice(at, partEnd(section, at) - at, line, "");
  const prev = section.findIndex((l) => l.startsWith(`**${after}:**`));
  const to = prev >= 0 ? partEnd(section, prev) : section.length;
  section.splice(to, 0, ...(section[to - 1]?.trim() ? [""] : []), line, "");
}

/** Text inside a question must not look like the next question or part when the file is read back.
 *  A sign without width in front of such a line keeps it apart, and looks the same everywhere. */
export const guard = (s: string) => {
  let inCode = false;
  return s
    .split("\n")
    .map((l) => {
      const fence = l.trim().startsWith("```");
      if (fence) inCode = !inCode;
      return !fence && !inCode && LOOKS_LIKE_ONE.test(l) ? `\u200b${l}` : l;
    })
    .join("\n");
};
const LOOKS_LIKE_ONE =
  /^(?:#{1,6}\s|\*\*[^*]+?:\*\*|\s*[-*]\s+[\w-]+::|[^\w\u200b]*(?:score|revise|minutes)\b\W*:|\s*(?:[-*]\s+)?\**\s*(?:my answer|your answer|answer given|mark|marked|verdict|result|feedback)\b\s*:)/i;
/** Two copies of one question, whatever the spaces and the bold signs. */
export const sameText = (s: string) => s.replace(/\u200b|\*\*/g, "").replace(/\s+/g, " ").trim();

/* ---------- how hard, and where it was asked ---------- */

export const LEVELS = ["easy", "medium", "hard", "stretch"] as const;
export type Level = (typeof LEVELS)[number];
export const levelOf = (q: BankQuestion) => /stretch|hard|medium|easy/i.exec(q.fields.difficulty ?? "")?.[0].toLowerCase() as Level | undefined;

const stem = (rel: string) => rel.split("/").pop()!.replace(/\.md$/i, "");
/** "[[2026-10-19-matrices]] Q3" */
export const quizRef = (rel: string, name: string) => `[[${stem(rel)}]] ${name}`;
export const quizRefs = (q: BankQuestion) => q.fields.quiz?.match(/\[\[[^\]]+\]\]\s*Q\d+/g)?.map((r) => r.replace(/\]\]\s*/, "]] ")) ?? [];
/** "[[sem-1/algebra/questions/02-matrices]] Q1 (checkpoint)": where a quiz question was taken from. */
export const bankRef = (q: BankQuestion) => `[[${q.bank.replace(/\.md$/i, "")}]] ${q.heading}`;
export const readBankRef = (s: string | undefined) => {
  const m = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*(Q.*)$/.exec(s ?? "");
  return m ? { rel: `${m[1].trim()}.md`, heading: m[2].trim() } : null;
};
/** Is a quiz question in the bank? Then its mark is counted there, and not a second time. */
export function filedIn(qs: BankQuestion[]) {
  const refs = new Set(qs.flatMap(quizRefs));
  const texts = new Set(qs.map((q) => sameText(q.parts.Question ?? "")));
  return (quiz: string, q: { name: string; question: string; bank?: string }) => !!readBankRef(q.bank) || refs.has(quizRef(quiz, q.name)) || texts.has(sameText(q.question));
}

/** A new attempt goes on top; the one before stays under it, with what was said about it. */
export function withEarlier(text: string, q: BankQuestion) {
  const old = q.parts.Attempt?.trim();
  if (!old || sameText(old) === sameText(text)) return text.trim();
  if (!text.trim()) return old;
  const [on, mark] = [q.fields["last-attempt"], q.parts.Mark?.trim()];
  return `${text.trim()}\n\n*Earlier attempt${on ? `, ${on}` : ""}:*\n\n${old}${mark ? `\n\n*Marked then:* ${mark}` : ""}`;
}
/** The newest attempt, without the ones under it. */
export const newest = (attempt: string | undefined) => (attempt ?? "").split(/^\*Earlier attempt/m)[0].trim();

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
