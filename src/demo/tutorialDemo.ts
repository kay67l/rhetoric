import { api } from "../api";

/** Preview only: pretend the agent writes a tutorial in the 3Blue1Brown style, one page and its film at a time. */
const films = import.meta.glob<string>("./films/*.js", { query: "?raw", import: "default", eager: true });
const MATRICES = [
  String.raw`# Matrices and determinants

simulation: FILM

This is what a game does when it turns, stretches or squashes everything on your screen: four numbers move every point. By the end you can say, from those four numbers alone, whether there is a way back.

*From: notes/week-3-matrices.md*`,
  String.raw`## Follow one square, and you know them all

simulation: FILM

The first column of $A$ is where the green arrow lands, the second is where the red one lands. We keep this matrix for the whole tutorial.

*From: notes/week-3-matrices.md*`,
  String.raw`## What do you think happens?

### Your guess

Keep the first row, $3$ and $1$. Slowly change the second row from $0, 2$ to $6, 2$, twice the first. What happens to the yellow box, and what is its area at the end?

### Answer

simulation: FILM

The area is **0**. Both arrows end up on one line, and a line has no area.`,
  String.raw`## Leaning over costs nothing

simulation: FILM

The obvious way is to count squares, but that breaks as soon as the box leans. The way out: leaning only slides the strips. The area stays what it was.

*Beyond your course: [The determinant, LibreTexts Mathematics](https://math.libretexts.org)*`,
  String.raw`## The formula was in the picture

simulation: FILM

$$\det\begin{pmatrix}\textcolor{green}{a} & \textcolor{red}{b}\\ \textcolor{green}{c} & \textcolor{red}{d}\end{pmatrix} = ad - bc$$

- $\textcolor{green}{(a, c)}$ is the green arrow, $\textcolor{red}{(b, d)}$ the red one
- the result is an area, so the original square counts as 1
- it says how much bigger, not what shape`,
  String.raw`## A real question

Is $A = \begin{pmatrix}2 & 1\\ 5 & 3\end{pmatrix}$ invertible? If it is, find the inverse.

simulation: FILM

**What:** $\det A = 2\cdot 3 - 1\cdot 5 = 1$.
**Why:** if this were 0 we could stop. It is the cheapest thing to try first.

**What:** swap 2 and 3, change the signs of 1 and 5, divide by 1.
**Why:** the first two undo the lean, the division undoes the growth.

$$A^{-1} = \begin{pmatrix}3 & -1\\ -5 & 2\end{pmatrix}$$

**Check:** $2\cdot 3 + 1\cdot(-5) = 1$, the first number of the identity matrix.

*From: questions/02-matrices.md, question 1*`,
  String.raw`## Now you

Find $k$ so that $\begin{pmatrix}k & 4\\ 1 & 2\end{pmatrix}$ has **no** inverse. The first step is done: no way back means the box is flat, so the determinant is 0.

### Your guess

What equation do you get for $k$, and what is $k$?

### Answer

simulation: FILM

$2k - 4 = 0$, so $k = 2$.`,
  String.raw`## Back to the puzzle

simulation: FILM

Two mistakes cost the most marks:

- **$ad + bc$ instead of $ad - bc$.** Two rows that are multiples must give 0. If they don't, look at the sign.
- **$\det(2A) = 2\det A$.** Every side doubles, so an area grows by $2^2$.`,
  String.raw`## Try these

Watching is not enough: you know it when you have done some yourself.

### Your guess

Easy: what is $\det\begin{pmatrix}4 & 2\\ 3 & 5\end{pmatrix}$?

### Answer

$4\cdot 5 - 2\cdot 3 = 14$.

### Your guess

Harder: $\det A = 3$ for a 2×2 matrix. What is $\det(2A)$?

### Answer

$2^2 \cdot 3 = 12$. Both arrows doubled, so the area doubled twice.

### Your guess

Exam: for which $k$ does the system $kx + 2y = 1$, $8x + ky = 2$ **not** have exactly one solution?

### Answer

The determinant $k^2 - 16$ must be 0, so $k = 4$ or $k = -4$. For $k = 4$ the second line is twice the first: endless solutions. For $k = -4$ the lines are parallel: none.

<!-- end -->`,
];
const OTHER = (title: string) => [
  `# ${title}\n\nThis is only a preview, so there is no agent here to write the tutorial. In the app your agent makes it from your own books, and online where they say too little: a film for every point, a guess, a real question, and practice.\n\n**What you will be able to do**\n\n- see one page at a time, while the next is being written\n- guess before you see an answer\n- ask about any page`,
  `## See it\n\nEvery point has its own simulation, right in the page.\n\nsimulation: circle-and-waves`,
  `## Try these\n\n### Your guess\n\nWhich topic on this path has a whole tutorial in the preview?\n\n### Answer\n\nMatrices and determinants.\n\n<!-- end -->`,
];
const EXTRA = String.raw`## The same idea with paper

Take a sheet of squared paper and draw a box, 3 wide and 2 high. That is 6 small squares.

Now push the top edge to the right, so the box leans. No paper was added and none was taken away: still 6. That is why leaning, the 1 in the corner of $\begin{pmatrix}3 & 1\\ 0 & 2\end{pmatrix}$, changes nothing.

### Your guess

What is the determinant of $\begin{pmatrix}3 & 100\\ 0 & 2\end{pmatrix}$?

### Answer

Still $3\cdot 2 = 6$. It leans a lot further, but it is just as wide and just as high.`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function playDemoTutorial(prompt: string) {
  const dir = /(\.rhetoric\/tutorials\/[\w-]+\/[\w-]+)\//.exec(prompt)?.[1];
  if (!dir) return;
  const extra = /save it with your file-writing tool as \S+\/(\d+[a-z]+\.md)/.exec(prompt)?.[1];
  if (extra) {
    await wait(3000);
    return api.writeText(`${dir}/${extra}`, EXTRA);
  }
  const title = /"([^"]+)"/.exec(prompt)?.[1] ?? "This topic";
  const pages = /matri|determinant/i.test(title) ? MATRICES : OTHER(title);
  // the name of the simulations stands in the request
  const base = /simulation: (tut-[\w-]+)-NN/.exec(prompt)?.[1] ?? "tut-demo";
  for (const [i, p] of pages.entries()) {
    const n = String(i + 1).padStart(2, "0");
    await wait(i ? 900 : 2500);
    await api.writeText(`${dir}/${n}.md`, p.replace("FILM", `${base}-${n}`));
    if (!p.includes("FILM")) continue;
    await wait(700);
    await api.writeText(`.rhetoric/sims/${base}-${n}.js`, films[`./films/${n}.js`]);
  }
}
