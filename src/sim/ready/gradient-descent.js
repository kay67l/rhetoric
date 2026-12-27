// How a neural network learns: rolling downhill
title("Gradient descent", "The height is the error. Each step goes straight down the slope, and the learning rate says how far.");
view3d({ size: 3, camera: [6.6, -8.8, 7.4], target: [0, 0, 1.2], names: ["weight 1", "weight 2", "error"] });

const rate = slider("Learning rate", { min: 0.02, max: 0.6, value: 0.12, step: 0.01 });
const from = choice("Start", ["Left hill", "Right hill", "Near the top"]);
const f = (x, y) => 0.18 * (x * x + y * y) + 0.7 * Math.sin(1.4 * x) * Math.cos(1.2 * y) + 0.9;
const slope = (x, y) => [0.36 * x + 0.98 * Math.cos(1.4 * x) * Math.cos(1.2 * y), 0.36 * y - 0.84 * Math.sin(1.4 * x) * Math.sin(1.2 * y)];
surface(f, { opacity: 0.88 });

const path = [[[-2.4, 2.2], [2.6, 1.4], [1.0, 0.3]][from.index]];
let wait = 0;
every((t, dt) => {
  wait += dt;
  if (wait < 0.35 || path.length > 60) return;
  wait = 0;
  const [x, y] = path[path.length - 1];
  const g = slope(x, y);
  path.push([clamp(x - rate * g[0] * 2, -3, 3), clamp(y - rate * g[1] * 2, -3, 3)]);
});
const up = ([x, y]) => [x, y, f(x, y) + 0.05];
const now = () => path[path.length - 1];
line(() => (path.length > 1 ? path.map(up) : [up(path[0]), up(path[0])]), { color: "ink", width: 1.1 });
ball(() => up(now()), 0.1, { color: "red" });
vector(() => { const g = slope(...now()); return [-0.8 * g[0], -0.8 * g[1], 0]; }, { from: () => up(now()), color: "red", label: "downhill" });
readout("Steps", () => path.length - 1);
readout("Error", () => f(...now()));
readout("Slope here", () => len(slope(...now())));
steps([
  { say: "The ball can't see the valley. It only feels the slope under it, and that is all a network knows about its error." },
  { say: "Predict: what happens with a very small learning rate? And with a very big one? Try 0.02 and 0.6." },
  { say: "Start on another hill. It can end in a different valley, which may not be the lowest. That is why the start matters." },
]);
