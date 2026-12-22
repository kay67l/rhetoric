import { useState } from "react";

const load = (name: string) => Number(localStorage.getItem(`rhetoric.width.${name}`)) || null;

/** The width of a pane that the reader can drag, remembered between sessions. */
export function useWidth(name: string) {
  const [width, setWidth] = useState(() => load(name));
  return [
    width,
    (w: number | null) => {
      setWidth(w);
      if (w) localStorage.setItem(`rhetoric.width.${name}`, String(Math.round(w)));
      else localStorage.removeItem(`rhetoric.width.${name}`);
    },
  ] as const;
}

/** A line between two panes: drag to resize, double-click to reset.
 *  `side` says on which side of the pane the line sits. */
export default function Edge({ side, min, max, onWidth }: { side: "left" | "right"; min: number; max: () => number; onWidth: (w: number | null) => void }) {
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const line = e.currentTarget;
    const pane = line.parentElement!;
    const from = e.clientX;
    const start = pane.getBoundingClientRect().width;
    e.preventDefault();
    line.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    const move = (m: PointerEvent) => onWidth(Math.min(max(), Math.max(min, start + (side === "left" ? from - m.clientX : m.clientX - from))));
    const up = () => {
      document.body.classList.remove("resizing");
      line.removeEventListener("pointermove", move);
    };
    line.addEventListener("pointermove", move);
    line.addEventListener("lostpointercapture", up, { once: true });
  };
  return <div className={`edge edge-${side}`} title="Drag to resize. Double-click to reset." onPointerDown={down} onDoubleClick={() => onWidth(null)} />;
}
