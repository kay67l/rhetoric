import { useEffect, useRef, useState } from "react";
import { api, type SimFile } from "../api";
import { SIM_DIR, writeResult } from "../sims";
import SimFrame from "./SimFrame";

/** Runs a simulation once without showing it, so that the agent can read in result.md
 *  whether it works. Used for the ones it builds for a page of a tutorial. */
export default function SimTryout({ sim, onDone }: { sim: SimFile; onDone: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let alive = true;
    api.readText(`${SIM_DIR}/${sim.file}`).then((t) => alive && setCode(t), () => alive && done.current());
    const id = window.setTimeout(() => done.current(), 12_000);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [sim.file, sim.saved]);
  if (code === null) return null;
  return (
    <div className="sim-tryout" aria-hidden="true">
      <SimFrame code={code} name={sim.title} again={`${sim.file}@${sim.saved}`} film="dark" check onNews={(n) => (n.type === "error" || n.type === "broken" || n.type === "report") && void writeResult(sim.file, n)} />
    </div>
  );
}
