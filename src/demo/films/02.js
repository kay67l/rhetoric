// Follow one square
title("Follow one square");
view2d({ x: [-1.5, 6.5], y: [-0.8, 4] });

let k = 0;
const A = [[3, 1], [0, 2]];
const at = (p) => lerp(p, mul(A, p), k);
const grid = space(A, { amount: () => k, color: "grey", opacity: 0.45, size: 6 });
const square = polygon(() => [[0, 0], [1, 0], [1, 1], [0, 1]].map(at), { color: "yellow" });
const i = vector(() => at([1, 0]), { color: "green", label: () => (k > 0.99 ? "$(3, 0)$" : "$(1, 0)$") });
const j = vector(() => at([0, 1]), { color: "red", label: () => (k > 0.99 ? "$(1, 2)$" : "$(0, 1)$") });
const m = write("$A = \\begin{pmatrix}\\textcolor{green}{3} & \\textcolor{red}{1}\\\\ \\textcolor{green}{0} & \\textcolor{red}{2}\\end{pmatrix}$", { size: 1.2 });
const area = write(() => `area $= ${fmt(det([at([1, 0]).slice(0, 2), at([0, 1]).slice(0, 2)]))}$`, { at: "bottom right", color: "yellow", size: 1.2 });

steps([
  { say: "Take one square of the paper. Its area is 1.", show: [grid, square, area] },
  { say: "Two arrows hold it up: a green one along the bottom, and a red one up the side.", show: [i, j] },
  { say: "This matrix says where the two arrows go. The first column is for green, the second for red.", show: m, flash: m },
  { say: "Let it move. Keep your eye on the area.", secs: 5, draw: (p) => (k = p) },
  { say: "The square became a leaning box with area **6**. And every other square on the sheet grew 6 times too.", flash: [square, area] },
]);
const s = slider("How far it has moved", { min: 0, max: 1, value: 1, step: 0.01 });
s.onChange((v) => (k = v));
