import { useEffect, useRef, useState } from "react";
import { filmLook, lookNow, simPage } from "../sim/page";
import type { SimNews } from "../sims";

interface Props {
  code: string;
  name: string;
  again: string;
  onNews: (n: SimNews) => void;
  /** In a tutorial: it plays by itself. "dark" gives it a dark stage, whatever the theme. */
  film?: "dark" | "app";
  /** Someone reads the steps aloud: wait for them. Answer a "step" with `spoken`. */
  voice?: boolean;
  /** Only run to find the mistakes in it. */
  check?: boolean;
  /** Gets a function to say that a step was read aloud, or to stop. */
  hold?: (send: (m: object) => void) => void;
}

/** One simulation, running in a page of its own that can't reach the app or the internet. */
export default function SimFrame({ code, name, again, onNews, film, voice, check, hold }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const look = () => (film === "dark" ? filmLook() : lookNow());
  const [page, setPage] = useState("");
  const heard = useRef(onNews);
  heard.current = onNews;

  // the same script saved again starts afresh too
  useEffect(() => setPage(simPage(code, look(), name, { film: !!film, check })), [code, name, again, film]); // eslint-disable-line react-hooks/exhaustive-deps
  const speaking = useRef(voice);
  speaking.current = voice;
  useEffect(() => ref.current?.contentWindow?.postMessage({ toSim: 1, type: "voice", on: !!voice }, "*"), [voice]);

  useEffect(() => {
    const send = (m: object) => ref.current?.contentWindow?.postMessage({ toSim: 1, ...m }, "*");
    const hear = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow || (e.data as { rhetoricSim?: number })?.rhetoricSim !== 1) return;
      const n = e.data as SimNews;
      if (!["ready", "report", "error", "broken", "picture", "step", "end"].includes(n.type)) return;
      if (n.type === "ready" && speaking.current) send({ type: "voice", on: true });
      if (n.type === "report") send({ type: "picture" });
      heard.current(n);
    };
    const rest = () => send({ type: "rest", on: document.hidden });
    // a new theme or accent colour
    const mo = new MutationObserver(() => film !== "dark" && send({ type: "look", look: lookNow() }));
    hold?.(send);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-look"] });
    window.addEventListener("message", hear);
    document.addEventListener("visibilitychange", rest);
    return () => {
      mo.disconnect();
      window.removeEventListener("message", hear);
      document.removeEventListener("visibilitychange", rest);
    };
  }, [film]); // eslint-disable-line react-hooks/exhaustive-deps

  return <iframe ref={ref} className="sim-frame" title={name} sandbox="allow-scripts" srcDoc={page} />;
}
