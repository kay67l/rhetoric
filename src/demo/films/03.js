// The second row is twice the first
title("The second row is twice the first");
view2d({ x: [-2, 8], y: [-1, 8.6] });

let r = 0;                                        // turns the second row from (0, 2) into (6, 2)
const A = () => [[3, 1], [6 * r, 2]];
const grid = space(A, { color: "grey", opacity: 0.4, size: 5 });
const box = parallelogram(() => [3, 6 * r], [1, 2], { color: "yellow" });
const i = vector(() => [3, 6 * r], { color: "green", label: () => `$(3, ${fmt(6 * r)})$` });
const j = vector([1, 2], { color: "red", label: "$(1, 2)$" });
const area = write(() => `area $= ${fmt(round(100 * abs(det(A()))) / 100)}$`, { at: "bottom right", color: "yellow", size: 1.2 });

steps([
  { say: "This is where we were: area 6.", show: [grid, box, i, j, area] },
  { say: "Change the second row, little by little. The green arrow swings up.", secs: 6, draw: (p) => (r = p) },
  { say: "Both arrows now point the same way. There is no room left between them, so the area is **0**.", flash: [i, j] },
  { say: "The whole sheet lies on this one line. That was the second stretch of our puzzle.", flash: grid },
]);
const s = slider("Second row, first number", { min: 0, max: 10, value: 6, step: 0.1 });
s.onChange((v) => (r = v / 6));
