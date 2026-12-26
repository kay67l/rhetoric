// Lamps one after another, or side by side
title("Two lamps: series or parallel?", "The yellow beads are the current. Which way gives brighter lamps?");
view3d({ size: 5, axes: false, grid: false, camera: [0, -7.5, 11] });

const how = choice("Connected", ["Series", "Parallel"]);
const V = slider("Battery", { min: 1, max: 24, value: 12, step: 1, unit: "V" });
const R1 = slider("Lamp 1", { min: 2, max: 50, value: 10, step: 1, unit: "Ω" });
const R2 = slider("Lamp 2", { min: 2, max: 50, value: 10, step: 1, unit: "Ω" });
const on = toggle("Switch closed", true);

const c = circuit();
const bat = c.battery([-4, 2], [-4, -2], { volts: V });
c.switch([-4, 2], [-1, 2], { closed: on, label: "switch" });
const bright = 15;
let l1, l2;
if (how.value === "Series") {
  l1 = c.lamp([-1, 2], [3, 2], { ohms: R1, bright });
  l2 = c.lamp([3, 2], [3, -2], { ohms: R2, bright });
  c.wire([3, -2], [-4, -2]);
} else {
  c.wire([-1, 2], [0.5, 2]);
  l1 = c.lamp([0.5, 2], [0.5, -2], { ohms: R1, bright });
  c.wire([0.5, 2], [4, 2]);
  l2 = c.lamp([4, 2], [4, -2], { ohms: R2, bright });
  c.wire([4, -2], [0.5, -2], [-4, -2]);
}
const each = (n, l) => () => `${fmt(l.volts)} V, ${fmt(l.amps)} A, ${fmt(l.watts)} W`;
readout("Lamp 1", each(1, l1));
readout("Lamp 2", each(2, l2));
readout("From the battery", () => bat.amps, "A");
readout("Power given = used", () => `${fmt(bat.watts)} W = ${fmt(l1.watts + l2.watts)} W`);
formula(() => (how.value === "Series" ? `$$R = R_1 + R_2 = ${tex(R1 + R2)}\\ \\Omega$$` : `$$\\frac1R = \\frac1{R_1} + \\frac1{R_2},\\quad R = ${tex((R1 * R2) / (R1 + R2))}\\ \\Omega$$`));
steps([
  { say: "In **series** there is one path, so the same current goes through both lamps, and they share the volts of the battery." },
  { say: "Before you switch to parallel: will the battery give more current or less?" },
  { say: "In **parallel** each lamp gets the full voltage and has its own path. The battery gives more current, because a second path makes it easier to flow: the total resistance goes **down**." },
  { say: "In series, make lamp 1 bigger in ohms. Which lamp gets brighter? Then do the same in parallel, and explain why it is the other way round." },
]);
