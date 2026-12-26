// Solid things that fall, tumble and hit each other
title("Knock it down", "A heavy ball meets a wall of blocks. Mass and speed decide what happens.");
view3d({ size: 5, axes: false, center: [0, 0, 1.2] });

const speed = slider("Speed of the ball", { min: 2, max: 20, value: 11, step: 1, unit: "m/s" });
const mass = slider("Mass of the ball", { min: 1, max: 30, value: 8, step: 1, unit: "kg" });
const grip = slider("Friction", { min: 0, max: 1, value: 0.5, step: 0.05 });

const w = world({ friction: grip, bounce: 0.1 });
w.floor(0);
const blocks = [];
for (let row = 0; row < 5; row++) for (let i = 0; i < 5 - (row % 2); i++) {
  const y = (i - 2 + (row % 2) / 2) * 1.02;
  blocks.push(w.box([1.5, y, 0.25 + row * 0.5], [0.5, 1, 0.5], { mass: 1, color: row % 2 ? "orange" : "yellow" }));
}
const b = w.ball([-4.5, 0.2, 0.9], 0.45, { mass, color: "blue", vel: [speed, 0, 1.5] });
trail(b, { color: "blue" });
readout("Momentum of the ball", () => mass * b.speed, "kg m/s");
readout("Blocks still standing", () => blocks.filter((x) => x.pos[2] > 0.2 && len(x.vel) < 0.5 && Math.abs(x.pos[0] - 1.5) < 0.3).length);
button("Push the wall gently", () => blocks.slice(-4).forEach((x) => x.push([1.2, 0, 0])));
