// The magnetic field round a current
title("The magnetic field round a wire", "Point your right thumb along the current: your fingers curl like the field.");
view3d({ size: 3, axes: false });

const I = slider("Current", { min: -10, max: 10, value: 5, step: 0.5, unit: "A" });
const d = slider("Distance of the compass", { min: 0.5, max: 2.8, value: 1.5, step: 0.1, unit: "cm" });

cylinder([0, 0, -3], [0, 0, 3], 0.09, { color: "copper" });
flow([[0, 0, -3], [0, 0, 3]], () => I * 0.25, { color: "yellow", radius: 0.075, gap: 0.4 });
const B = (x, y) => { const r2 = Math.max(0.05, x * x + y * y); return [(-I * y) / r2, (I * x) / r2, 0]; };
field((x, y, z) => B(x, y), { x: [-2.6, 2.6], y: [-2.6, 2.6], z: [-1.6, 1.6], n: [8, 8, 3], max: 12 });
for (const r of [0.7, 1.3, 1.9, 2.5]) circle([0, 0, 0], r, { color: "teal", opacity: 0.6 });
let a = 0;
every((t, dt) => (a += 0.4 * dt));
const at = () => [d * cos(a), d * sin(a), 0];
vector(() => scale(unit(B(...at())), I.value ? 0.7 : 0), { from: at, color: "red", width: 1.6, label: "compass" });
const tesla = () => (4e-7 * PI * Math.abs(I)) / (2 * PI * (d / 100));
readout("Field at the compass", () => tesla() * 1e6, "µT");
readout("The earth's own field", "about 30 to 60 µT");
formula(() => `$$B = \\frac{\\mu_0 I}{2\\pi r} = ${tex(tesla())}\\ \\text{T}$$`);
