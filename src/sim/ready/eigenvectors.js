// Eigenvectors: the directions a matrix only stretches
title("Eigenvectors", "Turn the yellow arrow. When does the matrix leave its direction alone?");
view2d({ x: [-5, 5], y: [-3.6, 3.6] });

const A = matrix("$A$", [[2, 1], [1, 2]]);
const turn = slider("Direction of $\\mathbf{v}$", { min: 0, max: 360, value: 20, step: 1, unit: "°" });
const auto = toggle("Turn by itself", true);
every((t, dt) => { if (auto.value) turn.value = (turn.value + 18 * dt) % 360; });

space(A, { color: "blue", opacity: 0.3 });
const v = () => [cos(rad(turn)), sin(rad(turn))];
const lined = () => Math.abs(cross(v(), mul(A, v()))[2]) < 0.045 * len(mul(A, v()));
curve((s) => [cos(s), sin(s)], { from: 0, to: 2 * PI, color: "grey", width: 0.6 });
curve((s) => mul(A, [cos(s), sin(s)]), { from: 0, to: 2 * PI, color: "teal", width: 0.8 });
for (const n of [0, 1]) {
  // the special directions, when the matrix has them
  line(() => { const e = eigen(A)[n]; return e ? [scale(e.vector, -20), scale(e.vector, 20)] : [[0, 0], [0, 0]]; }, { color: "green", dashed: true, width: 0.7 });
}
vector(() => mul(A, v()), { color: () => (lined() ? "green" : "red"), label: "$A\\mathbf{v}$" });
vector(v, { color: "yellow", label: "$\\mathbf{v}$" });

readout("Same line?", () => (lined() ? "yes, only stretched" : "no, turned too"));
readout("Stretch", () => len(mul(A, v())));
readout("Eigenvalues", () => (eigen(A).length ? eigen(A).map((e) => fmt(e.value)).join(" and ") : "none that are real"));
formula(() => `$$A\\mathbf{v} = ${tex(mul(A, v()))}$$`);
