import { useEffect, useMemo, useState } from "react";
import { Check, ExternalLink, GraduationCap, Loader2, Plus, RefreshCw, Star, X } from "lucide-react";
import { readJson, writeJson } from "../api";
import { searchRepos, type RepoHit } from "../github";
import { hasGuide } from "../labGuide";
import { openLink } from "./Skills";

/** Tools and simulators Rhetoric suggests for Labs. You choose: Add or Not for me.
 *  A hand-picked list for engineering courses, plus a daily look on GitHub for
 *  popular, recently updated simulators. */

export interface Suggestion {
  id: string;
  title: string;
  about: string;
  url: string;
  tags: string[];
  external?: boolean; // desktop app or a site that can't be embedded
  install?: string; // how to install on Fedora
  repo?: string;
  stars?: number;
  fresh?: boolean; // found since the last check
}

export const CURATED: Suggestion[] = [
  { id: "falstad", title: "Falstad circuit simulator", about: "Draw any analog or digital circuit and watch current flow live. Great for DC, AC, op-amps and logic.", url: "https://www.falstad.com/circuit/circuitjs.html", tags: ["circuits", "electricity"] },
  { id: "circuitverse", title: "CircuitVerse", about: "Build and simulate logic circuits: gates, flip-flops, adders, counters.", url: "https://circuitverse.org/simulator", tags: ["logic", "digital"], external: true },
  { id: "desmos", title: "Desmos graphing", about: "Fast graphing with sliders; good for functions and inequalities.", url: "https://www.desmos.com/calculator", tags: ["algebra", "graphs"] },
  { id: "desmos3d", title: "Desmos 3D", about: "Surfaces, planes and vectors in 3D.", url: "https://www.desmos.com/3d", tags: ["vectors", "3d"] },
  { id: "desmos-matrix", title: "Desmos matrix calculator", about: "Row operations, determinants and inverses step by step.", url: "https://www.desmos.com/matrix", tags: ["matrices", "algebra"] },
  { id: "geogebra-cas", title: "GeoGebra CAS", about: "Symbolic algebra: factorise, solve, expand, differentiate.", url: "https://www.geogebra.org/cas", tags: ["algebra"] },
  { id: "ophysics", title: "oPhysics", about: "Interactive mechanics simulations: projectiles, forces, moments, energy.", url: "https://ophysics.com/", tags: ["mechanics"] },
  { id: "phet-projectile", title: "Projectile motion (PhET)", about: "Launch objects, change angle, speed and drag.", url: "https://phet.colorado.edu/sims/html/projectile-motion/latest/projectile-motion_en.html", tags: ["mechanics"] },
  { id: "phet-vectors", title: "Vector addition (PhET)", about: "Add vectors by components and head-to-tail.", url: "https://phet.colorado.edu/sims/html/vector-addition/latest/vector-addition_en.html", tags: ["vectors", "mechanics"] },
  { id: "phet-energy", title: "Energy skate park (PhET)", about: "Kinetic and potential energy, friction and conservation.", url: "https://phet.colorado.edu/sims/html/energy-skate-park/latest/energy-skate-park_en.html", tags: ["mechanics", "energy"] },
  { id: "phet-greenhouse", title: "Greenhouse effect (PhET)", about: "How greenhouse gases trap heat. For environmental studies.", url: "https://phet.colorado.edu/sims/html/greenhouse-effect/latest/greenhouse-effect_en.html", tags: ["environment"] },
  { id: "tf-playground", title: "Neural network playground", about: "Train a small neural network in the browser and see what it learns.", url: "https://playground.tensorflow.org", tags: ["ai"] },
  { id: "teachable", title: "Teachable Machine", about: "Train an image or sound model with your webcam; see bias and data issues first-hand.", url: "https://teachablemachine.withgoogle.com", tags: ["ai", "responsible ai"], external: true },
  { id: "freecad", title: "FreeCAD (desktop)", about: "3D parametric CAD for parts and technical drawings.", url: "https://github.com/FreeCAD/FreeCAD", tags: ["drawing", "cad"], external: true, install: "sudo dnf install freecad", repo: "FreeCAD/FreeCAD" },
  { id: "librecad", title: "LibreCAD (desktop)", about: "2D drafting for orthographic and isometric drawings.", url: "https://github.com/LibreCAD/LibreCAD", tags: ["drawing", "cad"], external: true, install: "sudo dnf install librecad", repo: "LibreCAD/LibreCAD" },
  { id: "digital", title: "Digital (desktop)", about: "Logic circuit designer and simulator with timing diagrams, used in many courses.", url: "https://github.com/hneemann/Digital", tags: ["logic", "digital"], external: true, repo: "hneemann/Digital" },
  { id: "logisim", title: "Logisim-evolution (desktop)", about: "Classic logic circuit simulator for teaching computer engineering.", url: "https://github.com/logisim-evolution/logisim-evolution", tags: ["logic", "digital"], external: true, repo: "logisim-evolution/logisim-evolution" },
  { id: "kicad", title: "KiCad (desktop)", about: "Schematics and PCB design, with SPICE simulation.", url: "https://www.kicad.org", tags: ["circuits", "electronics"], external: true, install: "sudo dnf install kicad" },
];

/** GitHub searches for new tools. Popular and active only. */
const QUERIES = [
  "topic:circuit-simulator stars:>100",
  "topic:physics-simulation stars:>200",
  "topic:electronics stars:>500 simulator",
  "topic:math-visualization stars:>200",
  "topic:interactive-visualization education stars:>200",
  "topic:logic-simulator stars:>100",
  "topic:educational-software stars:>300",
];

interface State {
  dismissed: string[];
  seen: string[];
  lastCheck: number;
  found: Suggestion[];
}
const FILE = ".rhetoric/lab-suggestions.json";
const DAY = 86_400_000;

function fromRepo(h: RepoHit, seen: Set<string>): Suggestion {
  const home = (h as RepoHit & { homepage?: string }).homepage;
  return {
    id: `gh:${h.full_name}`,
    title: h.full_name.split("/")[1].replace(/[-_]/g, " "),
    about: h.description ?? h.full_name,
    url: home && /^https:\/\//.test(home) ? home : h.html_url,
    tags: (h.topics ?? []).slice(0, 4),
    external: !home,
    repo: h.full_name,
    stars: h.stargazers_count,
    fresh: !seen.has(`gh:${h.full_name}`),
  };
}

export const newLabCount = () => Number(localStorage.getItem("rhetoric.labs.new") ?? "0");

export default function LabSuggestions({ have, onAdd, onLearn }: { have: Set<string>; onAdd: (s: Suggestion) => void; onLearn: (s: Suggestion) => void }) {
  const [st, setSt] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState("all");

  const save = async (n: State) => {
    setSt(n);
    await writeJson(FILE, n);
  };

  const check = async (base: State) => {
    setBusy(true);
    setErr("");
    try {
      const seen = new Set(base.seen);
      const pushedAfter = new Date(Date.now() - 180 * DAY).toISOString().slice(0, 10);
      const hits = new Map<string, RepoHit>();
      for (const q of QUERIES) {
        try {
          (await searchRepos(`${q} pushed:>${pushedAfter}`)).slice(0, 8).forEach((h) => hits.set(h.full_name, h));
        } catch (e) {
          if (!hits.size) throw e;
          break;
        }
      }
      const found = [...hits.values()].sort((a, b) => b.stargazers_count - a.stargazers_count).map((h) => fromRepo(h, seen));
      await save({ ...base, found, lastCheck: Date.now() });
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    readJson<State>(FILE, { dismissed: [], seen: [], lastCheck: 0, found: [] }).then((s) => {
      setSt(s);
      if (Date.now() - s.lastCheck > DAY) void check(s);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const list = useMemo(() => {
    if (!st) return [];
    const out = [...CURATED.map((c) => ({ ...c, fresh: !st.seen.includes(c.id) })), ...st.found];
    return out.filter((s) => !st.dismissed.includes(s.id) && !have.has(s.url));
  }, [st, have]);

  const fresh = list.filter((s) => s.fresh).length;
  useEffect(() => {
    localStorage.setItem("rhetoric.labs.new", String(fresh));
    window.dispatchEvent(new Event("rhetoric-labs"));
  }, [fresh]);

  if (!st) return null;
  const tags = ["all", "new", ...Array.from(new Set(CURATED.flatMap((c) => c.tags)))];
  const shown = list.filter((s) => filter === "all" || (filter === "new" ? s.fresh : s.tags.includes(filter)));
  const markSeen = (ids: string[]) => save({ ...st, seen: Array.from(new Set([...st.seen, ...ids])) });

  return (
    <div className="lab-sugg">
      <div className="row-between">
        <div className="section-title" style={{ margin: 0 }}>
          <Star size={13} /> More labs for engineering courses {fresh > 0 && <span className="new-badge">{fresh} new</span>}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="saved" style={{ fontSize: 12 }}>
            {st.lastCheck ? `GitHub checked ${new Date(st.lastCheck).toLocaleDateString()}` : "Not checked GitHub yet"}
          </span>
          <button className="btn small" disabled={busy} onClick={() => check(st)}>
            {busy ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Look for new tools
          </button>
          {fresh > 0 && (
            <button className="btn small ghost" onClick={() => markSeen(list.map((s) => s.id))}>
              <Check size={13} /> Mark all seen
            </button>
          )}
        </div>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="chips" style={{ margin: "8px 0" }}>
        {tags.map((t) => (
          <button key={t} className={`fchip ${filter === t ? "on" : ""}`} onClick={() => setFilter(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="sugg-grid">
        {shown.length === 0 && <div className="empty">Nothing here. Try "Look for new tools".</div>}
        {shown.map((s) => (
          <div key={s.id} className={`card static sugg ${s.fresh ? "fresh" : ""}`} onMouseEnter={() => s.fresh && void markSeen([s.id])}>
            <div className="skill-head">
              <b>{s.title}</b>
              {s.fresh && <span className="new-badge">new</span>}
              {s.stars !== undefined && (
                <span className="badge">
                  <Star size={10} /> {s.stars.toLocaleString()}
                </span>
              )}
            </div>
            <p>{s.about}</p>
            {s.install && <code className="install">{s.install}</code>}
            <div className="skill-actions">
              <button className="btn small primary" onClick={() => onAdd(s)}>
                <Plus size={13} /> Add
              </button>
              {hasGuide(s.id) && (
                <button className="btn small" onClick={() => onLearn(s)}>
                  <GraduationCap size={13} /> Tutorial
                </button>
              )}
              <button className="btn small ghost" onClick={() => openLink(s.url)} title="Look at it first">
                <ExternalLink size={13} />
              </button>
              <div className="spacer" />
              <button className="btn small ghost" onClick={() => save({ ...st, dismissed: [...st.dismissed, s.id] })} title="Don't suggest this again">
                <X size={13} /> Not for me
              </button>
            </div>
          </div>
        ))}
      </div>
      {st.dismissed.length > 0 && (
        <button className="btn ghost small" onClick={() => save({ ...st, dismissed: [] })}>
          Show {st.dismissed.length} hidden suggestions again
        </button>
      )}
    </div>
  );
}
