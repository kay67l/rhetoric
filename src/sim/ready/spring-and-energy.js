// A weight on a spring
title("A weight on a spring", "Energy moves back and forth between the spring and the weight.");
view3d({ size: 2.4, center: [0, 0, 0], axes: false, grid: false });

const k = slider("Stiffness $k$", { min: 5, max: 60, value: 20, step: 1, unit: "N/m" });
const m = slider("Mass $m$", { min: 0.2, max: 3, value: 1, step: 0.1, unit: "kg" });
const c = slider("Friction", { min: 0, max: 2, value: 0, step: 0.05 });
const x0 = slider("Pulled down by", { min: 0.1, max: 0.9, value: 0.7, step: 0.05, unit: "m" });

const s = solve({ x: -x0, v: 0 }, (s) => ({ x: s.v, v: (-k * s.x - c * s.v) / m }));
const r = 0.22 * Math.cbrt(+m);
const at = () => [0, 0, s.x];
box([0, 0, 2.15], [2.4, 1.2, 0.1], { color: "grey" });
spring([0, 0, 2.1], () => [0, 0, s.x + r], { turns: 12, radius: 0.18, color: "silver", width: 1.4 });
ball(at, r, { color: "yellow" });
line([[-0.9, 0, 0], [0.9, 0, 0]], { dashed: true, color: "grey", width: 0.6 });
label("rest", [1.1, 0, 0], { color: "grey" });
vector(() => [0, 0, -k * s.x * 0.05], { from: () => add(at(), [0.5, 0, 0]), color: "red", label: "force" });
vector(() => [0, 0, s.v * 0.25], { from: () => add(at(), [-0.5, 0, 0]), color: "blue", label: "speed" });

const T = 2 * PI * sqrt(m / k);
readout("Time for one swing", T, "s");
readout("Height", () => s.x, "m");
readout("Speed", () => s.v, "m/s");
plot("Energy (J)", { lines: { spring: () => 0.5 * k * s.x ** 2, moving: () => 0.5 * m * s.v ** 2, total: () => 0.5 * k * s.x ** 2 + 0.5 * m * s.v ** 2 }, colors: ["red", "blue", "yellow"], seconds: 5, min: 0 });
formula(`$$T = 2\\pi\\sqrt{\\frac{m}{k}} = ${tex(T)}\\ \\text{s}$$`);
steps([
  { say: "Where is the weight fastest, and where is the force biggest? Watch the blue and the red arrow." },
  { say: "They are never big together. At the ends all the energy is in the spring; in the middle it is all in the moving weight." },
  { say: "Pull it down twice as far. Does one swing take longer? Look at the formula: $x$ is not in it. It has farther to go, but it is pulled back harder." },
]);
