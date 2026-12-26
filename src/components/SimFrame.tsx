import { useEffect, useRef, useState } from "react";
import { lookNow, simPage } from "../sim/page";
import type { SimNews } from "../sims";

/** One simulation, running in a page of its own that can't reach the app or the internet. */
export default function SimFrame({ code, name, again, onNews }: { code: string; name: string; again: string; onNews: (n: SimNews) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useState("");
  const heard = useRef(onNews);
  heard.current = onNews;

  // the same script saved again starts afresh too
  useEffect(() => setPage(simPage(code, lookNow(), name)), [code, name, again]);

  useEffect(() => {
    const send = (m: object) => ref.current?.contentWindow?.postMessage({ toSim: 1, ...m }, "*");
    const hear = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow || (e.data as { rhetoricSim?: number })?.rhetoricSim !== 1) return;
      const n = e.data as SimNews;
      if (!["ready", "report", "error", "broken", "picture"].includes(n.type)) return;
      if (n.type === "report") send({ type: "picture" });
      heard.current(n);
    };
    const rest = () => send({ type: "rest", on: document.hidden });
    // a new theme or accent colour
    const mo = new MutationObserver(() => send({ type: "look", look: lookNow() }));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-look"] });
    window.addEventListener("message", hear);
    document.addEventListener("visibilitychange", rest);
    return () => {
      mo.disconnect();
      window.removeEventListener("message", hear);
      document.removeEventListener("visibilitychange", rest);
    };
  }, []);

  return <iframe ref={ref} className="sim-frame" title={name} sandbox="allow-scripts" srcDoc={page} />;
}
