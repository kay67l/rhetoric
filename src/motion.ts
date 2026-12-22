/** Small movements shared by the whole app. Everything here is decoration:
 *  with animations off (Settings, or the system's "reduce motion") nothing runs.
 *  The rest is CSS, in motion.css. */

export const still = () => document.documentElement.hasAttribute("data-still") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const GROUPS = ".sidebar, .tabs, .segmented";
const ITEM = ".nav-item, .tabs > button, .segmented > button";
const ACTIVE = ":scope .nav-item.active, :scope > button.on";

/** The highlight slides from the old item to the new one in the sidebar, tabs and switches. */
function glide(e: MouseEvent) {
  const item = (e.target as Element).closest?.(ITEM);
  const group = item?.closest<HTMLElement>(GROUPS);
  if (!item || !group || still()) return;
  const before = [...group.querySelectorAll<HTMLElement>(ACTIVE)];
  const rects = before.map((b) => b.getBoundingClientRect());
  const looks = before.map((b) => {
    const c = getComputedStyle(b);
    return { background: c.background, borderRadius: c.borderRadius, borderLeft: c.borderLeft, borderBottom: c.borderBottom, boxShadow: c.boxShadow };
  });
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!group.isConnected) return;
      const after = [...group.querySelectorAll<HTMLElement>(ACTIVE)].find((x) => !before.includes(x));
      const i = before.findIndex((b) => !b.matches(".active, .on"));
      if (!after || i < 0) return;
      const g = group.getBoundingClientRect();
      const to = after.getBoundingClientRect();
      const from = rects[i];
      const ghost = document.createElement("i");
      Object.assign(ghost.style, looks[i], {
        position: "absolute",
        zIndex: "-1",
        pointerEvents: "none",
        boxSizing: "border-box",
        left: `${to.left - g.left + group.scrollLeft - group.clientLeft}px`,
        top: `${to.top - g.top + group.scrollTop - group.clientTop}px`,
        width: `${to.width}px`,
        height: `${to.height}px`,
        transformOrigin: "0 0",
      });
      group.append(ghost);
      const run = ghost.animate(
        [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transform: "none" }],
        { duration: 260, easing: "cubic-bezier(.3, .8, .25, 1)" },
      );
      run.onfinish = run.oncancel = () => ghost.remove();
    }),
  );
}

export function installMotion() {
  document.addEventListener("click", glide, true);
}
