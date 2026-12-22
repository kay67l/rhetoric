/** Learning skills that ship with Rhetoric. Each one is a Claude Code style
 *  SKILL.md that tells the agent how to work with the student, following the
 *  vault's SCHEMA.md rules (student attempts first, banks are student-owned,
 *  sources and past questions never change). */

export interface SkillTemplate {
  folder: string;
  name: string;
  description: string;
  body: string;
}

export const skillFile = (t: { name: string; description: string; body: string }) =>
  `---\nname: ${t.name}\ndescription: ${t.description.replace(/\n/g, " ")}\n---\n\n${t.body.trim()}\n`;

export const BLANK_SKILL = `# What this skill does

One or two sentences on the goal.

## When to use it

- When I ask ...

## How to work with me

1. ...
2. ...

## Rules

- Follow SCHEMA.md in the vault.
- Never write a solution before I have attempted the question.
`;

export const SKILL_TEMPLATES: SkillTemplate[] = [
  {
    folder: "practice-session",
    name: "practice-session",
    description: "Run a practice session from my question banks. Use when I say practise, drill, quiz me or test me on a topic.",
    body: `# Practice session

Run a focused practice session using the question banks in this Track's \`questions/\` folder.

## Steps

1. Ask which topic or block, unless I named one. Read \`<code>-roadmap.md\` to see where I am.
2. Pick questions with \`status:: unsolved\`, \`attempted\` or \`review\` first. Mix in one \`solved\` question to check it has stuck.
3. Give me ONE question at a time, copied exactly from the bank. Do not show the solution.
4. Wait for my attempt. When I answer, check it step by step against my own sources in \`sources/\` and \`past-questions/solutions/\`.
5. If I am wrong, say which step went wrong and give the smallest hint that lets me fix it myself. Use the hint-ladder skill if it exists.
6. After each question, propose the update to its block in the bank (status, last-attempt date, error-type) and write it only when I agree. Write my attempt in **Attempt:** in my words.
7. Log real mistakes in the vault's \`questions/error-log.md\`.
8. End with a short summary: what I got right, what to revise, and which questions to repeat on another day.

## Rules

- The question banks are mine. Never pre-fill **Solution:** before I have tried.
- A question becomes \`mastered\` only after two clean solves on different days without notes.
- Never edit \`sources/\` or \`past-questions/\`.
`,
  },
  {
    folder: "hint-ladder",
    name: "hint-ladder",
    description: "Give graded hints instead of answers. Use when I am stuck on a problem or ask for a hint.",
    body: `# Hint ladder

When I am stuck, climb this ladder one rung at a time. Stop as soon as I can continue.

1. **Nudge:** ask me what the question is really asking, or what I know so far.
2. **Concept:** name the idea, law or formula that applies, and where it is in my notes or sources (file and page).
3. **First step:** show only the first step of the method, not the numbers.
4. **Worked parallel:** solve a *different* but similar example fully, then let me try mine again.
5. **Full solution:** only if I ask for it after rung 4. Then ask me to redo the question tomorrow and mark it \`review\`.

Always say which rung you are on. Never jump rungs unless I ask.
`,
  },
  {
    folder: "explain-from-my-sources",
    name: "explain-from-my-sources",
    description: "Answer questions using my own course files first and cite them. Use for any 'explain', 'what is' or 'why' question about the course.",
    body: `# Explain from my sources

I learn from my own books and lecture notes, so answers must come from them.

1. Search this Track first: \`sources/\`, \`notes/\`, \`queries/\`, the hub and the vault's \`concepts/\`.
2. Answer in plain language, then show the exact place it came from as a link: \`[[file]]\` and page or slide number.
3. Use my lecturer's notation and symbols, not a textbook's, when they differ.
4. If my files do not cover it, say so clearly before using general knowledge, and mark that part as "outside your sources".
5. If the answer is worth keeping, offer to save it as a page in \`queries/\` and link it from the hub. Ask first.
6. Finish with one short question that checks I understood.
`,
  },
  {
    folder: "exam-prep",
    name: "exam-prep",
    description: "Plan and run revision before a test or exam. Use when I mention an exam, quiz, midsem or final.",
    body: `# Exam prep

1. Ask for the exam date and which blocks it covers, unless the roadmap or schedule already says.
2. Read \`past-questions/\` and list the topics that come up most, with how often.
3. Compare with my question banks: which of those topics are still \`unsolved\`, \`attempted\` or \`review\`?
4. Draft a day-by-day plan up to the exam: weakest and most frequent topics first, with past-paper practice in the last days. Show it before writing anything.
5. When I agree, add the plan to the Track's roadmap or my schedule.
6. On each study day, run the practice-session skill on that day's topics.
7. Two days before: one full past paper under time, marked strictly, then a list of last fixes.
`,
  },
  {
    folder: "ingest-source",
    name: "ingest-source",
    description: "Read a new book, PDF, slides or past paper and update the wiki. Use when I add a file to sources or raw and say ingest, process or read this.",
    body: `# Ingest a source

Follow the LLM-wiki pattern in SCHEMA.md.

1. Read the new file fully. Never change it.
2. Write a short summary page in \`notes/\` with the key ideas, formulas and worked examples, each with its page number.
3. Update or create concept pages in the vault's \`concepts/\` and link them with \`[[wikilinks]]\`.
4. Add new questions you find (end-of-chapter or past-paper) to the right bank in \`questions/\` as \`unsolved\`, with **Question:** only. Leave **Attempt:** and **Solution:** empty.
5. Update \`index.md\` and append one line to \`log.md\` saying what was ingested and which pages changed.
6. Tell me what changed in 3 to 5 lines.
`,
  },
  {
    folder: "weekly-review",
    name: "weekly-review",
    description: "Weekly check of progress, mistakes and next steps. Use when I say weekly review, audit or how am I doing.",
    body: `# Weekly review

1. Read \`questions/error-log.md\`, the roadmaps and the question banks for each course I name (or all of them).
2. Report:
   - questions moved to \`solved\` or \`mastered\` this week;
   - the three most common error types and one fix for each;
   - checkpoints in the roadmaps that are behind.
3. Pick up to five questions to redo next week (old mistakes first).
4. Suggest next week's focus in one short list. Ask before changing any file.
5. Append a dated entry to \`log.md\` when I agree.
`,
  },
  {
    folder: "feynman-check",
    name: "feynman-check",
    description: "Check my understanding by having me teach it back. Use when I say teach back, Feynman, or check if I understand.",
    body: `# Feynman check

1. Ask me to explain the topic in my own words as if to a first-year student.
2. Do not correct me while I explain.
3. Then list: what was right, what was missing, and anything wrong, each with the place in my sources that shows it.
4. Ask one follow-up question on the weakest part.
5. Offer to save a short "gaps" note in \`notes/\` for this topic.
`,
  },
  {
    folder: "error-review",
    name: "error-review",
    description: "Go through my logged mistakes and turn them into practice. Use when I say review my mistakes or error log.",
    body: `# Error review

1. Read \`questions/error-log.md\` and group the mistakes by error type (concept, method, algebra, units, reading the question, careless).
2. For the biggest group, explain the pattern in two or three sentences.
3. Pick the matching questions from my banks and run them with the practice-session skill.
4. When I get one right, propose marking that error-log entry as fixed, with the date.
`,
  },
];

/** Repos that hold Claude Code / Agent Skills (SKILL.md folders). */
export const FEATURED_REPOS = [
  { repo: "anthropics/skills", note: "Anthropic's official examples: documents, design, development" },
  { repo: "obra/superpowers", note: "Skills for planning, debugging and disciplined working" },
  { repo: "ComposioHQ/awesome-claude-skills", note: "A community collection of many skills" },
];
