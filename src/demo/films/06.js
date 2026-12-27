// Can this matrix be undone?
title("Can this one be undone?");
view2d({ x: [-3.5, 8.5], y: [-1.2, 7.6] });

const A = [[2, 1], [5, 3]];
let k = 0;                                        // 0: before, 1: after A, 2: undone again
const amount = () => (k <= 1 ? k : 2 - k);
const at = (p) => lerp(p, mul(A, p), amount());
const grid = space(A, { amount, color: "grey", opacity: 0.4, size: 6 });
const box = polygon(() => [[0, 0], [1, 0], [1, 1], [0, 1]].map(at), { color: "yellow" });
const i = vector(() => at([1, 0]), { color: "green" });
const j = vector(() => at([0, 1]), { color: "red" });
const w1 = write("$\\det A = \\textcolor{green}{2}\\cdot\\textcolor{red}{3} - \\textcolor{red}{1}\\cdot\\textcolor{green}{5} = 1$", { at: "right" });
const w2 = write("swap 2 and 3, change the signs of 1 and 5", { at: "right", size: 0.8 });
const w3 = write("$A^{-1} = \\begin{pmatrix}3 & -1\\\\ -5 & 2\\end{pmatrix}$", { at: "right", color: "yellow", size: 1.15 });

steps([
  { say: "The question gives us this matrix. Let it act on the sheet.", show: [grid, box, i, j], secs: 3.5, draw: (p) => (k = p) },
  { say: "First the determinant. It is the cheapest thing to try: if it were 0, we could stop here.", show: w1, flash: w1 },
  { say: "It is 1. The box is long and thin, but it still has an area. So it can be undone.", flash: box },
  { say: "Swapping and changing signs undoes the lean. Dividing by the determinant undoes the growth, and here that is 1.", show: w2 },
  { say: "There is the inverse. Let it act too, and everything goes home.", show: w3, secs: 4, draw: (p) => (k = 1 + p) },
]);
