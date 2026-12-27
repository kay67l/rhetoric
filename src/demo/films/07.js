// The value of k that flattens it
title("Turning k until the box is flat");
view2d({ x: [-1.5, 8.5], y: [-1, 4.6] });

let k = 5;
const box = parallelogram(() => [k, 1], [4, 2], { color: "yellow" });
const u = vector(() => [k, 1], { color: "green", label: "$(k, 1)$" });
const v = vector([4, 2], { color: "red", label: "$(4, 2)$" });
const now = write(() => `$2k - 4 = ${fmt(2 * k - 4)}$`, { at: "top right", color: "yellow", size: 1.2 });
const kk = write(() => `$k = ${fmt(k)}$`, { at: "top right", color: "green" });

steps([
  { say: "Here is the box for $k = 5$. Its determinant is $2k - 4 = 6$.", show: [box, u, v, kk, now] },
  { say: "Make $k$ smaller. The green arrow comes closer to the direction of the red one.", secs: 6, draw: (p) => (k = 5 - 3 * p) },
  { say: "At $k = 2$ they lie on one line. The area is 0, so there is no inverse.", flash: [u, v, now] },
]);
const s = slider("$k$", { min: -1, max: 6, value: 2, step: 0.1 });
s.onChange((x) => (k = x));
