// How steep is a curve at one single point?
title("How steep is a curve at one point?");
view2d({ x: [-1, 4], y: [-1, 7] });

const f = (x) => x * x;
let h = 1;                                     // how far away the second point is; the steps make it smaller
const road = graph(f, { color: "blue", from: -1, to: 3 });
const here = point([1, 1], { color: "yellow", label: "you" });
const there = point(() => [1 + h, f(1 + h)], { color: "green" });
const cut = line(() => [[1 - 2, 1 - 2 * (2 + h)], [1 + 3, 1 + 3 * (2 + h)]], { color: "green", width: 0.8 });
const run = line(() => [[1, 1], [1 + h, 1]], { color: "red" });
const rise = line(() => [[1 + h, 1], [1 + h, f(1 + h)]], { color: "orange" });
const along = label(() => (h > 0.4 ? "$\\Delta x$" : ""), () => [1 + h / 2, 0.6], { color: "red" });
const up = label(() => (h > 0.4 ? "$\\Delta y$" : ""), () => [1.35 + h, 2.2], { color: "orange" });
const slope = write(() => `$\\dfrac{\\textcolor{orange}{\\Delta y}}{\\textcolor{red}{\\Delta x}} = ${fmt(2 + h)}$`, { at: "bottom right", size: 1.3 });
const answer = write("$\\dfrac{dy}{dx} = 2$ at $x = 1$", { at: "top right", size: 1.3, color: "yellow" });

steps([
  { say: "Think of this curve as a hill you walk up, from left to right.", show: road },
  { say: "Here you are, at $x = 1$.", show: here, flash: here, ask: "How steep is it exactly here? One point alone has no steepness." },
  { say: "So take a second point and draw the straight line through both. That steepness we can work out.", show: [there, cut] },
  { say: "Up, divided by along: $3 \\div 1 = 3$. But that is the steepness of the line, not of the hill at 1.", show: [run, rise, along, up, slope] },
  { say: "Bring the second point closer. The line turns until it lies along the hill.", secs: 5, draw: (p) => (h = 1 - 0.9 * p) },
  { say: "Closer still. Look at the number, not at the line.", secs: 5, draw: (p) => (h = 0.1 - 0.099 * p), center: [1, 1], zoom: 3 },
  { say: "It never has to reach 0. It only has to settle on one number, and that number is **2**. You have just found a derivative.", hide: [run, rise, along, up], show: answer, flash: answer, center: [1.5, 3], zoom: 1 },
]);
const near = slider("Second point is this far away", { min: 0.01, max: 2, value: 1 });
near.onChange((v) => (h = v));
