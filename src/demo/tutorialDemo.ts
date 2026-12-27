import { api } from "../api";

/** Preview only: pretend the agent writes a tutorial, one page at a time. */
const SQUARE = `<svg viewBox="0 0 420 230" width="420" xmlns="http://www.w3.org/2000/svg" font-size="13"><g stroke="currentColor" stroke-opacity=".25"><path d="M30 200H400M30 150H400M30 100H400M30 50H400M30 200V20M80 200V20M130 200V20M180 200V20M230 200V20M280 200V20M330 200V20M380 200V20"/></g><path d="M30 200H80V150H30Z" fill="#5b7cfa" fill-opacity=".45" stroke="#5b7cfa" stroke-width="2"/><path d="M180 200H330L380 100H230Z" fill="#e0795b" fill-opacity=".35" stroke="#e0795b" stroke-width="2"/><text x="36" y="180" fill="currentColor">area 1</text><text x="255" y="155" fill="currentColor">area 6</text><text x="92" y="135" fill="currentColor" font-size="20">A →</text></svg>`;
const MATRICES = [
  String.raw`# Matrices and determinants

A drawing program stretches your picture. How many times bigger did it get, and can you undo it? One number answers both: the **determinant**.

**What you will be able to do**

- say what the determinant means, before you calculate it
- find it for a 2×2 and a 3×3 matrix
- tell from it whether an inverse exists

You need one thing from before: how a matrix moves a point, row times column.

*From: notes/week-3-matrices.md*`,
  String.raw`## See it

Take the square with corners at 0 and 1. Its area is 1. Now move every corner with

$$A = \begin{pmatrix}3 & 1\\ 0 & 2\end{pmatrix}$$

${SQUARE}

Watch the area, not the shape. The square leans over and grows, and its area goes from 1 to 6.

*From: notes/week-3-matrices.md*`,
  String.raw`## Guess first

### Your guess

Keep the first row and change the second row to twice the first: $\begin{pmatrix}3 & 1\\ 6 & 2\end{pmatrix}$. What happens to the square, and what is its new area?

### Answer

The area is **0**. Both columns, $(3, 6)$ and $(1, 2)$, now point the same way, so the square is squashed flat onto one line.

That is also why it can't be undone: many points landed on the same spot, and nothing tells you which one came from where.`,
  String.raw`## The rule

In words: multiply down the main diagonal, then take away the other diagonal.

$$\det\begin{pmatrix}a & b\\ c & d\end{pmatrix} = ad - bc$$

- $ad$ is the area of the full box
- $bc$ is what leaning over takes away
- the **sign** says whether the shape was flipped over, like a mirror

An inverse exists exactly when $\det A \neq 0$.`,
  String.raw`## See it in 3D

For a 3×3 matrix the square becomes a cube, and the determinant is a **volume**. Drag the three arrows until they lie in one plane, and watch the number go to 0.

simulation: determinant-as-volume`,
  String.raw`## A worked example

Is $\begin{pmatrix}2 & 1\\ 5 & 3\end{pmatrix}$ invertible? If it is, find the inverse.

**What:** find $\det A = 2\cdot 3 - 1\cdot 5 = 1$.
**Why:** if this were 0 there would be no inverse, and we could stop here. It is the cheapest thing to try first.

**What:** swap 2 and 3, change the signs of 1 and 5, and divide by 1.
**Why:** swapping and changing signs undoes the lean, and dividing by the determinant undoes the growth.

$$A^{-1} = \begin{pmatrix}3 & -1\\ -5 & 2\end{pmatrix}$$

**Check:** $2\cdot 3 + 1\cdot(-5) = 1$, the first number of the identity matrix.

*From: questions/02-matrices.md, question 1*`,
  String.raw`## Now you

Find $k$ so that $\begin{pmatrix}k & 4\\ 1 & 2\end{pmatrix}$ has **no** inverse. The first step is done for you: no inverse means the determinant is 0.

### Your guess

What equation do you get for $k$, and what is $k$?

### Answer

$2k - 4 = 0$, so $k = 2$. Then the rows are $(2, 4)$ and $(1, 2)$: one is twice the other, just as on the page where the square went flat.`,
  String.raw`## Where people slip

- **Adding instead of subtracting.** It is $ad - bc$. If two rows are multiples of each other and you don't get 0, look for this.
- **Losing the middle sign in a 3×3.** The signs go $+\;-\;+$ along the first row.
- **Writing $\det(2A) = 2\det A$.** Every side doubles, so a 2×2 area grows by $2^2$.`,
  String.raw`## Try these

### Your guess

Easy: what is $\det\begin{pmatrix}4 & 2\\ 3 & 5\end{pmatrix}$?

### Answer

$4\cdot 5 - 2\cdot 3 = 14$.

### Your guess

Harder: $\det A = 3$ for a 2×2 matrix. What is $\det(2A)$?

### Answer

$2^2 \cdot 3 = 12$. Both rows doubled, so the determinant doubled twice.

### Your guess

Exam: for which $k$ does the system $kx + 2y = 1$, $8x + ky = 2$ **not** have exactly one solution?

### Answer

The determinant $k^2 - 16$ must be 0, so $k = 4$ or $k = -4$. For $k = 4$ the second line is twice the first: endless solutions. For $k = -4$ the lines are parallel: none.

<!-- end -->`,
];
const OTHER = (title: string) => [
  `# ${title}\n\nThis is only a preview, so there is no agent here to write the tutorial. In the app your agent writes it from your own books: what the topic is for, a picture, a guess, the rule, a worked example, and questions.\n\n**What you will be able to do**\n\n- see one page at a time, while the next is being written\n- guess before you see an answer\n- ask about any page`,
  `## See it\n\nLive simulations play right in the page.\n\nsimulation: circle-and-waves`,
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
  for (const [i, p] of pages.entries()) {
    await wait(i ? 1500 : 2500);
    await api.writeText(`${dir}/${String(i + 1).padStart(2, "0")}.md`, p);
  }
}
