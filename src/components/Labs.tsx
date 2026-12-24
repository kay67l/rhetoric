import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { all, create } from "mathjs";
import { ArrowLeft, Box, ExternalLink, FlaskConical, Plus, Trash2 } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { openLink } from "./Skills";
import { readJson, writeJson } from "../api";
import { resting } from "../rest";
import LabSuggestions, { type Suggestion } from "./LabSuggestions";

const math = create(all, { number: "number" });

interface Lab {
  id: string;
  title: string;
  about: string;
  url: string;
  custom?: boolean;
  external?: boolean; // opens in the browser (sites that refuse to be embedded, desktop apps)
  repo?: string;
}

const BUILT_IN: Lab[] = [
  { id: "surface", title: "3D surface plotter", about: "Plot z = f(x, y) and turn it around. Works offline.", url: "" },
  { id: "circuit", title: "Circuit construction kit", about: "Build DC circuits with batteries, resistors and meters (PhET).", url: "https://phet.colorado.edu/sims/html/circuit-construction-kit-dc/latest/circuit-construction-kit-dc_en.html" },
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
        <input className="graph-search" style={{ flex: 1 }} value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false} />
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

export default function Labs() {
  const [custom, setCustom] = useState<Lab[]>([]);
  const [open, setOpen] = useState<Lab | null>(null);
  const [adding, setAdding] = useState<{ title: string; url: string } | null>(null);

  useEffect(() => {
    readJson<Lab[]>(LABS, []).then(setCustom);
  }, []);

  const saveCustom = async (list: Lab[]) => {
    setCustom(list);
    await writeJson(LABS, list);
  };

  if (open) {
    return (
      <div className="lab-view">
        <div className="graph-bar">
          <button className="btn small ghost" onClick={() => setOpen(null)}>
            <ArrowLeft size={14} /> Labs
          </button>
          <b>{open.title}</b>
          <div className="spacer" />
          {open.url && (
            <button className="btn small ghost" onClick={() => void openUrl(open.url)}>
              <ExternalLink size={14} /> Open in browser
            </button>
          )}
        </div>
        {open.id === "surface" ? <Surface /> : <iframe className="lab-frame" src={open.url} title={open.title} allow="fullscreen" />}
      </div>
    );
  }

  return (
    <div className="page-wrap" style={{ maxWidth: 1080 }}>
      <div className="hero">
        <div>
          <h1>Labs</h1>
          <p>Simulations to try ideas from your courses. Online labs need an internet connection.</p>
        </div>
        <div className="spacer" />
        <button className="btn" onClick={() => setAdding({ title: "", url: "" })}>
          <Plus size={15} /> Add a lab
        </button>
      </div>
      <div className="grid">
        {[...BUILT_IN, ...custom].map((l) => (
          <button key={l.id} className="card" onClick={() => (l.external || /github\.com/.test(l.url) ? void openLink(l.url) : setOpen(l))}>
            <h3>
              {l.id === "surface" ? <Box size={16} color="var(--accent)" /> : <FlaskConical size={16} color="var(--accent)" />} {l.title}
              {l.custom && (
                <span
                  className="icon-btn"
                  style={{ marginLeft: "auto" }}
                  title="Remove"
                  onClick={(e) => {
                    e.stopPropagation();
                    void saveCustom(custom.filter((x) => x.id !== l.id));
                  }}
                >
                  <Trash2 size={13} />
                </span>
              )}
            </h3>
            <p>{l.about}</p>
          </button>
        ))}
      </div>
      <LabSuggestions
        have={new Set([...BUILT_IN, ...custom].map((l) => l.url))}
        onAdd={(sg: Suggestion) =>
          void saveCustom([...custom, { id: Math.random().toString(36).slice(2), title: sg.title, about: sg.about, url: sg.url, external: sg.external, repo: sg.repo, custom: true }])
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
