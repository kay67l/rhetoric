import { useEffect, useState } from "react";
import { Box } from "lucide-react";
import { readJson, type SimFile } from "../api";
import { READY, readyPicture } from "../sim/ready";
import { SIM_DIR } from "../sims";

/** Little pictures of the agent's simulations, taken while they play. */
export const PICTURES = `${SIM_DIR}/pictures.json`;

export function ReadyCard({ id, onOpen }: { id: string; onOpen: () => void }) {
  const r = READY.find((x) => x.id === id)!;
  return (
    <button className="card sim-card" onClick={onOpen}>
      <span className="sim-pic" style={{ backgroundImage: `url("${readyPicture(id)}")` }} />
      <b>{r.title}</b>
      <small>{r.about}</small>
    </button>
  );
}

export function SimCards({ sims, onMine }: { sims: SimFile[]; onMine: (file: string) => void }) {
  const [pics, setPics] = useState<Record<string, string>>({});
  const key = sims.map((s) => `${s.file}@${s.saved}`).join();
  useEffect(() => {
    const look = () => void readJson<Record<string, string>>(PICTURES, {}).then(setPics);
    look();
    window.addEventListener("rhetoric-sim-picture", look);
    return () => window.removeEventListener("rhetoric-sim-picture", look);
  }, [key]);
  return (
    <div className="sim-cards">
      {sims.map((s) => (
        <button key={s.file} className="card sim-card" onClick={() => onMine(s.file)}>
          <span className="sim-pic" style={/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(pics[s.file] ?? "") ? { backgroundImage: `url("${pics[s.file]}")` } : undefined}>{!pics[s.file] && <Box size={26} />}</span>
          <b>{s.title}</b>
          <small>{new Date(s.saved).toLocaleDateString()}</small>
        </button>
      ))}
    </div>
  );
}
