// The puzzle: two stretches, one can be undone
title("Two ways to stretch a picture");
view2d({ x: [-3, 9], y: [-1.6, 6.6] });

const A = [[3, 1], [0, 2]], B = [[2, 1], [4, 2]];
let a = 0, b = 0;                                  // how far each stretch has gone, 0 to 1
const go = (M, p, k) => lerp(p, mul(M, p), k);
const house = [[0, 0], [1, 0], [1, 1], [0.5, 1.6], [0, 1]];
const M = () => (b > 0 ? B : A), k = () => (b > 0 ? b : a);
const grid = space(M, { amount: k, color: "grey", opacity: 0.45, size: 7 });
const pic = polygon(() => house.map((p) => go(M(), p, k())), { color: "yellow", opacity: 0.55 });
const one = write("bigger, and it leans", { at: "top right", color: "green" });
const two = write("flat", { at: "top right", color: "red" });

steps([
  { say: "Here is a small picture, on a sheet of squared paper.", show: [grid, pic] },
  { say: "A drawing program stretches the whole sheet. The house gets bigger, and it leans over.", secs: 3.5, draw: (p) => (a = p), show: one },
  { say: "You can undo that: push everything back, and the house is there again.", secs: 2.5, draw: (p) => (a = 1 - p), hide: one },
  { say: "Now another stretch. Watch the house closely.", secs: 4, draw: (p) => (b = p), show: two },
  { say: "It became a line. Many points landed on the same spot, so nothing can bring the house back.", flash: pic, center: [2.5, 5], zoom: 1.5 },
  { say: "Both were just four numbers in a box.", ask: "Is there one number that tells you which stretch can be undone?", center: [3, 2.5], zoom: 1 },
]);
