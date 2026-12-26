// Two carts collide: momentum always, energy sometimes
title("Two carts collide", "Momentum is kept in every collision. Energy is not.");
view3d({ size: 6, center: [0, 0, 1], names: ["x (m)", "", ""] });

const m1 = slider("Mass of the red cart", { min: 0.5, max: 5, value: 2, step: 0.5, unit: "kg" });
const m2 = slider("Mass of the blue cart", { min: 0.5, max: 5, value: 1, step: 0.5, unit: "kg" });
const u1 = slider("Speed of the red cart", { min: 0, max: 5, value: 3, step: 0.5, unit: "m/s" });
const u2 = slider("Speed of the blue cart", { min: -5, max: 2, value: -1, step: 0.5, unit: "m/s" });
const e = slider("Bounce", { min: 0, max: 1, value: 1, step: 0.1 });

ground({ color: "grey" });
const side = (m) => 0.8 * Math.cbrt(m);
const cart = (x, m, v, color) => body({ at: [x, 0, side(+m) / 2], vel: [+v, 0, 0], mass: m, shape: "box", size: [side(+m), side(+m), side(+m)], color });
const a = cart(-4, m1, u1, "red");
const b = cart(1.5, m2, u2, "blue");
collide([a, b], { bounce: e });
vector(() => scale(a.vel, 0.5), { from: () => add(a.pos, [0, 0, 1]), color: "red", label: () => `${fmt(a.vel[0])} m/s` });
vector(() => scale(b.vel, 0.5), { from: () => add(b.pos, [0, 0, 1]), color: "blue", label: () => `${fmt(b.vel[0])} m/s` });

const energy = () => a.energy + b.energy;
readout("Momentum", () => a.momentum[0] + b.momentum[0], "kg m/s");
readout("Kinetic energy", energy, "J");
plot("Momentum of each cart", { lines: { red: () => a.momentum[0], blue: () => b.momentum[0], both: () => a.momentum[0] + b.momentum[0] }, colors: ["red", "blue", "yellow"], seconds: 5 });
steps([
  { say: "Predict first: with equal masses, bounce 1 and the blue cart standing still, what does the red cart do after the hit? Set it up and press start again." },
  { say: "It stops dead and the blue cart takes its speed. In the graph the two lines swap, and the yellow line, the total, stays flat. The pushes are equal and opposite, so what one cart loses the other gains." },
  { say: "Now set bounce to 0. The carts move on together. The momentum is the same as before, but some kinetic energy is gone: it went into bending and heating them." },
]);
