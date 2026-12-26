// A block on a slope, with every force drawn
title("A block on a slope", "Raise the slope. At which angle does it start to slide?");
view3d({ size: 4, center: [0, 0, 1], axes: false });

const tilt = slider("Slope", { min: 0, max: 60, value: 20, step: 1, unit: "°" });
const mu = slider("Friction $\\mu$", { min: 0, max: 1, value: 0.4, step: 0.05 });
const m = slider("Mass", { min: 1, max: 10, value: 2, step: 0.5, unit: "kg" });
const g = 9.81;

const w = rad(tilt);
const along = [cos(w), 0, -sin(w)];                    // down the slope
const out = [sin(w), 0, cos(w)];                       // away from the slope
const N = m * g * cos(w);
const pull = m * g * sin(w);                           // the part of the weight along the slope
const grip = Math.min(mu * N, pull);                   // friction only holds back as much as it must
const a = (pull - grip) / m;

const L = 6;
const topEdge = [-(L / 2) * cos(w), 0, L * sin(w)];
const spot = (d) => add(topEdge, scale(along, d), scale(out, 0.3));
ground({ color: "grey" });
polygon([[topEdge[0], -1, topEdge[2]], [topEdge[0], 1, topEdge[2]], [topEdge[0] + L * cos(w), 1, 0], [topEdge[0] + L * cos(w), -1, 0]], { color: "brown", opacity: 1 });
for (const y of [-1, 1]) polygon([[topEdge[0], y, 0], [topEdge[0], y, topEdge[2]], [topEdge[0] + L * cos(w), y, 0]], { color: "brown", opacity: 1 });

const s = solve({ d: 1.4, v: 0 }, (s) => (s.d < L - 0.4 ? { d: s.v, v: a } : { d: 0, v: 0 }));
const block = () => spot(Math.min(s.d, L - 0.4));
box(block, [0.8, 0.8, 0.6], { color: "yellow", rotate: [0, tilt, 0] });
const k = 1.9 / (10 * g) * Math.max(1, 10 / m) * 0.75; // so that the arrows fit
vector([0, 0, -m * g * k], { from: block, front: true, color: "red", label: "weight $mg$" });
vector(scale(out, N * k), { from: block, front: true, color: "blue", label: "normal $N$" });
vector(scale(along, -grip * k), { from: block, front: true, color: "green", label: "friction $f$" });
vector(scale(along, pull * k), { from: block, front: true, color: "orange", opacity: 0.6, label: "$mg\\sin\\theta$" });

readout("Weight", m * g, "N");
readout("Normal force", N, "N");
readout("Friction", grip, "N");
readout("Acceleration", a, "m/s²");
readout("Speed", () => (s.d < L - 0.4 ? s.v : 0), "m/s");
readout("It slips above", fmt(deg(Math.atan(mu.value))) + "°");
formula(`$$a = \\frac{mg\\sin\\theta - f}{m} = ${tex(a)}\\ \\text{m/s}^2$$`);
steps([
  { say: "Draw the block alone and go round it. The earth pulls it down: **weight**. The slope pushes it out: the **normal force**. The rough surface holds it back: **friction**. Nothing else touches it." },
  { say: "Tilt your axes with the slope, because the block can only move along it. The weight then splits into $mg\\sin\\theta$ along the slope and $mg\\cos\\theta$ into it." },
  { say: "Guess: does a heavier block slide sooner? Change the mass and look at the angle where it slips." },
  { say: "It does not. The pull and the friction both grow with the mass, so $m$ cancels: it slips when $\\tan\\theta > \\mu$. Check the ends: at 0° nothing pulls, and with $\\mu = 0$ any slope is enough." },
]);
