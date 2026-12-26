import { api } from "../api";
import { READY, readyScript } from "../sim/ready";
import { SIM_DIR, type SimWish } from "../sims";

/** Preview only: pretend the agent builds a simulation. */
export async function playDemoSim(file: string, w: SimWish) {
  await new Promise((r) => setTimeout(r, 4000));
  if (w.change) {
    const old = await api.readText(`${SIM_DIR}/${file}`);
    return api.writeText(`${SIM_DIR}/${file}`, `${old}\n// changed: ${w.topic}\n`);
  }
  const words = w.topic.toLowerCase().split(/\W+/).filter((x) => x.length > 3);
  const best = READY.map((r) => ({ r, n: words.filter((x) => `${r.title} ${r.about} ${r.subject}`.toLowerCase().includes(x)).length })).sort((a, b) => b.n - a.n)[0];
  await api.writeText(`${SIM_DIR}/${file}`, await readyScript(best.n ? best.r.id : "matrix-times-vector"));
}
