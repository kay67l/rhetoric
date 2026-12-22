import { api } from "../api";
import { BOARD_FILE } from "../board";

/** Preview only: pretend the agent is writing on the board, one step at a time. */
const STEPS = [
  "# Solving a 2×2 system with matrices\n\nSolve $2x + y = 5$ and $5x + 3y = 13$.\n",
  "## Step 1: write it as $A\\mathbf{x} = \\mathbf{b}$\n\nPut the coefficients in a matrix so we can use the inverse.\n\n$$\\begin{pmatrix}2 & 1\\\\ 5 & 3\\end{pmatrix}\\begin{pmatrix}x\\\\ y\\end{pmatrix} = \\begin{pmatrix}5\\\\ 13\\end{pmatrix}$$\n",
  "## Step 2: find the determinant\n\nIf it is 0 there is no unique answer.\n\n$$\\det A = (2)(3) - (1)(5) = 1$$\n",
  "## Step 3: the inverse\n\nSwap the diagonal, change the signs of the others, divide by $\\det A$.\n\n$$A^{-1} = \\frac{1}{1}\\begin{pmatrix}3 & -1\\\\ -5 & 2\\end{pmatrix}$$\n",
  "## Step 4: multiply\n\n$$\\begin{pmatrix}x\\\\ y\\end{pmatrix} = \\begin{pmatrix}3 & -1\\\\ -5 & 2\\end{pmatrix}\\begin{pmatrix}5\\\\ 13\\end{pmatrix} = \\begin{pmatrix}15 - 13\\\\ -25 + 26\\end{pmatrix} = \\begin{pmatrix}2\\\\ 1\\end{pmatrix}$$\n",
  '## Step 5: check on a graph\n\nThe two lines cross at $(2, 1)$.\n\n<svg viewBox="0 0 320 200" width="320" xmlns="http://www.w3.org/2000/svg" font-family="Caveat Variable, cursive" font-size="16"><line x1="20" y1="180" x2="300" y2="180" stroke="#1f2a44"/><line x1="40" y1="190" x2="40" y2="10" stroke="#1f2a44"/><line x1="40" y1="30" x2="190" y2="180" stroke="#0085cf" stroke-width="3"/><text x="200" y="60" fill="#0085cf">2x + y = 5</text><line x1="40" y1="42" x2="300" y2="155" stroke="#c73c3c" stroke-width="3"/><text x="215" y="145" fill="#c73c3c">5x + 3y = 13</text><circle cx="140" cy="130" r="6" fill="#ffd24d" stroke="#1f2a44" stroke-width="2"/><text x="120" y="112" fill="#1f2a44">(2, 1)</text></svg>\n',
  "## The method in one picture\n\n```mermaid\nflowchart LR\n  A[Write as Ax = b] --> B{det A = 0?}\n  B -- yes --> C[No unique solution]\n  B -- no --> D[Find A inverse]\n  D --> E[x = A inverse times b]\n  E --> F[Check by substituting]\n```\n",
  "## Answer\n\n$x = 2,\\ y = 1$. Check: $2(2) + 1 = 5$ ✓ and $5(2) + 3(1) = 13$ ✓\n",
];

let playing = false;
export async function playDemoBoard() {
  if (playing) return;
  playing = true;
  let text = "";
  for (const s of STEPS) {
    text += (text ? "\n" : "") + s;
    await api.writeText(BOARD_FILE, text);
    await new Promise((r) => setTimeout(r, 1500));
  }
  playing = false;
}
