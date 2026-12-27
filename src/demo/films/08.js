// Back to the puzzle, and one step further
title("Back to the puzzle");
view2d({ x: [-6, 6], y: [-3.6, 4.4] });

let turn = 70;                                     // the direction of the red arrow, in degrees
const u = [3, 0.5];
const r = () => [2.6 * cos(rad(turn)), 2.6 * sin(rad(turn))];
const D = () => u[0] * r()[1] - u[1] * r()[0];
const box = parallelogram(u, r, { color: () => (Math.abs(D()) < 0.15 ? "red" : D() > 0 ? "yellow" : "purple") });
const a = vector(u, { color: "green" });
const b = vector(r, { color: "red" });
const n = write(() => `$\\det = ${(Math.abs(D()) < 0.005 ? 0 : D()).toFixed(1)}$`, { at: "top right", size: 1.4 });

steps([
  { say: "So this is the one number. As long as it isn't 0, the stretch can be undone.", show: [box, a, b, n] },
  { say: "Turn the red arrow towards the green one. The box gets thinner.", secs: 4, draw: (p) => (turn = 70 - 60.54 * p) },
  { say: "Zero: flat. That was the house we could not bring back.", flash: [box, n], ask: "What do you think happens if we turn it further?" },
  { say: "The box opens again, but the number is **negative**. The sheet has been flipped over, like a page.", secs: 5, draw: (p) => (turn = 9.46 - 79.46 * p) },
  { say: "So the size says how much bigger, the sign says whether it was flipped, and 0 says there is no way back.", flash: n },
]);
const s = slider("Direction of the red arrow", { min: -170, max: 170, value: -70, step: 1, unit: "°" });
s.onChange((x) => (turn = x));
