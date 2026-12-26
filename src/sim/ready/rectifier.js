// Four diodes turn AC into DC
title("From AC to DC: the bridge rectifier", "The source pushes both ways. The lamp only ever feels one way.");
view3d({ size: 5.2, axes: false, grid: false, center: [1.1, -0.4, 0], camera: [1.1, -8, 12] });
slow(50);

const Vp = slider("Peak voltage", { min: 2, max: 20, value: 12, step: 1, unit: "V" });
const smooth = toggle("Add a capacitor", false);
const size = slider("Its size", { min: 50, max: 2000, value: 500, step: 50, unit: "µF" });

const c = circuit();
const s = c.ac([0, 2.2], [0, -2.2], { volts: Vp, hz: 50 });
// the bridge: its left corner is always minus, its right corner always plus
c.diode([0, 2.2], [2.8, 0], { label: false });
c.diode([0, -2.2], [2.8, 0], { label: false });
c.diode([-2.8, 0], [0, 2.2], { label: false });
c.diode([-2.8, 0], [0, -2.2], { label: false });
c.wire([2.8, 0], [4, 1.6], [6, 1.6]);
const lamp = c.lamp([6, 1.6], [6, -1.6], { ohms: 40, label: "lamp" });
c.wire([6, -1.6], [4, -1.6], [4, -3.2], [-3.8, -3.2], [-3.8, 0], [-2.8, 0]);
if (smooth.value) c.capacitor([4, 1.6], [4, -1.6], { farads: () => size * 1e-6, label: false });

readout("Source", () => s.volts, "V");
readout("Lamp", () => lamp.volts, "V");
plot("Volts", { lines: { source: () => s.volts, lamp: () => lamp.volts }, colors: ["blue", "yellow"], seconds: 0.06 });
steps([
  { say: "When the top of the source is plus, the current goes through the top right diode, the lamp, and back through the bottom left one. The other two block." },
  { say: "Half a cycle later the bottom is plus. Now the other pair conducts, and the current goes through the lamp **the same way** as before." },
  { say: "The lamp's curve touches zero twice a cycle and stays 1.4 V below the source. Where do those 1.4 V go? Then add the capacitor: it fills at the top and feeds the lamp in between." },
]);
