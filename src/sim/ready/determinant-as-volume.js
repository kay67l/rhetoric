// The determinant is a volume
title("The determinant is a volume", "Drag the tips of the three arrows. Hold Shift to move a tip up or down.");
view3d({ size: 3 });

const u = vector([2, 0, 0], { color: "red", label: "$\\mathbf{u}$", drag: true });
const v = vector([0.5, 2, 0], { color: "green", label: "$\\mathbf{v}$", drag: true });
const w = vector([0.5, 0.5, 1.5], { color: "blue", label: "$\\mathbf{w}$", drag: true });
const box3 = parallelepiped(u, v, w, { color: "yellow", opacity: 0.25 });

const M = () => transpose([u.value, v.value, w.value]);  // the arrows are the columns
formula(() => `$$\\det ${tex(M())} = ${tex(det(M()))}$$`);
readout("Volume of the box", () => Math.abs(det(M())));
readout("Order of the arrows", () => (Math.abs(det(M())) < 1e-6 ? "flat: no volume" : det(M()) > 0 ? "right-handed (+)" : "left-handed (−)"));
const lift = (z) => (w.value = [0.5, 0.5, z]);
steps([
  { say: "Three arrows make a slanted box. The determinant of the matrix with these columns is its **volume**.", show: [u, v, w, box3], flash: box3 },
  { say: "Let the tip of the blue arrow sink. The box gets thinner, and the number smaller.", flash: w, secs: 4, draw: (p) => lift(1.5 - 1.2 * p), ask: "What is the determinant when it lies flat on the floor?" },
  { say: "**0**: the box is flat. Such a matrix squashes space onto a plane, and nothing can tell which point came from where.", secs: 3, draw: (p) => lift(0.3 - 0.3 * p), camera: [3, -9.5, 2.5] },
  { say: "Pull it through to the other side. The volume comes back with a minus sign, like a glove turned inside out.", secs: 4, draw: (p) => lift(-1.2 * p) },
  { say: "Now drag the tips yourself. Hold Shift to move one up or down.", secs: 2, draw: (p) => lift(-1.2 + 2.7 * p), camera: "start" },
]);
