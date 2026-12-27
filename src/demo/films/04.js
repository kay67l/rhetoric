// Leaning over costs nothing
title("Why leaning over changes nothing");
view2d({ x: [-1, 8], y: [-0.8, 4.4] });

let lean = 0, cut = 0;
const base = [3, 0];
const box = parallelogram(base, () => [lean, 2], { color: "yellow" });
const side = line(() => [[0, 0], [0, 2]], { color: "blue", label: "2", at: 0.5 });
const foot = line([[0, 0], [3, 0]], { color: "green", width: 1.4 });
const wide = label("3", [1.5, -0.35], { color: "green" });
const strips = [0, 1, 2, 3, 4, 5, 6, 7].map((n) =>
  polygon(() => { const y = n / 4, x = (cut * lean * (n + 0.5)) / 8; return [[x, y], [x + 3, y], [x + 3, y + 0.25], [x, y + 0.25]]; }, { color: n % 2 ? "yellow" : "orange", opacity: 0.6 }));
const area = write("area $= \\textcolor{green}{3} \\times \\textcolor{blue}{2} = 6$", { at: "top right", size: 1.2 });

steps([
  { say: "Start with a plain box, 3 wide and 2 high. Its area is easy: 6.", show: [box, foot, wide, side, area] },
  { say: "Now cut it into thin strips, like a pile of paper.", hide: box, show: strips },
  { say: "Push the top to the side. Every strip slides, and not one gets longer or shorter.", secs: 4, draw: (p) => { lean = 2.4 * p; cut = 1; } },
  { say: "So a leaning box has the same area as the straight one. Only the base and the height count.", hide: strips, show: box, flash: [foot, side, area] },
]);
const s = slider("Lean", { min: -3, max: 5, value: 2.4, step: 0.1 });
s.onChange((v) => (lean = v));
