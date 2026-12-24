/** Decoration that never ends (Bit, the turning brain, blinking cursors) costs
 *  the processor all day. It rests when the window isn't in front, or when
 *  nobody has touched the mouse or keyboard for a while, and wakes at once. */
const AFTER = 30_000;

let asleep = false;
let timer = 0;

/** True while decoration should stand still. */
export const resting = () => asleep || document.hidden;

function set(on: boolean) {
  if (on === asleep) return;
  asleep = on;
  document.documentElement.toggleAttribute("data-resting", on);
}

function wake() {
  set(false);
  window.clearTimeout(timer);
  timer = window.setTimeout(() => set(true), AFTER);
}

export function installRest() {
  for (const e of ["pointermove", "pointerdown", "keydown", "wheel", "focus"]) window.addEventListener(e, wake, { capture: true, passive: true });
  window.addEventListener("blur", () => set(true));
  wake();
}
