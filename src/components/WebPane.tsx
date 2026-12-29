import { useEffect, useRef } from "react";
import { api } from "../api";

/** Shows a real web page (Gemini) inside this box. Gemini refuses iframes, so
 *  the desktop app lays a second native browser view exactly over the box. */
export default function WebPane({ label, url, hidden }: { label: string; url: string; hidden?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const desktop = "__TAURI_INTERNALS__" in window && !import.meta.env.VITE_DEMO;

  useEffect(() => {
    const el = box.current;
    if (!el || !desktop) return;
    if (hidden) {
      void api.embedHide();
      return;
    }
    const rect = () => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    let made = false;
    const place = () => {
      const r = rect();
      if (r.w < 2 || r.h < 2 || document.querySelector(".calm")) {
        made = false; // put it back afterwards
        return void api.embedHide();
      }
      if (!made) {
        made = true;
        void api.embedWeb(label, url, r).catch(() => (made = false));
      } else void api.embedBounds(label, r);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    window.addEventListener("rhetoric-uncovered", place);
    // panels slide and scroll: re-check position for a moment after mount
    const t = window.setInterval(place, 400);
    window.setTimeout(() => window.clearInterval(t), 3000);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("rhetoric-uncovered", place);
      window.clearInterval(t);
      void api.embedHide();
    };
  }, [label, url, hidden, desktop]);

  return (
    <div ref={box} className="web-pane">
      {!desktop && <div className="agent-idle"><p>Gemini appears here in the desktop app. The browser preview can't show it.</p></div>}
    </div>
  );
}
