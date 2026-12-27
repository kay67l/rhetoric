// A film for a tutorial about circuits: the circuit is built up part by part.
// A part that is not on the screen yet is not in the circuit either.
title("One lamp, then two");
view2d({ x: [-2, 8], y: [-2, 5] });

const R = slider("Each lamp", { min: 2, max: 20, value: 6, step: 1, unit: "Ω" });
const c = circuit();
const b = c.battery([0, 4], [0, 0], { volts: 12, label: "$12\\,V$" });
const out = c.wire([0, 4], [3, 4]);
const back = c.wire([3, 0], [0, 0]);
const one = c.lamp([3, 4], [3, 0], { ohms: R, label: "$R_1$" });
const out2 = c.wire([3, 4], [6, 4]);
const back2 = c.wire([6, 0], [3, 0]);
const two = c.lamp([6, 4], [6, 0], { ohms: R, label: "$R_2$" });
const I = write(() => `$I = ${fmt(b.amps)}$ A`, { color: "yellow", size: 1.3 });
const law = write("$\\textcolor{yellow}{I} = \\frac{V}{R_1} + \\frac{V}{R_2}$", { at: "bottom", size: 1.2 });

steps([
  { say: "A battery wants to push charge round. On its own it can't.", show: b },
  { say: "A way out and a way back. Still nothing moves, because the loop is open.", show: [out, back, I] },
  { say: "A lamp closes the loop, and everything starts to run at the same moment.", show: one, flash: [one, I] },
  { say: "Now we put a second lamp beside the first.", ask: "Does the first one get dimmer?", center: [3, 2], zoom: 1.15 },
  { say: "No. It still has the whole 12 volts across it. The battery just gives **twice** as much.", show: [out2, back2, two], flash: I, secs: 3, zoom: 1 },
  { say: "Each lamp takes its own share, and the shares add up. Drag the slider and watch.", show: law, flash: [one, two] },
]);
