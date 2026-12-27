// What do the nine numbers of a 3×3 matrix do to space?
title("What do nine numbers do to space?");
view3d({ size: 3 });

const A = [[1, 0, 1], [0, 2, 0], [0, 0, 1]];    // its columns say where the three arrows land
let gone = 0;                                  // 0: before, 1: after; a step moves it
const i = vector([1, 0, 0], { color: "red", label: "$\\mathbf{i}$" });
const j = vector([0, 1, 0], { color: "green", label: "$\\mathbf{j}$" });
const k = vector([0, 0, 1], { color: "blue", label: "$\\mathbf{k}$" });
const cube = parallelepiped([1, 0, 0], [0, 1, 0], [0, 0, 1], { color: "yellow" });
// carry: what stands in this space goes along when the matrix moves it
const space3 = space(A, { amount: () => gone, carry: [i, j, k, cube], color: "grey" });
const nine = write("$A = \\begin{pmatrix} \\textcolor{red}{1} & \\textcolor{green}{0} & \\textcolor{blue}{1} \\\\ \\textcolor{red}{0} & \\textcolor{green}{2} & \\textcolor{blue}{0} \\\\ \\textcolor{red}{0} & \\textcolor{green}{0} & \\textcolor{blue}{1} \\end{pmatrix}$", { at: "top right" });
const volume = write(() => `volume $= ${fmt(1 + gone)}$`, { at: "bottom right", color: "yellow", size: 1.2 });

steps([
  { say: "Three arrows of length 1, and the small cube between them.", show: [i, j, k, cube] },
  { say: "Nine numbers. Each column belongs to one arrow, in the same colour.", show: nine, flash: [i, j, k] },
  { say: "Now the matrix moves every point of space. Watch the three tips.", show: space3, secs: 5, draw: (p) => (gone = p), camera: [6, -8, 4] },
  { say: "The green column is $(0, 2, 0)$, and that is where the green tip is now.", flash: j },
  { say: "The blue one leans over to $(1, 0, 1)$. From the front you see it best.", flash: k, camera: "front" },
  { say: "The cube leans and is longer.", flash: cube, camera: [6, -8, 4], ask: "How many times as large is its volume?" },
  { say: "**2** times. That one number has a name: the determinant.", show: volume, flash: volume },
]);
const back = slider("How far the matrix has gone", { min: 0, max: 1, value: 1, step: 0.01 });
back.onChange((v) => (gone = v));
