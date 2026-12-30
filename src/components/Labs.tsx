import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { all, create } from "mathjs";
import { ArrowLeft, Box, Clapperboard, ExternalLink, FlaskConical, GraduationCap, Plus, Sparkles, Trash2 } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { openLink } from "./Skills";
import { readJson, writeJson, type SimFile, type Track } from "../api";
import { doneOf, hasGuide, loadTicks, readGuide } from "../labGuide";
import { READY } from "../sim/ready";
import { showSim, startSim, topicsFor } from "../sims";
import { startVideo } from "../video";
import { resting } from "../rest";
import LabSuggestions, { CURATED, type Suggestion } from "./LabSuggestions";
import LabTutorial, { type LabInfo } from "./LabTutorial";
import { ReadyCard, SimCards } from "./SimCards";

const math = create(all, { number: "number" });

interface Lab {
  id: string;
  title: string;
  about: string;
  url: string;
  custom?: boolean;
  external?: boolean; // opens in the browser (sites that refuse to be embedded, desktop apps)
  repo?: string;
  install?: string;
}

const BUILT_IN: Lab[] = [
  { id: "surface", title: "3D surface plotter", about: "Plot z = f(x, y) and turn it around. Works offline.", url: "" },
  { id: "circuit", title: "Circuit construction kit", about: "Build DC circuits with batteries, resistors and meters (PhET).", url: "https://phet.colorado.edu/sims/html/circuit-construction-kit-dc/latest/circuit-construction-kit-dc_en.html" },
  { id: "falstad", title: "Falstad circuit simulator", about: "Any circuit, analog or digital, with the current in motion and graphs.", url: "https://www.falstad.com/circuit/circuitjs.html" },
  { id: "forces", title: "Forces and motion", about: "Push objects, add friction, watch net force and acceleration (PhET).", url: "https://phet.colorado.edu/sims/html/forces-and-motion-basics/latest/forces-and-motion-basics_en.html" },
  { id: "ac", title: "AC circuits", about: "Capacitors, inductors and alternating current (PhET).", url: "https://phet.colorado.edu/sims/html/circuit-construction-kit-ac/latest/circuit-construction-kit-ac_en.html" },
  { id: "geo3d", title: "GeoGebra 3D", about: "Solids, planes and views for technical drawing.", url: "https://www.geogebra.org/3d" },
  { id: "graphing", title: "GeoGebra graphing", about: "Graphs, sliders and equations for algebra.", url: "https://www.geogebra.org/graphing" },
];

const LABS = ".rhetoric/labs.json";

function Surface() {
  const host = useRef<HTMLDivElement>(null);
  const [expr, setExpr] = useState(localStorage.getItem("rhetoric.surface") ?? "sin(x) * cos(y)");
  const [range, setRange] = useState(4);
  const [error, setError] = useState("");
  const three = useRef<{ scene: THREE.Scene; mesh?: THREE.Mesh; render: () => void } | null>(null);

  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue("--panel").trim() || "#ffffff");
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
    camera.position.set(9, 7, 9);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(5, 10, 7);
    scene.add(sun);
    scene.add(new THREE.AxesHelper(6));
    const grid = new THREE.GridHelper(12, 12, 0x888888, 0xcccccc);
    (grid.material as THREE.Material).opacity = 0.35;
    (grid.material as THREE.Material).transparent = true;
    scene.add(grid);
    const size = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (resting()) return;
      controls.update();
      renderer.render(scene, camera);
    };
    loop();
    three.current = { scene, render: () => renderer.render(scene, camera) };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      el.replaceChildren();
      three.current = null;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("rhetoric.surface", expr);
    const t = three.current;
    if (!t) return;
    let f: (x: number, y: number) => number;
    try {
      const code = math.compile(expr.replace(/^z\s*=\s*/, ""));
      f = (x, y) => Number(code.evaluate({ x, y }));
      f(0.5, 0.5);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    setError("");
    const n = 90;
    const geo = new THREE.PlaneGeometry(2 * range, 2 * range, n, n);
    const pos = geo.attributes.position;
    const colours: number[] = [];
    let lo = Infinity;
    let hi = -Infinity;
    const zs: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      let z = f(x, y);
      if (!Number.isFinite(z)) z = 0;
      z = Math.max(-50, Math.min(50, z));
      zs.push(z);
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
    const scale = 6 / (2 * range);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, pos.getX(i) * scale, zs[i] * scale, -pos.getY(i) * scale);
      c.setHSL(0.66 - (0.66 * (zs[i] - lo)) / (hi - lo || 1), 0.75, 0.55);
      colours.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.05 });
    if (t.mesh) {
      t.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      (t.mesh.material as THREE.Material).dispose();
    }
    t.mesh = new THREE.Mesh(geo, mat);
    t.scene.add(t.mesh);
  }, [expr, range]);

  return (
    <div className="lab-surface">
      <div className="graph-bar">
        <span className="saved">z =</span>
        <input className="graph-search" style={{ flex: "1 1 180px" }} value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} />
        <span className="saved">x, y from</span>
        <select value={range} onChange={(e) => setRange(Number(e.target.value))} className="graph-search">
          {[1, 2, 4, 8, 16].map((r) => (
            <option key={r} value={r}>
              −{r} to {r}
            </option>
          ))}
        </select>
        {["sin(x) * cos(y)", "x^2 - y^2", "exp(-(x^2 + y^2))", "sin(sqrt(x^2 + y^2))"].map((s) => (
          <button key={s} className="btn small" onClick={() => setExpr(s)}>
            {s}
          </button>
        ))}
      </div>
      {error && <div className="error" style={{ padding: "0 12px" }}>{error}</div>}
      <div className="lab-canvas" ref={host} />
      <p className="saved" style={{ padding: "0 12px 10px" }}>Drag to rotate, scroll to zoom, right-drag to pan. Colour shows height.</p>
    </div>
  );
}

/** The tutorial that belongs to a lab: ours goes by the name of the lab, one from the agent by its own. */
const guideOf = (l: Lab) => (hasGuide(l.id) ? l.id : (CURATED.find((c) => c.url === l.url)?.id ?? l.id));
const TUTORIAL = "rhetoric.labTutorial";
const outside = (l: Lab) => !!l.external || /github\.com/.test(l.url);

interface Props {
  vaultPath: string;
  track?: Track;
  sims: SimFile[];
  refreshKey: number;
  onAsk: (prompt: string) => void;
}

export default function Labs({ vaultPath, track, sims, refreshKey, onAsk }: Props) {
  const mine = sims.filter((s) => !/^tut-/.test(s.file)); // those of a tutorial play in its pages
  const [custom, setCustom] = useState<Lab[]>([]);
  const [open, setOpen] = useState<Lab | null>(null);
  const [adding, setAdding] = useState<{ title: string; url: string } | null>(null);
  const [tutorial, setTutorialState] = useState(() => localStorage.getItem(TUTORIAL) !== "off");
  const [topic, setTopic] = useState("");
  const [all, setAll] = useState(false);
  const [done, setDone] = useState<Record<string, string>>({});

  const setTutorial = (on: boolean) => {
    localStorage.setItem(TUTORIAL, on ? "on" : "off");
    setTutorialState(on);
  };

  useEffect(() => {
    readJson<Lab[]>(LABS, []).then(setCustom);
  }, []);
  // how far each tutorial is
  useEffect(() => {
    if (open) return;
    let alive = true;
    void loadTicks().then(async (t) => {
      const out: Record<string, string> = {};
      for (const [id, keys] of Object.entries(t)) {
        const g = keys.length ? await readGuide(id).catch(() => null) : null;
        const n = g && doneOf(g, keys);
        if (n?.done) out[id] = `${n.done}/${n.of}`;
      }
      if (alive) setDone(out);
    });
    return () => {
      alive = false;
    };
  }, [open, refreshKey]);

  const saveCustom = async (list: Lab[]) => {
    setCustom(list);
    await writeJson(LABS, list);
  };
  const info = (l: Lab): LabInfo => ({ id: guideOf(l), title: l.title, about: l.about, url: l.url });
  const study = (l: Lab) => {
    setTutorial(true);
    setOpen(l);
  };

  if (open) {
    const away = outside(open) || open.url === "about:guide";
    return (
      <div className="lab-view">
        <div className="graph-bar">
          <button className="btn small ghost" onClick={() => setOpen(null)}>
            <ArrowLeft size={14} /> Labs
          </button>
          <b>{open.title}</b>
          <div className="spacer" />
          {!away && (
            <button className={`btn small ${tutorial ? "on" : ""}`} onClick={() => setTutorial(!tutorial)}>
              <GraduationCap size={14} /> Tutorial
            </button>
          )}
          {/^https?:/.test(open.url) && (
            <button className={`btn small ${away ? "primary" : "ghost"}`} onClick={() => void (away ? openLink(open.url) : openUrl(open.url))}>
              <ExternalLink size={14} /> {away ? "Open it" : "Open in browser"}
            </button>
          )}
        </div>
        {away ? (
          <div className="lab-alone">
            <LabTutorial lab={info(open)} vaultPath={vaultPath} refreshKey={refreshKey} onAsk={onAsk} onVideo={open.id === "manim" ? () => startVideo({ topic: topic.trim() || topicsFor(track)[0], track }) : undefined} />
          </div>
        ) : (
          <div className="lab-split">
            {open.id === "surface" ? <Surface /> : <iframe className="lab-frame" src={open.url} title={open.title} allow="fullscreen" />}
            {tutorial && <LabTutorial lab={info(open)} vaultPath={vaultPath} refreshKey={refreshKey} onAsk={onAsk} onClose={() => setTutorial(false)} />}
          </div>
        )}
      </div>
    );
  }

  const ready = all ? READY : [...READY].sort((a, b) => Number(suits(b.subject, track)) - Number(suits(a.subject, track))).slice(0, 8);
  return (
    <div className="page-wrap" style={{ maxWidth: 1080 }}>
      <div className="hero">
        <div>
          <h1>Labs</h1>
          <p>Try the ideas from your courses with your own hands.</p>
        </div>
      </div>

      <section className="lab-part">
        <div className="row-between">
          <h2>Simulations</h2>
          <div className="lab-links">
            <button className="btn small ghost" onClick={() => study({ id: "simulations", title: "Simulations", about: "", url: "about:guide" })}>
              <GraduationCap size={14} /> Tutorial
            </button>
            <button className="btn small ghost" onClick={() => study({ id: "manim", title: "Manim videos", about: "", url: "about:guide" })}>
              <Clapperboard size={14} /> Make a video instead
            </button>
          </div>
        </div>
        <p className="lab-note">Your agent builds these for you, on any topic, with your own numbers. Use one when you are stuck on an idea.</p>
        <form
          className="sim-ask big"
          onSubmit={(e) => {
            e.preventDefault();
            if (topic.trim()) startSim({ topic, track });
            setTopic("");
          }}
        >
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={`What do you want to see? For example: ${topicsFor(track)[0].toLowerCase()}`} />
          <button className="btn primary" type="submit" disabled={!topic.trim()}>
            <Sparkles size={15} /> Build it
          </button>
        </form>
        {mine.length > 0 && (
          <>
            <h3>Made by your agent</h3>
            <SimCards sims={mine} onMine={(file) => showSim({ file })} />
          </>
        )}
        <h3>Ready to play</h3>
        <div className="sim-cards">
          {ready.map((r) => (
            <ReadyCard key={r.id} id={r.id} onOpen={() => showSim({ ready: r.id })} />
          ))}
        </div>
        {!all && (
          <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => setAll(true)}>
            Show all {READY.length}
          </button>
        )}
      </section>

      <section className="lab-part">
        <div className="row-between">
          <h2>Ready-made labs</h2>
          <button className="btn small" onClick={() => setAdding({ title: "", url: "" })}>
            <Plus size={14} /> Add a lab
          </button>
        </div>
        <p className="lab-note">Made by others and good at one subject each. Use them to practise freely. Every lab has a tutorial, and most need the internet.</p>
        <div className="grid">
          {[...BUILT_IN, ...custom].map((l) => {
            const g = guideOf(l);
            return (
              <div key={l.id} className="card lab-card" role="button" tabIndex={0} onClick={() => setOpen(l)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setOpen(l)}>
                <h3>
                  {l.id === "surface" ? <Box size={16} color="var(--accent)" /> : <FlaskConical size={16} color="var(--accent)" />} {l.title}
                  {l.custom && (
                    <button
                      className="icon-btn"
                      style={{ marginLeft: "auto" }}
                      title="Remove"
                      onClick={(e) => {
                        e.stopPropagation();
                        void saveCustom(custom.filter((x) => x.id !== l.id));
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </h3>
                <p>{l.about}</p>
                <button
                  className="btn small lab-learn"
                  onClick={(e) => {
                    e.stopPropagation();
                    study(l);
                  }}
                >
                  <GraduationCap size={13} /> {done[g] ? `Tutorial ${done[g]}` : "Tutorial"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <LabSuggestions
        have={new Set([...BUILT_IN, ...custom].map((l) => l.url))}
        onLearn={(sg) => study({ id: sg.id, title: sg.title, about: sg.about, url: sg.url, external: true })}
        onAdd={(sg: Suggestion) =>
          void saveCustom([...custom, { id: hasGuide(sg.id) ? sg.id : Math.random().toString(36).slice(2), title: sg.title, about: sg.about, url: sg.url, external: sg.external, repo: sg.repo, install: sg.install, custom: true }])
        }
      />
      {adding && (
        <div className="overlay" onMouseDown={() => setAdding(null)}>
          <form
            className="dialog"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const url = /^https?:\/\//.test(adding.url) ? adding.url : `https://${adding.url}`;
              void saveCustom([...custom, { id: Math.random().toString(36).slice(2), title: adding.title || url, about: url, url, custom: true }]);
              setAdding(null);
            }}
          >
            <h2>Add a lab</h2>
            <div className="field">
              <label>Name</label>
              <input value={adding.title} autoFocus onChange={(e) => setAdding({ ...adding, title: e.target.value })} placeholder="Projectile motion" />
            </div>
            <div className="field">
              <label>Web address</label>
              <input value={adding.url} onChange={(e) => setAdding({ ...adding, url: e.target.value })} placeholder="https://phet.colorado.edu/…" required />
            </div>
            <div className="row-end">
              <button type="button" className="btn" onClick={() => setAdding(null)}>
                Cancel
              </button>
              <button type="submit" className="btn primary">
                Add
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const SUBJECTS: Record<string, RegExp> = { Maths: /math|algebra|calcul|trig/i, Mechanics: /mechan|physic|dynamic|static/i, Electricity: /electr|circuit/i, Drawing: /draw|draft|graphic/i, AI: /\bai\b|artificial|machine|neural/i };
const suits = (subject: string, t?: Track) => !!t && !!SUBJECTS[subject]?.test(`${t.name} ${t.id}`);
