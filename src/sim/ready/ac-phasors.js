// Resistor, coil and capacitor on alternating voltage
title("AC: turning arrows and their waves", "Each arrow turns once per cycle. Its height is the wave. The angle between them is the phase.");
view2d({ x: [-3, 9.5], y: [-3.4, 3.4], names: ["", ""], axes: false, grid: false });
slow(100);                                             // 50 Hz is too fast to see

const Vp = slider("Peak voltage", { min: 1, max: 10, value: 10, step: 0.5, unit: "V" });
const f = slider("Frequency", { min: 10, max: 200, value: 50, step: 5, unit: "Hz" });
const R = slider("Resistor", { min: 1, max: 50, value: 10, step: 1, unit: "Ω" });
const L = slider("Coil", { min: 0, max: 200, value: 50, step: 5, unit: "mH" });
const C = slider("Capacitor", { min: 50, max: 2000, value: 1000, step: 50, unit: "µF" });

const w = () => 2 * PI * f;
const XL = () => (w() * L) / 1000;
const XC = () => 1e6 / (w() * C);
const Z = () => hypot(+R, XL() - XC());
const phi = () => Math.atan2(XL() - XC(), +R);          // how far the current is behind
const Ip = () => Vp / Z();

const kV = 0.25;                                       // units per volt
const kI = () => 2.2 / 1.2;                            // units per amp
let turn = 0;
every((t, dt) => (turn += w() * dt));                   // keeps turning smoothly when f changes
const volt = (a) => [Vp * kV * cos(a), Vp * kV * sin(a)];
const amp = (a) => [Ip() * kI() * cos(a - phi()), Ip() * kI() * sin(a - phi())];
circle([0, 0], () => Vp * kV, { color: "grey", width: 0.5 });
const v = vector(() => volt(turn), { color: "yellow", label: "$V$" });
const i = vector(() => amp(turn), { color: "blue", label: "$I$" });
angle([0, 0], v, i, { radius: 0.7, color: "orange" });
line([[3, 0], [9.3, 0]], { color: "grey", width: 0.5 });
curve((s) => [3 + s * 6, volt(turn - s * 4 * PI)[1]], { from: 0, to: 1, color: "yellow" });
curve((s) => [3 + s * 6, amp(turn - s * 4 * PI)[1]], { from: 0, to: 1, color: "blue" });
line(() => [v.tip, [3, v.tip[1]]], { color: "yellow", dashed: true, width: 0.5 });
line(() => [i.tip, [3, i.tip[1]]], { color: "blue", dashed: true, width: 0.5 });

readout("Coil $X_L$", XL, "Ω");
readout("Capacitor $X_C$", XC, "Ω");
readout("Impedance $Z$", Z, "Ω");
readout("Peak current", Ip, "A");
readout("Phase", () => `${fmt(Math.abs(deg(phi())))}° ${Math.abs(phi()) < 0.01 ? "" : phi() > 0 ? "(current behind)" : "(current ahead)"}`);
readout("Resonance at", () => (L > 0 ? 1 / (2 * PI * sqrt((L / 1000) * (C / 1e6))) : Infinity), "Hz");
formula(() => `$$Z = \\sqrt{R^2 + (X_L - X_C)^2} = ${tex(Z())}\\ \\Omega$$`);
steps([
  { say: "The yellow arrow is the voltage, the blue one the current. Both turn together. The current is late because of the coil: it resists any change of current." },
  { say: "Set the coil to 0. Now the capacitor rules, and the current comes **first**: charge has to flow in before the capacitor can have a voltage." },
  { say: "Put the coil back at 50 mH and lower the frequency until the arrows lie on each other. The coil and the capacitor cancel: this is **resonance**, and the current is as big as the resistor allows." },
]);
