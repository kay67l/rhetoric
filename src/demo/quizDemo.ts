import { api } from "../api";
import { currentQuiz } from "../quizRun";
import { photosOf, snapId } from "../snap";

/** Preview only: pretend the agent writes a quiz, then marks it. */
const QUESTIONS = [
  "Find the determinant of $\\begin{pmatrix}2 & 1\\\\ 5 & 3\\end{pmatrix}$.\n\nA) $1$\nB) $11$\nC) $-1$\nD) $6$",
  "What does it mean for a square matrix to have a determinant of 0?",
  "Solve $2x + y = 5$ and $5x + 3y = 13$.",
  "Which of these is always true for two matrices $A$ and $B$ of the same size?\n\nA) $AB = BA$\nB) $A + B = B + A$\nC) $\\det(A + B) = \\det A + \\det B$\nD) $AB = 0$ only when $A = 0$ or $B = 0$",
  "Write the inverse of $\\begin{pmatrix}a & b\\\\ c & d\\end{pmatrix}$.",
];
const RIGHT = [/^A\)/, /inverse|singular|unique|no solution/i, /x\s*=\s*2.*y\s*=\s*1/i, /^B\)/, /d.*-\s*b.*-\s*c.*a/i];
const WHY = [
  "$2 \\cdot 3 - 1 \\cdot 5 = 1$, which is choice A.",
  "it has no inverse, so $Ax = b$ has no unique solution.",
  "$x = 2$ and $y = 1$. Multiply $b$ by the inverse, or eliminate $y$ first.",
  "only addition can be swapped, choice B. In general $AB \\ne BA$.",
  "$\\frac{1}{ad - bc}\\begin{pmatrix}d & -b\\\\ -c & a\\end{pmatrix}$, when $ad - bc \\ne 0$.",
];
/** What the pretend agent reads in a photo of a paper answer. */
const ON_PAGE = ["1. $y = 5 - 2x$ ✓", "2. $5x + 3(5 - 2x) = 13$ ✓", "3. $5x + 15 - 6x = 13$ ✓", "4. $-x = 2$ ✗ $13 - 15 = -2$, so $-x = -2$", "5. $x = -2$, $y = 9$ ✓ (follows)"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function playDemoQuiz() {
  const run = currentQuiz();
  if (!run) return;
  const n = Math.min(run.want, QUESTIONS.length);
  let text = run.mock ? `# Mock exam: Algebra\n\nminutes:: ${run.minutes}\n` : `# Quiz: ${run.title === "mixed" ? "matrices" : run.title}\n`;
  for (let i = 0; i < n; i++) {
    await sleep(700);
    text += `\n### Q${i + 1}\n${run.mock ? `topic:: ${["Matrices", "Determinants", "Linear systems"][i % 3]}\nmarks:: 20\n` : ""}${QUESTIONS[i]}\n\n**My answer:**\n`;
    if (currentQuiz()?.rel === run.rel) await api.writeText(run.rel, text);
  }
}

export async function markDemoQuiz() {
  const run = currentQuiz();
  if (!run) return;
  for (let i = 0; i < run.asked.length; i++) {
    await sleep(800);
    const mine = run.answers[`Q${i + 1}`] ?? "";
    const paper = photosOf(snapId("quiz", run.rel, `Q${i + 1}`)).length > 0;
    const ok = RIGHT[i % RIGHT.length].test(mine.trim());
    const lines = (await api.readText(run.rel)).split("\n");
    const at = lines.findIndex((l) => l.trim() === `### Q${i + 1}`);
    let a = lines.findIndex((l, k) => k > at && l.startsWith("**My answer:**"));
    while (lines[a + 1]?.trim()) a++;
    if (paper) lines.splice(++a, 0, ...ON_PAGE.concat("", "**Mark:** partly, 3/5. The method is right. One sign goes wrong when 15 is moved across: $x = 2$ and $y = 1$."));
    else lines.splice(a + 1, 0, `**Mark:** ${run.mock ? (ok ? "right, 20/20. " : mine.trim() ? "partly, 8/20. " : "wrong, 0/20. ") : ok ? "right, " : mine.trim() ? "wrong, " : "wrong, the answer is: "}${WHY[i % WHY.length]}`);
    await api.writeText(run.rel, lines.join("\n"));
  }
}
