// A capacitor fills up through a resistor
title("Charging a capacitor", "The current starts big and dies away. Why does it not stay the same?");
view3d({ size: 5, axes: false, grid: false, camera: [0, -7.5, 11] });

const V = slider("Battery", { min: 1, max: 12, value: 9, step: 0.5, unit: "V" });
const R = slider("Resistor", { min: 100, max: 5000, value: 1000, step: 100, unit: "Ω" });
const C = slider("Capacitor", { min: 100, max: 2000, value: 1000, step: 100, unit: "µF" });
const pos = choice("Switch", ["Charge", "Discharge"]);

const c = circuit();
c.battery([-4, 2], [-4, -2], { volts: V });
c.switch([-4, 2], [-1.5, 2], { closed: () => pos.value === "Charge", label: "charge" });
c.switch([-1.5, 2], [-1.5, -2], { closed: () => pos.value === "Discharge", label: "discharge" });
const r = c.resistor([-1.5, 2], [2.5, 2], { ohms: R });
const cap = c.capacitor([2.5, 2], [2.5, -2], { farads: () => C * 1e-6 });
c.wire([2.5, -2], [-1.5, -2], [-4, -2]);

const tau = () => R * C * 1e-6;
readout("Time constant $RC$", tau, "s");
readout("Volts on the capacitor", () => cap.volts, "V");
readout("Current", () => r.amps * 1000, "mA");
plot("Volts", { lines: { capacitor: () => cap.volts, resistor: () => r.volts }, colors: ["blue", "red"], seconds: 8 });
formula(() => `$$v_C = V\\left(1 - e^{-t/RC}\\right),\\quad RC = ${tex(tau())}\\ \\text{s}$$`);
steps([
  { say: "At the start the capacitor is empty and has 0 V, so the resistor gets all the battery's volts: the current is as big as it can be, $V/R$." },
  { say: "As charge builds up, the capacitor pushes back. The two voltages always add up to the battery's, so less is left for the resistor, and the current falls. The closer to full, the slower." },
  { say: "After one time constant $RC$ it is 63% full, after five it is as good as full. Predict: double the resistor. How does the curve change, and what stays the same?" },
  { say: "Press **Discharge**. Which way does the current go now? The capacitor is the battery for a while." },
]);
