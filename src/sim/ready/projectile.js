// A projectile: two motions that don't know about each other
title("A ball thrown through the air", "Sideways it keeps its speed. Up and down, gravity changes it. Watch the two arrows.");
view3d({ size: 14, center: [11, 0, 4], names: ["x (m)", "", "z (m)"] });

const speed = slider("Speed", { min: 5, max: 20, value: 15, step: 0.5, unit: "m/s" });
const aim = slider("Angle", { min: 5, max: 90, value: 50, step: 1, unit: "°" });
const g = choice("Where", ["Earth", "Moon", "Mars"]);
const drag = slider("Air drag", { min: 0, max: 0.05, value: 0, step: 0.002 });
const G = { Earth: 9.81, Moon: 1.62, Mars: 3.71 }[g.value];

ground({ color: "green" });
const b = body({
  at: [0, 0, 0],
  vel: [speed * cos(rad(aim)), 0, speed * sin(rad(aim))],
  mass: 1, radius: 0.35, color: "yellow", trail: true, floor: 0,
  force: (b) => add([0, 0, -G * b.mass], scale(b.vel, -drag * b.speed)),   // weight and drag
});
vector(() => scale([b.vel[0], 0, 0], 0.3), { from: b, color: "red", label: "$v_x$" });
vector(() => scale([0, 0, b.vel[2]], 0.3), { from: b, color: "blue", label: "$v_z$" });
// where it would go without air
curve((t) => [speed * cos(rad(aim)) * t, 0, speed * sin(rad(aim)) * t - (G * t * t) / 2], { from: 0, to: (2 * speed * sin(rad(aim))) / G, color: "grey", dashed: true, width: 0.6 });

let top = 0;
every(() => {
  top = Math.max(top, b.pos[2]);
  if (b.resting) pause();                              // it has landed: nothing more to see
});
readout("Time in the air", () => b.time, "s");
readout("Distance", () => b.pos[0], "m");
readout("Highest point", () => top, "m");
readout("$v_x$", () => b.vel[0], "m/s");
readout("$v_z$", () => b.vel[2], "m/s");
plot("Speeds", { lines: { "$v_x$": () => b.vel[0], "$v_z$": () => b.vel[2] }, colors: ["red", "blue"], seconds: 4 });
steps([
  { say: "Before you change anything: which angle throws the ball farthest? Try 30°, 45° and 60°. Two of them land at the same place." },
  { say: "The red arrow never changes, because nothing pushes sideways. The blue one loses " + fmt(G) + " m/s every second. That is all gravity does." },
  { say: "Switch on air drag. The path is no longer the same shape going up and coming down. Which best angle do you find now?" },
]);
