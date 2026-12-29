/** The start-up logo: drawn in index.html, played and put away from here.
 *  It draws itself once the app is there, then glides to its place in the sidebar. */

const el = () => document.getElementById("splash");
let drawn = 0; // when the drawing started

/** The app has rendered for the first time: start drawing. */
export function playSplash() {
  const s = el();
  if (!s || drawn) return;
  drawn = performance.now();
  s.classList.add("draw");
  const skip = () => void leave();
  s.addEventListener("pointerdown", skip, { once: true });
  window.addEventListener("keydown", skip, { once: true });
  window.setTimeout(skip, 8000); // never in the way for long
}

const LENGTH = 1450;

/** What is behind the logo is ready to be seen. */
export function endSplash() {
  if (!el()) return;
  playSplash();
  window.setTimeout(() => void leave(), Math.max(0, LENGTH - (performance.now() - drawn)));
}

const FLIGHT = 580;
let leaving = false;
function leave() {
  const s = el();
  if (!s || leaving) return;
  leaving = true;
  const svg = s.querySelector("svg")!;
  const home = [...document.querySelectorAll<SVGElement>("#root .logo-mark")].map((x) => x.getBoundingClientRect()).find((r) => r.width > 0 && r.left >= 0);
  const from = svg.getBoundingClientRect();
  // To the logo in the sidebar, or towards the reader when there is none.
  const to = home
    ? `translate(${home.left + home.width / 2 - from.left - from.width / 2}px, ${home.top + home.height / 2 - from.top - from.height / 2}px) scale(${home.width / from.width})`
    : "scale(1.3)";
  s.classList.add("away");
  svg.animate([{ transform: "none", opacity: 1 }, { transform: to, opacity: home ? 1 : 0 }], { duration: FLIGHT, easing: "cubic-bezier(.55, .02, .16, 1)", fill: "forwards" });
  document.documentElement.classList.add("arriving");
  window.setTimeout(() => {
    document.documentElement.classList.remove("splashing");
    s.remove();
    gone = true;
    arrive();
  }, FLIGHT);
  window.setTimeout(() => document.documentElement.classList.remove("arriving"), 1400);
}

let gone = false;
let held = false; // the meditation comes first
let there = false;
function arrive() {
  if (held || !gone || there) return;
  there = true;
  window.dispatchEvent(new Event("rhetoric-arrived"));
}
/** Keep the check-in, Bit and the rest waiting until this is let go. */
export function holdArrival(on: boolean) {
  held = on;
  arrive();
}

/** Run once the start-up logo is gone (at once if there is none), and the meditation is over. */
export function whenArrived(f: () => void) {
  if (!el() && !held) {
    f();
    return () => undefined;
  }
  window.addEventListener("rhetoric-arrived", f, { once: true });
  return () => window.removeEventListener("rhetoric-arrived", f);
}
