// The determinant is a volume
title("The determinant is a volume", "Drag the tips of the three arrows. Hold Shift to move a tip up or down.");
view3d({ size: 3 });

const u = vector([2, 0, 0], { color: "red", label: "$\\mathbf{u}$", drag: true });
const v = vector([0.5, 2, 0], { color: "green", label: "$\\mathbf{v}$", drag: true });
const w = vector([0.5, 0.5, 1.5], { color: "blue", label: "$\\mathbf{w}$", drag: true });
parallelepiped(u, v, w, { color: "yellow", opacity: 0.25 });

const M = () => transpose([u.value, v.value, w.value]);  // the arrows are the columns
formula(() => `$$\\det ${tex(M())} = ${tex(det(M()))}$$`);
readout("Volume of the box", () => Math.abs(det(M())));
readout("Order of the arrows", () => (Math.abs(det(M())) < 1e-6 ? "flat: no volume" : det(M()) > 0 ? "right-handed (+)" : "left-handed (−)"));
steps([
  { say: "Three arrows make a slanted box. The determinant of the matrix with these columns is its **volume**." },
  { say: "Drag $\\mathbf{w}$ down until it lies in the plane of $\\mathbf{u}$ and $\\mathbf{v}$. What must the determinant be then, and why does such a matrix have no inverse?" },
  { say: "It is 0: the box is flat. Everything in space has been squashed onto a plane, and nothing can tell which point came from where." },
  { say: "Now pull $\\mathbf{w}$ through to the other side. The volume comes back with a minus sign: the arrows have changed hands, like a glove turned inside out." },
]);
