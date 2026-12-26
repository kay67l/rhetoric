// Technical drawing: a solid in a glass box
title("Why the three views line up", "Turn the solid. Each wall of the glass box shows what you see through it.");
view3d({ size: 4.4, axes: false, grid: false, camera: [7, -9.5, 7], center: [0, 0.4, -0.2] });

const shape = choice("Solid", ["L-block", "Step", "Wedge"]);
const open = slider("Unfold the box", { min: 0, max: 1, value: 0, step: 0.01 });
const lines = toggle("Projection lines", true);

// each solid: its corners and edges [a, b]; x across, y away from you, z up
const slab = (p) => { const n = p.length; const c = [...p.map(([x, z]) => [x, -1, z]), ...p.map(([x, z]) => [x, 1, z])]; return { c, e: p.flatMap((_, i) => [[i, (i + 1) % n], [i + n, ((i + 1) % n) + n], [i, i + n]]), p }; };
const solids = {
  "L-block": slab([[-1.5, -1], [1.5, -1], [1.5, -0.2], [-0.5, -0.2], [-0.5, 1], [-1.5, 1]]),
  Step: slab([[-1.5, -1], [1.5, -1], [1.5, -0.33], [0.5, -0.33], [0.5, 0.33], [-0.5, 0.33], [-0.5, 1], [-1.5, 1]]),
  Wedge: slab([[-1.5, -1], [1.5, -1], [-1.5, 1]]),
};
const s = solids[shape.value];
for (const y of [-1, 1]) polygon(s.p.map(([x, z]) => [x, y, z]), { color: "yellow", opacity: 0.9 });
s.p.forEach(([x, z], i) => { const [u, w] = s.p[(i + 1) % s.p.length]; polygon([[x, -1, z], [u, -1, w], [u, 1, w], [x, 1, z]], { color: "yellow", opacity: 0.9 }); });

// the walls (third angle: you look through the glass). The top swings up, the side swings round.
const F = -2.2, T = 2, R = 2.6;
const front = ([x, y, z]) => [x, F, z];
const top = ([x, y, z]) => { const w = (open * PI) / 2; const r = y - F; return [x, F + r * cos(w), T + r * sin(w)]; };
const side = ([x, y, z]) => { const w = (open * PI) / 2; const r = y - F; return [R + r * sin(w), F + r * cos(w), z]; };
const wall = (f, pts, color, text) => { polygon(() => pts.map(f), { color, opacity: 0.12 }); label(text, () => f(pts[3]), { color, dy: -12 }); };
wall(front, [[-2.6, 0, -2], [2.6, 0, -2], [2.6, 0, 2], [-2.6, 0, 2]], "blue", "front");
wall(top, [[-2.6, F, 0], [2.6, F, 0], [2.6, 2.2, 0], [-2.6, 2.2, 0]], "green", "top");
wall(side, [[0, F, -2], [0, 2.2, -2], [0, 2.2, 2], [0, F, 2]], "red", "right side");
for (const [f, color] of [[front, "blue"], [top, "green"], [side, "red"]]) for (const [a, b] of s.e) {
  // an edge that points straight at the wall is only a dot there
  if (len(sub(f(s.c[a]), f(s.c[b]))) > 0.01) line(() => [f(s.c[a]), f(s.c[b])], { color, width: 1.2 });
}
const corner = s.c[2];
point(corner, { color: "ink" });
for (const f of [front, top, side]) {
  point(() => f(corner), { color: "ink", size: 0.8 });
  line(() => (lines.value ? [corner, f(corner)] : [corner, corner]), { color: "ink", dashed: true, width: 0.5 });
}
steps([
  { say: "Look straight through the **front** wall and trace what you see on the glass. Do the same through the **top** and the **right side**. Follow the black corner to all three walls." },
  { say: "Now unfold the box with the slider, until all three walls lie flat like a sheet of paper." },
  { say: "The top view sits right above the front view, and the side view right beside it. They line up because the walls were joined at the edges: **same corner, same width, same height**." },
  { say: "Pick another solid. Sketch its three views before you look at the walls. Which edge of the L-block would be dashed if you looked from the left?" },
]);
