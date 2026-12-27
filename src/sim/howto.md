# How to build a live simulation in Rhetoric

Save **one JavaScript file** in this folder, for example `spring.js`. Rhetoric runs it the moment you save it, in a window beside the user. Save it again to change it.

- Use only the commands below. They are already there: no `import`, no HTML, no canvas, no libraries to load, no internet.
- After saving, read `result.md` in this folder. It says `OK`, or which line went wrong, and it lists the numbers on the user's screen. Fix the file until it says `OK`, then check those numbers against the theory.
- **3D when the idea lives in space**: vectors with three numbers, 3×3 matrices, planes, surfaces, solids, fields, forces and torques. Then use `view3d`, give every point three numbers, and move the camera at least once. 2D when the idea is flat (a graph, the unit circle, a circuit diagram).
- **The picture must do what the words say.** If a step says "the grey arrow turns", `draw` in that step must move the grey arrow. Rhetoric plays every step and tells you in `result.md` where words and picture don't match.

## Rules that make it work

1. Start with `title("…", "one short question or what to watch")`, then `view3d({...})` or `view2d({...})`, then draw.
2. In 3D, **z is up**. A point is a list: `[x, y, z]`, or `[x, y]` for z = 0 and for 2D.
3. **Anything may be a function.** It is asked again for every picture, so this follows a slider and the time by itself: `vector(() => [k * 2, 0, 1])`. **A plain value never moves**: `vector([k * 2, 0, 1])` reads `k` once and stands still from then on.
4. A slider works as a number: `const k = slider("Stiffness", {min: 1, max: 20, value: 5, unit: "N/m"})`, then `k * 2`. A toggle or choice: `on.value`, `how.value === "Series"`.
5. Moving things: `every((t, dt) => { … })` runs for every picture; `t` is in seconds.
6. Text may hold LaTeX between dollar signs. In JavaScript strings write two backslashes: `"$\\theta$"`.
7. Colours: `blue yellow green red purple orange teal cyan pink grey white`, or `"#ff8800"`. Every drawing command takes `{color, label, opacity}` last.
8. Use real units and real formulas. Let `body`, `solve`, `world` and `circuit` do the physics instead of guessing the motion.

## The view

| Command | What it does |
|---|---|
| `view3d({size: 5, axes: true, grid: true, center: [0,0,0], camera: [8,-10,6], names: ["x","y","z"]})` | 3D; `size` is how far to see from the middle |
| `view2d({x: [-5,5], y: [-3,3], axes: true, equal: true, names: ["x","y"]})` | flat; `equal: false` for graphs with different scales |
| `title(text, about)`, `say(text)` | words at the top; `say` changes the line below the title |
| `every((t, dt) => …)`, `pause()`, `play()`, `slow(100)` | run each moment; stop; run; show it 100 times slower |

## Drawing

| Command | What it does |
|---|---|
| `vector(v, {from: [0,0,0], label, width, drag: true, front: true})` | an arrow. `from` may be another vector (starts at its tip) or a body. `drag` lets the user move the tip; read it with `v.value` |
| `point(p, {label, drag: true, size})` | a dot. `drag: (p) => [p[0], 0]` keeps it on a path. Read or set `.value` |
| `line([p, q, …], {width, dashed})` | straight lines |
| `curve(u => [x, y, z], {from: 0, to: 6.28})` | a curve from a formula; `(u, t) =>` moves with time |
| `graph(x => sin(x), {from, to})`, `area(x => x*x, {from: 0, to: 2})` | y against x; the area under it |
| `surface((x, y) => x*y, {x: [-3,3], y: [-3,3]})` | z = f(x, y), coloured by height; `(x, y, t) =>` moves |
| `plane({normal: [0,0,1], through: [0,0,0], size})`, `plane(u, v)` | a plane |
| `polygon([p, q, r])`, `parallelogram(u, v, {from})`, `parallelepiped(u, v, w)` | flat and solid shapes from points or vectors |
| `box(centre, [a, b, c], {rotate: [0,0,30]})`, `ball(centre, r)`, `cylinder(a, b, r)`, `cone(a, tip, r)` | solids; `rotate` in degrees |
| `spring(a, b, {turns, radius})`, `circle(centre, r, {normal})`, `angle(corner, a, b)` | a coil; a ring; the angle between two directions, with its size |
| `space(M, {amount: () => p, carry: [i, j, box], color})` | the grid of space moved by matrix M (2×2 flat, 3×3 in space); `amount` from 0 (before) to 1 (after). **`carry` lists the arrows, points and shapes that stand in this space**: draw them where they are before, and the matrix takes them along. What is not in the list stays where it is |
| `field((x, y, z) => [Fx, Fy, Fz], {n: 7})` | many small arrows |
| `flow([p, q, …], speed)`, `trail(thing, {seconds: 6})` | beads moving along a path; the path something leaves |
| `ground({height: 0})`, `label(text, at)` | a floor; words anywhere in the drawing |
| `write("$F = ma$", {at: "top right", size: 1.2})` | words or a formula on the picture that stay there when the camera moves. `at`: `top left`, `top`, `top right`, `left`, `middle`, `right`, `bottom left`, `bottom`, `bottom right`. May be a function: ``write(() => `$x = ${fmt(x)}$`)`` |
| `group(a, b, …)` | show and hide together |

Everything drawn has `.show()`, `.hide()` and `.value` (where it is).

## Controls and numbers

| Command | What it does |
|---|---|
| `slider("Speed", {min: 0, max: 20, value: 5, step: 0.5, unit: "m/s"})` | |
| `toggle("Air drag", false)`, `choice("Where", ["Earth", "Moon"])`, `button("Kick", () => …)` | |
| `matrix("$A$", [[1, 2], [0, 1]])` | a matrix the user can type in; `.value`. A plain list makes a column |
| `readout("Height", () => b.pos[2], "m")` | a number that stays up to date. Always show the important ones |
| `plot("Energy", {lines: {Kinetic: () => …, Potential: () => …}, seconds: 6})` | graphs against time |
| `` formula(() => `$$A\\mathbf{v} = ${tex(mul(A, v))}$$`) `` | a line of maths that follows |

## Steps: the explanation

Each step says one or two short sentences **and changes the picture**. What it shows is drawn in front of the reader, like chalk on a board.

```js
let amount = 0;                                   // something a step will move
const start = vector([2, 1], { color: "blue" });
const after = vector(() => [2 + amount, 1], { color: "yellow" });
const rule = write("$\\textcolor{yellow}{\\mathbf{b}} = \\textcolor{blue}{\\mathbf{a}} + 2$");
steps([
  { say: "Here is one arrow.", show: start },
  { say: "Now slide its tip to the right.", show: after, secs: 3, draw: (p) => (amount = 2 * p) },
  { say: "Look only at the blue one.", flash: start, center: [2, 1], zoom: 2 },
  { say: "Let it go on.", ask: "Where does the tip end up?" },
  { say: () => `It ends at ${fmt(2 + amount)}.`, show: rule, center: [0, 0], zoom: 1 },
]);
```

| In a step | What it does |
|---|---|
| `say` | the words under the picture, at most 30. A string, or a function for live numbers |
| `show`, `hide` | things to draw now, or to take away: one, or a list. A thing named in a later `show` stays hidden until then |
| `draw: (p) => …`, `secs: 3` | moves something: `p` runs from 0 to 1 in that many seconds. Put the value in a `let` that your drawing functions read |
| `flash` | things that light up for a moment, to say "this one" |
| `center: [x, y, z]`, `zoom: 2`, `camera: [8, -10, 6]` | moves the camera there; it stays until another step moves it. `camera` only in 3D: a place, or `"top"`, `"front"`, `"side"`, `"start"` |
| `ask` | a question. The film stops until the reader has thought and goes on, so answer it in the next step |

In a formula, `\\textcolor{blue}{…}` is the same blue as `{color: "blue"}` in the drawing. Give a symbol the colour of the thing it stands for.

## Mechanics (metres, kilograms, seconds)

| Command | What it does |
|---|---|
| `body({at, vel, mass, radius, force: (b, t) => [Fx, Fy, Fz], floor: 0, bounce: 0.6, trail: true, color, label})` | moves by its forces. Give weight yourself: `[0, 0, -9.81 * b.mass]`. Read `.pos .vel .acc .speed .energy (kinetic) .momentum .landed .resting .time`. `shape: "box", size: [1,1,1]` for a block |
| `forces(b, {Weight: () => [0,0,-m*9.81], Normal: () => […]})` | arrows for all the forces on a body |
| `collide([a, b], {bounce: 1})` | bodies hit each other; 1 keeps the energy, 0 makes them stick |
| `world({gravity: 9.81, friction: 0.4, bounce: 0.2})` | `.floor()`, `.box(at, size, {mass, fixed, rotate})`, `.ball(at, r, {mass, vel})`: solid things that tumble; `.push([x,y,z])` |
| `solve({x: 1, v: 0}, (s, t) => ({x: s.v, v: -4 * s.x}))` | any equation of change; read `s.x`, `s.v` |
| `pendulum({length: 2, angle: 30, damping: 0})`, `pulley(centre, r)` | `.angle .speed .period`; a wheel for a rope |

## Circuits

Parts go between two points and **join only where their points are exactly the same**. Currents and voltages are worked out for you.

```js
const c = circuit();
const V = slider("Battery", { min: 1, max: 12, value: 9, unit: "V" });
const bat = c.battery([-3, 2], [-3, -2], { volts: V });     // the first point is the plus end
const r = c.resistor([-3, 2], [3, 2], { ohms: 10 });
const l = c.lamp([3, 2], [3, -2], { ohms: 5 });
c.wire([3, -2], [-3, -2]);
readout("Current", () => bat.amps, "A");
```

Also `c.ac(a, b, {volts, hz})` (volts is the peak), `c.capacitor(a, b, {farads, start: 0})`, `c.inductor(a, b, {henries})`, `c.diode(from, to)`, `c.switch(a, b, {closed: toggle("Closed", true)})`, `c.current(a, b, {amps})`, `c.ammeter(a, b)` in the line, `c.voltmeter(a, b)` across a part, `c.wire(a, b, c, …)`. Each part has `.amps .volts .watts`, and `.rmsAmps .rmsVolts` for AC. A part works in `show`, `hide` and `flash` of a step like any other thing. While it is not on the screen it is not in the circuit either: nothing flows until the loop is closed, and a second lamp that comes in changes the current by itself. The beads show the current by themselves. For 50 Hz add `slow(100)`.

## Maths

`add sub scale dot cross len unit lerp mul det inverse transpose eigen rotation(degrees, axis) rad deg clamp fmt tex`, and `sin cos tan asin acos atan2 sqrt abs exp log pow min max floor round hypot PI`. `mul(A, v)` works for matrices and vectors. `eigen(A)` gives `[{value, vector}, …]`. For anything else, `THREE` is there: `add3d(new THREE.Mesh(…))`.

