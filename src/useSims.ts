import { useEffect, useRef, useState } from "react";
import { api, type SimFile } from "./api";

/** The simulations on disk while `on`, the newest first. `onNew` hears about each one the agent saves. */
export function useSims(vaultPath: string | null, on: boolean, onNew: (s: SimFile) => void): SimFile[] {
  const [sims, setSims] = useState<SimFile[]>([]);
  const newest = useRef<number | null>(null);
  const hear = useRef(onNew);
  hear.current = onNew;
  useEffect(() => {
    newest.current = null; // another vault, other simulations
    setSims([]);
  }, [vaultPath]);
  useEffect(() => {
    if (!on || !vaultPath) return;
    let alive = true;
    const look = () =>
      api.listSims().then(
        (l) => {
          if (!alive) return;
          setSims((old) => (JSON.stringify(old) === JSON.stringify(l) ? old : l));
          const top = l[0];
          if (newest.current !== null && top && top.saved > newest.current) hear.current(top);
          newest.current = Math.max(newest.current ?? 0, top?.saved ?? 0);
        },
        () => undefined,
      );
    void look();
    const id = window.setInterval(look, 700);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [on, vaultPath]);
  return sims;
}
