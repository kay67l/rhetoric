// ad - bc, cut out of a big box
title("The formula, cut out of a big box");
view2d({ x: [-1.2, 7.4], y: [-0.9, 4] });

const [a, b, c, d] = [3, 1, 1, 2];
const shape = polygon([[0, 0], [a, c], [a + b, c + d], [b, d]], { color: "yellow" });
const u = vector([a, c], { color: "green", label: "$(a, c)$" });
const v = vector([b, d], { color: "red", label: "$(b, d)$" });
const frame = polygon([[0, 0], [a + b, 0], [a + b, c + d], [0, c + d]], { color: "white", opacity: 0.06 });
const t1 = polygon([[0, 0], [a, 0], [a, c]], { color: "green", opacity: 0.45 });
const t2 = polygon([[b, d], [b, c + d], [a + b, c + d]], { color: "green", opacity: 0.45 });
const t3 = polygon([[0, 0], [b, d], [0, d]], { color: "red", opacity: 0.45 });
const t4 = polygon([[a, c], [a + b, c], [a + b, c + d]], { color: "red", opacity: 0.45 });
const r1 = polygon([[a, 0], [a + b, 0], [a + b, c], [a, c]], { color: "purple", opacity: 0.6 });
const r2 = polygon([[0, d], [b, d], [b, c + d], [0, c + d]], { color: "purple", opacity: 0.6 });
const w = [
  write("$(a+b)(c+d)$", { at: "right" }),
  write("$-\\;\\textcolor{green}{ac}$", { at: "right" }),
  write("$-\\;\\textcolor{red}{bd}$", { at: "right" }),
  write("$-\\;\\textcolor{purple}{2bc}$", { at: "right" }),
  write("$= ad - bc$", { at: "right", color: "yellow", size: 1.3 }),
];

steps([
  { say: "Two arrows, any two you like. We want the yellow area.", show: [u, v, shape] },
  { say: "Put a straight box around it. That one is easy: width times height.", show: [frame, w[0]] },
  { say: "Too much, so cut away. The two green corners make one box together: $a$ wide, $c$ high.", show: [t1, t2, w[1]], flash: [t1, t2] },
  { say: "The red corners do the same: $b$ times $d$.", show: [t3, t4, w[2]], flash: [t3, t4] },
  { say: "And two small purple boxes, $b$ times $c$ each.", show: [r1, r2, w[3]], flash: [r1, r2] },
  { say: "Work it out, and almost everything falls away. What is left is $ad - bc$.", hide: [t1, t2, t3, t4, r1, r2, frame], show: w[4], flash: [shape, w[4]] },
  { say: "This number has a name: the **determinant**. Here it is $3 \\cdot 2 - 1 \\cdot 1 = 5$.", flash: shape },
]);
