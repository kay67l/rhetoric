// Sine and cosine are shadows of one turning point
title("One turn, two waves", "The point goes round in a circle while time moves along. Sine and cosine are its shadows.");
view3d({ size: 4, names: ["time", "cos", "sin"], center: [2, 0, 0], camera: [-5, -11, 6] });

const hz = slider("Turns per second", { min: 0.1, max: 1, value: 0.25, step: 0.05 });
const phase = slider("Starting angle", { min: 0, max: 360, value: 0, step: 5, unit: "°" });
const R = slider("Radius", { min: 0.5, max: 2, value: 1.5, step: 0.1 });
const wall = 3;                                        // where the shadows fall
const w = (t) => 2 * PI * hz * t + rad(phase);
const at = (t) => [0, R * cos(w(t)), R * sin(w(t))];

circle([0, 0, 0], R, { normal: [1, 0, 0], color: "grey" });
const span = 6;                                        // seconds to look back
const past = (s, t) => t - s;
curve((s, t) => { const p = at(past(s, t)); return [s, p[1], p[2]]; }, { from: 0, to: span, color: "yellow", width: 1.3, steps: 400 });
curve((s, t) => [s, wall, at(past(s, t))[2]], { from: 0, to: span, color: "blue", steps: 400 });
curve((s, t) => [s, at(past(s, t))[1], -wall], { from: 0, to: span, color: "red", steps: 400 });

vector(() => at(time()), { color: "yellow" });
point(() => at(time()), { color: "yellow" });
line(() => [at(time()), [0, wall, at(time())[2]]], { color: "blue", dashed: true, width: 0.6 });
line(() => [at(time()), [0, at(time())[1], -wall]], { color: "red", dashed: true, width: 0.6 });
label("$\\sin$", [span + 0.4, wall, 0], { color: "blue" });
label("$\\cos$", [span + 0.4, 0, -wall], { color: "red" });

readout("Angle", () => `${fmt(deg(w(time())) % 360)}°`);
readout("$\\cos$ (across)", () => cos(w(time())));
readout("$\\sin$ (up)", () => sin(w(time())));
formula(() => `$$e^{i\\theta} = \\cos\\theta + i\\sin\\theta$$`);
steps([
  { say: "Look along the time axis (press **Side**): you only see a point going round a circle." },
  { say: "Press **Front**: you only see its height, and that is a **sine** wave. Press **Top**: you see how far across it is, a **cosine** wave." },
  { say: "Change the starting angle to 90°. Which wave now looks like the old cosine? This is why $\\cos\\theta = \\sin(\\theta + 90°)$." },
]);
