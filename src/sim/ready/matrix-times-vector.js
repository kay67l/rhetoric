// A matrix times a vector, in space
title("A matrix times a vector", "What does a matrix do to an arrow? Follow the three edges of the box.");
view3d({ size: 4 });

const A = matrix("$A$", [[1, -1, 0], [1, 1, 0], [0, 0.5, 1.5]]);
const v = matrix("$\\mathbf{v}$", [1, 2, 1]);
const col = (k) => A.value.map((row) => row[k]);        // column k of A
const x = (k) => v.value[k][0];                         // the numbers in v

const i = vector([1, 0, 0], { color: "red", label: "$\\mathbf{i}$" });
const j = vector([0, 1, 0], { color: "green", label: "$\\mathbf{j}$" });
const k = vector([0, 0, 1], { color: "blue", label: "$\\mathbf{k}$" });
const start = vector(() => [x(0), x(1), x(2)], { color: "yellow", label: "$\\mathbf{v}$" });

let p = 0;                                              // 0: before, 1: after the matrix
const grid = space(() => A.value, { amount: () => p, color: "teal" });
const a = vector(() => lerp([1, 0, 0], col(0), p), { color: "red", label: "1st column" });
const b = vector(() => lerp([0, 1, 0], col(1), p), { color: "green", label: "2nd column" });
const c = vector(() => lerp([0, 0, 1], col(2), p), { color: "blue", label: "3rd column" });

let q = [0, 0, 0];                                      // how much of each column is laid down
const s1 = vector(() => scale(col(0), x(0) * q[0]), { color: "red" });
const s2 = vector(() => scale(col(1), x(1) * q[1]), { color: "green", from: s1 });
const s3 = vector(() => scale(col(2), x(2) * q[2]), { color: "blue", from: s2 });
const end = vector(() => mul(A, v), { color: "yellow", width: 1.4, label: "$A\\mathbf{v}$" });

formula(() => `$$${tex(A)}${tex(v)} = ${tex(mul(A, v))}$$`);
steps([
  { say: "The vector $\\mathbf{v}$ says how far to go along $\\mathbf{i}$, $\\mathbf{j}$ and $\\mathbf{k}$. Its three numbers are a recipe.", show: [i, j, k, start] },
  { say: "The matrix moves all of space. Watch where the three arrows land: **they land on the columns of $A$**. Straight lines stay straight, and evenly spaced.", show: [grid, a, b, c], hide: [i, j, k, start], secs: 3, draw: (t) => (p = t) },
  { say: "Before you go on: where will $\\mathbf{v}$ land? The recipe did not change, only the arrows did." },
  { say: () => `So take ${fmt(x(0))} of the first column, then ${fmt(x(1))} of the second, then ${fmt(x(2))} of the third. We may do this because the grid stayed even.`, show: [s1, s2, s3], hide: [a, b, c], secs: 4, draw: (t) => (q = [clamp(3 * t, 0, 1), clamp(3 * t - 1, 0, 1), clamp(3 * t - 2, 0, 1)]) },
  { say: () => `The tip is $A\\mathbf{v}$ = ${fmt(mul(A, v))}. That is all that "row times column" works out. Now change a number in $A$ and see which edge moves.`, show: [end] },
]);
