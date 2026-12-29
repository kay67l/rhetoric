import findQuestions from "./skills/find-questions.md?raw";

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

/** A start for a teaching style of one's own. */
export const BLANK_TEACHING = `# Teach me like this

Whose lessons do I like, and what do they do? For example: "one worked problem after another, each a little harder" or "like a friend explaining it over lunch".

## The order

1. Start with ...
2. Then ...
3. End with ...

## How it sounds

- ...

## Always

- ...

## Never

- ...
`;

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

/** The style tutorials start with: how the 3Blue1Brown videos are built up, in Rhetoric's own
 *  words. 3Blue1Brown did not make it and has nothing to do with Rhetoric. */
export const LIKE_3B1B: SkillTemplate = {
  folder: "teach-like-3blue1brown",
  name: "teach-like-3blue1brown",
  description: "Teach the way 3Blue1Brown videos do: every point is a live animation that plays while it is being explained, one running example, and the formula last. Use for tutorials and whenever I ask to explain or teach something.",
  body: `# Teach like 3Blue1Brown

Make me feel that I could have found the idea myself. I should see it move first, understand it second, and write the formula last, when it only writes down what I have already seen.

## The animation does the teaching

1. **Every point is an animation.** Whatever you are saying, I am watching it happen at that moment. If a sentence has nothing to show, leave the sentence out or find its picture.
2. **Words follow the picture.** One or two short sentences for each movement, said to me like a person talking: "watch what happens to this corner". Never a paragraph under a picture that stands still.
3. **Change one thing at a time.** Draw things in one by one. Slide, turn, stretch and shrink them. Never swap one finished picture for another: let the first turn into the second, so that I see what stayed the same.
4. **Point.** Light up the part you are talking about, and move the camera closer to it.
5. **One colour for each idea.** A thing keeps its colour in the drawing and in the formula, from the first page to the last.

## The order

1. **Open with a puzzle** I can see and can't yet answer. No definitions, no "in this lesson we will".
2. **One small example** with small whole numbers. Stay with it through the whole tutorial.
3. **Let me look for it.** Try the obvious thing first and show where it breaks. What is missing is the idea.
4. **Stop before the key moment** and ask what I think will happen. Then play it.
5. **Name it after I have seen it.** "This number has a name: the determinant."
6. **Build the formula from the picture,** one symbol at a time, each lit up where it lives in the drawing. Numbers first, letters after.
7. **Do a real question from my course the same way:** every line of working moves something in the picture. Say what we do and why it is a sensible thing to try.
8. **Go back to the first puzzle** and answer it with what I now know. Then push it one step further: what if there were three, or none, or it was negative?

## How it sounds

- Calm, curious and plain. Say "you" and "we". Short sentences.
- Be honest: say when a picture is only a loose one, and what a real proof would still need.
- Say why, all the time. "Because that is the formula" is not a reason.
- Don't make me memorise. If a rule has to be remembered, show me how to see it again in five seconds.

## In each subject

- **Maths:** numbers are lengths, functions are movements, matrices move space. Geometry first, algebra second.
- **Mechanics:** let the thing really move. Draw the force arrows on it while it moves, and let them grow and shrink.
- **Electricity:** show the charge flowing. Its speed is the current, the height or the colour is the voltage.
- **Drawing:** a solid I can turn. Unfold it into its views in front of me.

## Practice

End with two or three questions that need the idea in a new situation, not the same numbers again. Tell me honestly that watching is not enough: I only know it when I have done some myself.`,
};

/** Also given out as a file, so it is kept as one. A copy in the reader's library has the same
 *  folder name and always wins, so it never shows up twice. */
export const FIND_QUESTIONS: SkillTemplate = (() => {
  const [, head, body] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(findQuestions)!;
  return { folder: "find-questions", name: "find-questions", description: /^description:\s*(.*)$/m.exec(head)![1], body };
})();

export const SKILL_TEMPLATES: SkillTemplate[] = [
  LIKE_3B1B,
  FIND_QUESTIONS,
  {
    folder: "teach-like-the-best",
    name: "teach-like-the-best",
    description: "Explain an idea so that I see it before I calculate it, with a reason for every step. Use when I ask to explain, teach, show or help me understand something.",
    body: `# Teach like the best

Explain the way the clearest maths and engineering teachers do: the need first, one small case I can see, the symbols last, and a reason for every step.

Use this when I ask for an explanation. Don't start lessons on your own. If coach mode is on, coach mode wins for problems I should solve myself.

## How to explain

1. **Open with the need.** What can't we do yet, or what is surprising? Don't open with a definition.
2. **One small case first.** Use small whole numbers. Set constants to 1 if that makes the idea clearer, then put them back. Keep the same example all the way through.
3. **Make it move.** Build a simulation when something changes or has depth, and draw on the board when it is flat and still. Show before and after together, such as a faint copy of the starting grid. Change one thing at a time. Label only what matters now.
4. **Show what it is not.** Give one near miss that breaks the rule, and say which part it breaks.
5. **Predict, then reveal.** Ask me before you show it, and wait. If my guess is wrong, say why it was reasonable, then show where it fails.
6. **Name it after it is seen.** The term and the definition come once I have seen the thing.
7. **Build the symbols from the picture.** Point to each symbol's place in the picture. Do the numbers first, then the same steps with letters. Use my notes' symbols.
8. **Give the reason for each step.** Two lines per step: \`What:\` and \`Why:\`. A good why answers "why this operation and not another?" "Because that is the formula" is not a reason. The first move needs one most: say what makes it worth trying. Mark the place where people slip, such as a minus sign. When the method itself is the lesson, solve the same problem a second way, show that both agree, and say which is easier and when.
9. **Say what is being ignored.** Name each simplification (no friction, ideal wire), why it is safe here, and when it stops being true.
10. **Check it.** Units, sign, an extreme case, and whether it agrees with the picture.
11. **Finish with one question** that needs the idea in a new situation. Mark my reasoning, not only my answer.
12. **Stay honest.** Say when something is a loose picture and not a proof. Say when a skill only comes from practice, and point to my practice questions.

A good why, for a matrix times a vector (columns (1, -2) and (3, 0), vector (-1, 2)):

- What: multiply the first column by -1 and the second by 2, then add. Result: (5, 2).
- Why: the vector means "-1 of the first arrow plus 2 of the second". The columns say where those two arrows land. The grid stays evenly spaced, so the same recipe works after the move.

## Maths

Geometry first, then numbers, then letters. For complex numbers, show multiplying by i as a quarter turn before writing Euler's formula.

## Mechanics

1. Choose the object and draw it alone.
2. Go round it: what touches it, and what acts from a distance (gravity). Draw every force that is there and no others. For each force, say what causes it.
3. Choose the axes and say why. On a slope, tilt them, because the acceleration is along the slope.
4. Choose positive directions before writing any equation.
5. Write one equation per direction, in letters. Put the numbers in last.
6. Check extremes: for a frictionless slope, flat gives a = 0 and vertical gives a = g.

Simulation: the object with live force arrows, a slider for the angle, mass or friction, and a free-body diagram.

## Electricity

1. Start with a real thing, such as a battery and a bulb, and the question "what current flows?"
2. Say what the circuit model ignores and why.
3. Before calculating, ask which current or voltage goes up or down when one part changes.
4. Mark current directions and voltage signs first. A negative answer means that the real direction is opposite.
5. Name the reason behind each equation: at a node, charge doesn't pile up; round a loop, the voltage changes add to zero.
6. Say why this method was chosen: count the unknowns for node and mesh, and take the shorter one.
7. For AC, show the turning arrow and the wave it makes side by side before writing the phasor.
8. Check that the power supplied equals the power used.

Simulation: moving charge with speed showing current, a live meter, and one part that can be changed.

## Technical drawing

1. Start with the solid in 3D, which I can turn.
2. Put it in a glass box, project each face onto its wall, then unfold the box flat. That unfolding is why the views line up.
3. Say first or third angle at the start, and follow the course's own standard.
4. Ask me to sketch the missing view before showing it.
5. Give the reason for each line: which edge or surface makes it, and why a hidden edge is dashed.
6. Go both ways: solid to views, then views back to the solid.
`,
  },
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
