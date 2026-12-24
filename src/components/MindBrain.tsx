import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Maximize2, Minus, Pause, Play, Plus } from "lucide-react";
import { api, trackOf, type Graph, type Track } from "../api";
import { loadBanks, realQuestions, type BankQuestion } from "../banks";
import { resting } from "../rest";

/** "Your mind": the vault as a brain. Each Track is a cluster of stars (its notes)
 *  growing along branches inside a brain-shaped cloud. A star's brightness is how
 *  well you would hold it today: question banks count by status and last attempt,
 *  other notes by how recently you worked on them. The timeline replays the vault. */

const DAY = 86400000;

interface Star {
  rel: string;
  title: string;
  track: number; // index into clusters, -1 = shared
  pos: THREE.Vector3;
  mtime: number;
  hold: (at: number) => number; // 0..1
  hub: boolean;
  kept: boolean; // has mastered questions
}

interface Cluster {
  id: string;
  name: string;
  colour: THREE.Color;
  css: string;
  centre: THREE.Vector3;
}

// ---------- brain shape ----------
// x: front(+)/back(-), y: up, z: left/right. Roughly a side-on human brain.
function brainField(x: number, y: number, z: number): number {
  // < 0 inside. Cerebrum with folds, temporal lobes, cerebellum, brainstem.
  const fold = 0.055 * Math.sin(9 * x + 2 * z) * Math.sin(8 * y - 3 * x) * Math.sin(7 * z + y);
  const cx = (x - 0.05) / 1.25, cy = (y - 0.14) / 0.74, cz = z / 0.92;
  let cer = Math.sqrt(cx * cx + cy * cy + cz * cz) - 1 + fold;
  // flat-ish underside, higher at the back where the cerebellum tucks in
  cer = Math.max(cer, -(y + 0.3 + 0.12 * Math.min(0, x + 0.2)) - 0.02 * (x < -0.35 ? -1 : 0) );
  if (x < -0.35) cer = Math.max(cer, -(y + 0.12));
  // temporal lobes hang lower at the front-middle on each side
  const tx = (x - 0.32) / 0.62, ty = (y + 0.3) / 0.3, tz = (Math.abs(z) - 0.5) / 0.38;
  const temporal = Math.sqrt(tx * tx + ty * ty + tz * tz) - 1 + fold;
  let brain = Math.min(cer, temporal);
  // the gap between hemispheres
  if (Math.abs(z) < 0.04 && y > -0.05) brain = Math.max(brain, 0.01);
  // cerebellum: ridged, under the back
  const bx = (x + 0.8) / 0.44, by = (y + 0.42) / 0.26, bz = z / 0.58;
  const cbl = Math.sqrt(bx * bx + by * by + bz * bz) - 1 + 0.03 * Math.sin(48 * y + 6 * x);
  // brainstem: a slanted tube under the middle
  const t = Math.min(1, Math.max(0, (-0.25 - y) / 0.8));
  const stem = y < -0.2 && y > -1.08 ? Math.hypot(x - (-0.3 - 0.18 * t), z) - 0.13 * (1 - 0.25 * t) : 1;
  return Math.min(brain, cbl, stem);
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function dust(n: number): Float32Array {
  const r = rng(7);
  const out = new Float32Array(n * 3);
  let i = 0;
  while (i < n) {
    const x = r() * 2.8 - 1.4, y = r() * 2.2 - 1.15, z = r() * 2 - 1;
    const f = brainField(x, y, z);
    if (f > 0) continue;
    // favour the outer shell so the outline reads, keep some inside
    if (f < -0.06 && r() > 0.1) continue;
    out.set([x, y, z], i * 3);
    i++;
  }
  return out;
}

function insideCortex(v: THREE.Vector3) {
  return brainField(v.x, v.y, v.z) < -0.04;
}

// ---------- memory model ----------
const WEIGHT: Record<string, number> = { mastered: 1, solved: 0.8, review: 0.45, attempted: 0.3, unsolved: 0 };

function questionHold(q: BankQuestion, at: number) {
  const w = WEIGHT[q.status] ?? 0;
  if (q.status === "mastered") return 1;
  const last = Date.parse(q.fields["last-attempt"] ?? "");
  if (!Number.isFinite(last) || last > at) return w * 0.6;
  const days = (at - last) / DAY;
  return w * (0.45 + 0.55 * Math.exp(-days / 21));
}

function recency(mtime: number, at: number) {
  if (mtime > at) return 0;
  const days = (at - mtime) / DAY;
  return 0.2 + 0.8 * Math.exp(-days / 40);
}

// ---------- shaders ----------
const VERT = `
attribute float size; attribute float bright; attribute float flare; attribute vec3 col;
varying float vB; varying float vF; varying vec3 vC;
uniform float uTime; uniform float uPx;
void main(){
  vB = bright; vF = flare; vC = col;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  float tw = 1.0 + 0.12 * sin(uTime*1.7 + position.x*13.0 + position.y*7.0);
  gl_PointSize = size * tw * uPx / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying float vB; varying float vF; varying vec3 vC;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  if (d > 0.5) discard;
  float core = exp(-d*d*60.0);
  float halo = exp(-d*d*9.0) * 0.35;
  float fl = vF * (exp(-abs(p.x)*60.0)*exp(-abs(p.y)*5.0) + exp(-abs(p.y)*60.0)*exp(-abs(p.x)*5.0));
  float a = (core + halo + fl) * vB;
  vec3 c = mix(vC, vec3(1.0), core*0.6 + fl*0.5);
  gl_FragColor = vec4(c * a, a);
}`;

/** "MATH 140 Algebra" is "MATH 140" where there is little room. */
const shortName = (name: string) => /^[A-Za-z]{2,5}[ -]?\d{2,4}[A-Za-z]?/.exec(name)?.[0] ?? (name.length > 14 ? `${name.slice(0, 13)}…` : name);

interface Props {
  tracks: Track[];
  refreshKey: number;
  onOpen: (rel: string) => void;
}

export default function MindBrain({ tracks, refreshKey, onOpen }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const [graph, setGraph] = useState<Graph | null>(null);
  const [banks, setBanks] = useState<Record<string, BankQuestion[]>>({});
  const [at, setAt] = useState(() => Date.now());
  const [playing, setPlaying] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; s: Star } | null>(null);
  const api3 = useRef<{ zoom: (f: number) => void; reset: () => void; update: () => void } | null>(null);
  const now = useMemo(() => Date.now(), [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    api
      .graph("")
      .then((g) => alive && setGraph(g))
      .catch(() => alive && setGraph({ nodes: [], edges: [] }));
    void Promise.all(tracks.map(async (t) => [t.id, (await loadBanks(t)).flatMap((b) => realQuestions(b))] as const)).then((all) => {
      if (alive) setBanks(Object.fromEntries(all));
    });
    return () => {
      alive = false;
    };
  }, [tracks, refreshKey]);

  // ---------- layout ----------
  const model = useMemo(() => {
    if (!graph) return null;
    const clusters: Cluster[] = tracks.map((t) => {
      const c = new THREE.Color(t.colour || "#7aa2ff");
      return { id: t.id, name: t.name, colour: c, css: t.colour || "#7aa2ff", centre: new THREE.Vector3() };
    });
    // spread Track centres through the cortex (farthest-point sampling)
    const r = rng(42);
    const cand: THREE.Vector3[] = [];
    while (cand.length < 900) {
      const v = new THREE.Vector3(r() * 2.2 - 1.1, r() * 1.4 - 0.35, r() * 1.5 - 0.75);
      if (brainField(v.x, v.y, v.z) < -0.22) cand.push(v);
    }
    const chosen: THREE.Vector3[] = [];
    for (let i = 0; i < clusters.length; i++) {
      let best = cand[i % cand.length], bestD = -1;
      for (const c of cand) {
        const d = chosen.length ? Math.min(...chosen.map((x) => x.distanceTo(c))) : Math.abs(c.x - 0.2) < 0.3 ? 1 : 0;
        if (d > bestD) (bestD = d), (best = c);
      }
      chosen.push(best);
      clusters[i].centre.copy(best);
    }
    const shared = new THREE.Vector3(0.05, 0.2, 0);

    const byTrack = new Map<number, Graph["nodes"]>();
    const trackIndex = new Map(tracks.map((t, i) => [t.id, i]));
    for (const n of graph.nodes) {
      if (n.kind === "unresolved") continue;
      const t = trackOf(tracks, n.rel);
      const ti = t && t.rel !== "" ? trackIndex.get(t.id)! : -1;
      if (!byTrack.has(ti)) byTrack.set(ti, []);
      byTrack.get(ti)!.push(n);
    }
    const degree = new Map<string, number>();
    for (const [a, b] of graph.edges) {
      degree.set(a, (degree.get(a) ?? 0) + 1);
      degree.set(b, (degree.get(b) ?? 0) + 1);
    }
    const adj = new Map<string, Set<string>>();
    for (const [a, b] of graph.edges) {
      (adj.get(a) ?? adj.set(a, new Set()).get(a)!).add(b);
      (adj.get(b) ?? adj.set(b, new Set()).get(b)!).add(a);
    }
    const qByBank = new Map<string, BankQuestion[]>();
    for (const qs of Object.values(banks)) for (const q of qs) (qByBank.get(q.bank) ?? qByBank.set(q.bank, []).get(q.bank)!).push(q);

    const stars: Star[] = [];
    const branches: [THREE.Vector3, THREE.Vector3, number][] = [];
    for (const [ti, nodes] of byTrack) {
      const centre = ti >= 0 ? clusters[ti].centre : shared;
      const rr = rng(hashStr(ti >= 0 ? clusters[ti].id : "shared"));
      const sorted = [...nodes].sort((a, b) => (degree.get(b.rel) ?? 0) - (degree.get(a.rel) ?? 0) || a.rel.localeCompare(b.rel));
      const placed: THREE.Vector3[] = [];
      const placedRel: string[] = [];
      sorted.forEach((n, i) => {
        let pos = centre.clone();
        let parent = -1;
        if (i > 0) {
          // grow next to a note it links to, so linked notes sit together
          const linked = placedRel.findIndex((r) => adj.get(n.rel)?.has(r));
          for (let tries = 0; tries < 30; tries++) {
            parent = linked >= 0 && tries < 20 ? linked : Math.floor(Math.pow(rr(), 1.6) * placed.length);
            const dir = new THREE.Vector3(rr() - 0.5, rr() - 0.5, rr() - 0.5).normalize();
            const p = placed[parent].clone().addScaledVector(dir, 0.045 + rr() * 0.07);
            if (insideCortex(p) && p.distanceTo(centre) < 0.34) {
              pos = p;
              break;
            }
          }
        }
        placed.push(pos);
        placedRel.push(n.rel);
        if (parent >= 0) branches.push([placed[parent], pos, ti]);
        const qs = qByBank.get(n.rel) ?? [];
        const kept = qs.some((q) => q.status === "mastered");
        const hold = qs.length
          ? (t: number) => (n.mtime > t ? 0 : Math.max(0.15, qs.reduce((s, q) => s + questionHold(q, t), 0) / qs.length))
          : n.kind === "attachment"
            ? (t: number) => recency(n.mtime, t) * 0.55
            : (t: number) => recency(n.mtime, t);
        stars.push({ rel: n.rel, title: n.title, track: ti, pos, mtime: n.mtime, hold, hub: i === 0, kept });
      });
    }
    const starOf = new Map(stars.map((s) => [s.rel, s]));
    const cross: [Star, Star][] = [];
    const inner: [Star, Star][] = [];
    for (const [a, b] of graph.edges) {
      const s = starOf.get(a), t = starOf.get(b);
      if (!s || !t || s === t) continue;
      (s.track !== t.track ? cross : inner).push([s, t]);
    }
    const minTime = Math.min(now - 30 * DAY, ...stars.map((s) => s.mtime).filter((m) => m > 0));
    return { clusters, stars, branches, cross, inner, minTime };
  }, [graph, banks, tracks, now]);

  // ---------- stats ----------
  const stats = useMemo(() => {
    if (!model) return null;
    const live = model.stars.filter((s) => s.mtime <= at);
    const h = live.map((s) => s.hold(at));
    const kept = Object.values(banks)
      .flat()
      .filter((q) => q.status === "mastered").length;
    const perTrack = model.clusters.map((c, i) => {
      const qs = banks[c.id] ?? [];
      const own = live.filter((s) => s.track === i);
      const v = qs.length ? qs.reduce((s, q) => s + questionHold(q, at), 0) / qs.length : own.length ? own.reduce((s, x) => s + x.hold(at), 0) / own.length : 0;
      return { c, i, pct: Math.round(v * 100), n: own.length };
    });
    return {
      pages: live.length,
      holding: h.filter((x) => x >= 0.5).length,
      fading: h.filter((x) => x > 0 && x < 0.5).length,
      kept,
      across: model.cross.filter(([a, b]) => a.mtime <= at && b.mtime <= at).length,
      perTrack,
    };
  }, [model, banks, at]);

  // ---------- three.js scene ----------
  const live = useRef({ at, focus, model });
  live.current = { at, focus, model };

  useEffect(() => {
    const el = host.current;
    if (!el || !model) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 50);
    camera.position.set(0.3, 0.2, 3.1);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.6;
    controls.maxDistance = 7;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.35;
    const group = new THREE.Group();
    group.rotation.y = -0.25;
    scene.add(group);

    const uniforms = { uTime: { value: 0 }, uPx: { value: 300 } };
    const mat = () =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });

    // brain dust
    const dp = dust(14000);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
    const dn = dp.length / 3;
    const dr = rng(3);
    dg.setAttribute("size", new THREE.BufferAttribute(Float32Array.from({ length: dn }, () => 3 + dr() * 4), 1));
    dg.setAttribute("bright", new THREE.BufferAttribute(Float32Array.from({ length: dn }, () => 0.28 + dr() * 0.45), 1));
    dg.setAttribute("flare", new THREE.BufferAttribute(new Float32Array(dn), 1));
    dg.setAttribute("col", new THREE.BufferAttribute(Float32Array.from({ length: dn * 3 }, (_, i) => [0.55, 0.62, 0.78][i % 3]), 3));
    group.add(new THREE.Points(dg, mat()));

    // stars
    const S = model.stars;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(S.flatMap((s) => [s.pos.x, s.pos.y, s.pos.z])), 3));
    const sizeA = new THREE.BufferAttribute(new Float32Array(S.length), 1);
    const brightA = new THREE.BufferAttribute(new Float32Array(S.length), 1);
    const flareA = new THREE.BufferAttribute(new Float32Array(S.length), 1);
    const colA = new THREE.BufferAttribute(new Float32Array(S.length * 3), 3);
    sg.setAttribute("size", sizeA);
    sg.setAttribute("bright", brightA);
    sg.setAttribute("flare", flareA);
    sg.setAttribute("col", colA);
    const points = new THREE.Points(sg, mat());
    group.add(points);

    // branches (lines inside a Track) and links across Tracks
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(model.inner.flatMap(([a, b]) => [a.pos.x, a.pos.y, a.pos.z, b.pos.x, b.pos.y, b.pos.z])), 3));
    const bcol = new THREE.BufferAttribute(new Float32Array(model.inner.length * 6), 3);
    bg.setAttribute("color", bcol);
    group.add(new THREE.LineSegments(bg, lineMat));
    const xg = new THREE.BufferGeometry();
    xg.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(model.cross.flatMap(([a, b]) => [a.pos.x, a.pos.y, a.pos.z, b.pos.x, b.pos.y, b.pos.z])), 3));
    const xcol = new THREE.BufferAttribute(new Float32Array(model.cross.length * 6), 3);
    xg.setAttribute("color", xcol);
    group.add(new THREE.LineSegments(xg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })));

    const grey = new THREE.Color(0.42, 0.46, 0.52);
    const white = new THREE.Color(0.9, 0.94, 1);
    const update = () => {
      const { at: t, focus: f } = live.current;
      S.forEach((s, i) => {
        const shown = s.mtime <= t;
        const h = shown ? s.hold(t) : 0;
        const dim = f !== null && s.track !== f ? 0.18 : 1;
        const base = s.track >= 0 ? model.clusters[s.track].colour : white;
        const c = grey.clone().lerp(base, Math.min(1, h * 1.3));
        colA.setXYZ(i, c.r, c.g, c.b);
        brightA.setX(i, shown ? (0.25 + 0.95 * h) * dim : 0);
        sizeA.setX(i, shown ? (s.hub ? 44 : 16 + 14 * h) * (s.kept ? 1.25 : 1) : 0);
        flareA.setX(i, s.hub || s.kept ? 0.9 * h : 0);
      });
      colA.needsUpdate = brightA.needsUpdate = sizeA.needsUpdate = flareA.needsUpdate = true;
      model.inner.forEach(([sa, sb], i) => {
        const ti = sa.track;
        const vis = sa.mtime <= t && sb.mtime <= t ? 1 : 0;
        const dim = f !== null && ti !== f ? 0.15 : 1;
        const c = (ti >= 0 ? model.clusters[ti].colour : white).clone().multiplyScalar(0.55 * vis * dim * (0.4 + 0.6 * Math.min(sa.hold(t), sb.hold(t))));
        bcol.setXYZ(i * 2, c.r, c.g, c.b);
        bcol.setXYZ(i * 2 + 1, c.r, c.g, c.b);
      });
      bcol.needsUpdate = true;
      model.cross.forEach(([a, b], i) => {
        const vis = a.mtime <= t && b.mtime <= t ? 0.5 : 0;
        const dim = f !== null && a.track !== f && b.track !== f ? 0.2 : 1;
        const ca = (a.track >= 0 ? model.clusters[a.track].colour : white).clone().multiplyScalar(vis * dim);
        const cb = (b.track >= 0 ? model.clusters[b.track].colour : white).clone().multiplyScalar(vis * dim);
        xcol.setXYZ(i * 2, ca.r, ca.g, ca.b);
        xcol.setXYZ(i * 2 + 1, cb.r, cb.g, cb.b);
      });
      xcol.needsUpdate = true;
    };
    update();

    let stale = true; // must be drawn again even while resting
    let measured = 0; // when the panels around the brain were last measured
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / Math.max(1, h);
      // In a narrow pane, widen the view so the whole brain still fits across.
      const wide = Math.max(1, 1.3 / camera.aspect);
      camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) * wide));
      // keep the brain clear of the track list on the left
      const shift = w > 900 ? Math.min(150, w * 0.1) : 0;
      camera.setViewOffset(w, h, -shift, 0, w, h);
      camera.updateProjectionMatrix();
      // sizes are in pixels as seen from the starting distance
      uniforms.uPx.value = 3.4 * Math.min(2, window.devicePixelRatio || 1) * Math.max(0.6, h / 900 / Math.sqrt(wide));
      measured = 0;
      stale = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // hover + double-click
    const ray = new THREE.Raycaster();
    ray.params.Points = { threshold: 0.035 };
    const mouse = new THREE.Vector2();
    const pick = (e: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      const hit = ray.intersectObject(points).find((h) => S[h.index!].mtime <= live.current.at);
      return hit ? { s: S[hit.index!], x: e.clientX - r.left, y: e.clientY - r.top } : null;
    };
    let lastMove = 0;
    const onMove = (e: MouseEvent) => {
      const t = performance.now();
      if (t - lastMove < 40) return;
      lastMove = t;
      setHover(pick(e));
    };
    const onDbl = (e: MouseEvent) => {
      const h = pick(e);
      if (h) onOpen(h.s.rel);
    };
    const stopSpin = () => (controls.autoRotate = false);
    renderer.domElement.addEventListener("mousemove", onMove);
    renderer.domElement.addEventListener("mouseleave", () => setHover(null));
    renderer.domElement.addEventListener("dblclick", onDbl);
    renderer.domElement.addEventListener("pointerdown", stopSpin);

    // labels follow the Track centres
    const tmp = new THREE.Vector3();
    let taken: { l: number; r: number; t: number; b: number }[] = [];
    const placeLabels = () => {
      const box = labels.current;
      if (!box) return;
      const w = el.clientWidth, h = el.clientHeight;
      if (performance.now() - measured > 600) {
        measured = performance.now();
        const o = el.getBoundingClientRect();
        taken = [...box.parentElement!.querySelectorAll(".m3-head, .m3-stats, .m3-tracks, .m3-legend, .m3-time, .mind-mode"), ...document.querySelectorAll(".mind-mode")]
          .map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0)
          .map((r) => ({ l: r.left - o.left - 4, r: r.right - o.left + 4, t: r.top - o.top - 2, b: r.bottom - o.top + 2 }));
      }
      const put: { l: number; r: number; t: number; b: number }[] = [];
      const hits = (q: (typeof put)[number], list: typeof put) => list.find((p) => q.l < p.r && q.r > p.l && q.t < p.b && q.b > p.t);
      const names = model.clusters.map((c, i) => {
        const lab = box.children[i] as HTMLElement | undefined;
        tmp.copy(c.centre).add(new THREE.Vector3(0, 0.13, 0)).applyMatrix4(group.matrixWorld).project(camera);
        const vis = !!lab && tmp.z < 1 && Math.abs(tmp.x) < 1.05 && model.stars.some((s) => s.track === i && s.mtime <= live.current.at);
        return { i, lab, vis, x: ((tmp.x + 1) / 2) * w, y: ((1 - tmp.y) / 2) * h };
      });
      names.sort((a, b) => a.y - b.y);
      for (const n of names) {
        if (!n.lab) continue;
        const lw = n.lab.offsetWidth, lh = n.lab.offsetHeight;
        const x = Math.max(lw / 2 + 4, Math.min(w - lw / 2 - 4, n.x)); // never cut off at the side
        const at = (y: number) => ({ l: x - lw / 2, r: x + lw / 2, t: y - lh, b: y });
        // Below another name rather than over it; not shown at all over the panels.
        let y = n.y;
        for (let o = hits(at(y), put), k = 0; o && k < 12; o = hits(at(y), put), k++) y = o.b + lh + 1;
        const show = n.vis && !hits(at(y), taken) && y < h;
        if (show) put.push(at(y));
        n.lab.style.opacity = show ? (live.current.focus === null || live.current.focus === n.i ? "1" : "0.25") : "0";
        n.lab.style.pointerEvents = show ? "" : "none";
        n.lab.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      }
    };

    let raf = 0;
    const clock = new THREE.Clock();
    let drawn = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (resting() && !stale) return;
      // Turning by itself is slow: 30 pictures a second look the same as 60.
      const since = performance.now() - drawn;
      if (controls.autoRotate && !stale && since < 30) return;
      stale = false;
      drawn += since;
      uniforms.uTime.value = clock.getElapsedTime();
      controls.update(Math.min(since, 100) / 1000);
      renderer.render(scene, camera);
      placeLabels();
    };
    loop();

    const home = camera.position.clone();
    api3.current = {
      zoom: (f) => {
        camera.position.sub(controls.target).multiplyScalar(f).add(controls.target);
      },
      reset: () => {
        controls.target.set(0, 0, 0);
        camera.position.copy(home);
        controls.autoRotate = true;
      },
      update,
    };

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      renderer.domElement.remove();
      api3.current = null;
    };
  }, [model, onOpen]);

  useEffect(() => api3.current?.update(), [at, focus, model]);

  // timeline playback
  useEffect(() => {
    if (!playing || !model) return;
    const span = now - model.minTime;
    let t = at >= now ? model.minTime : at;
    const id = window.setInterval(() => {
      t = Math.min(now, t + span / 160);
      setAt(t);
      if (t >= now) setPlaying(false);
    }, 40);
    return () => window.clearInterval(id);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const months = useMemo(() => {
    if (!model) return [];
    const out: { t: number; label: string }[] = [];
    const d = new Date(model.minTime);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    d.setMonth(d.getMonth() + 1);
    while (d.getTime() < now) {
      out.push({ t: d.getTime(), label: d.getMonth() === 0 ? String(d.getFullYear()) : d.toLocaleString(undefined, { month: "short" }) });
      d.setMonth(d.getMonth() + 1);
    }
    return out;
  }, [model, now]);

  const span = model ? now - model.minTime : 1;
  const isToday = at >= now - 60000;

  return (
    <div className="mind3d">
      <div className="m3-canvas" ref={host} />
      <div className="m3-labels" ref={labels}>
        {model?.clusters.map((c, i) => (
          <button key={c.id} style={{ color: c.css }} onClick={() => setFocus(focus === i ? null : i)}>
            <span className="m3-long">{c.name}</span>
            <span className="m3-short">{shortName(c.name)}</span>
          </button>
        ))}
      </div>

      <div className="m3-top">
      <div className="m3-head">
        <small>mind map</small>
        <h1>Your mind</h1>
        <p>Every Track is a cluster of stars, one per note. A star glows while you still hold it and greys out as it fades, then lights up again when you revise.</p>
      </div>

      {stats && (
        <div className="m3-stats">
          <div><b>{stats.pages}</b><span>pages</span></div>
          <div className="good"><b>{stats.holding}</b><span>holding</span></div>
          <div className="fade"><b>{stats.fading}</b><span>fading</span></div>
          <div className="kept"><b>{stats.kept}</b><span>mastered</span></div>
          <div><b>{stats.across}</b><span>links across</span></div>
        </div>
      )}
      </div>

      {stats && (
        <div className="m3-tracks">
          <div className="m3-th"><span>Tracks</span><span>holding</span></div>
          {stats.perTrack.map(({ c, i, pct }) => (
            <button key={c.id} className={`m3-track ${focus === i ? "on" : ""}`} onClick={() => setFocus(focus === i ? null : i)} onDoubleClick={() => setFocus(null)}>
              <i style={{ background: c.css }} />
              <span className="m3-name">{c.name}</span>
              <span className="m3-pct">{pct}%</span>
              <span className="m3-bar"><span style={{ width: `${pct}%`, background: c.css }} /></span>
            </button>
          ))}
        </div>
      )}

      {hover && (
        <div className="m3-tip" style={{ left: hover.x + 14, top: hover.y + 10 }}>
          <b>{hover.s.title}</b>
          <span>
            {hover.s.track >= 0 ? model!.clusters[hover.s.track].name : "Shared"} · {Math.round(hover.s.hold(at) * 100)}% held
          </span>
          <small>double-click to open</small>
        </div>
      )}

      <div className="m3-foot">
        <div className="m3-legend">
          <span><i className="dot grey" /> fading</span>
          <span><i className="dot lit" /> holding</span>
          <span><i className="star" /> hub or mastered</span>
          <span className="m3-help">drag to turn · scroll to zoom · right-drag to move · double-click a star</span>
          <div className="m3-zoom">
            <button onClick={() => api3.current?.zoom(1.2)} title="Zoom out"><Minus size={14} /></button>
            <button onClick={() => api3.current?.reset()} title="Reset view"><Maximize2 size={13} /></button>
            <button onClick={() => api3.current?.zoom(0.83)} title="Zoom in"><Plus size={14} /></button>
          </div>
        </div>
        {model && (
          <div className="m3-time">
            <button className="m3-play" onClick={() => setPlaying((p) => !p)} title={playing ? "Pause" : "Replay how your mind grew"}>
              {playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <div className="m3-track-line">
              <input type="range" min={model.minTime} max={now} step={DAY / 4} value={Math.min(at, now)} onChange={(e) => (setPlaying(false), setAt(+e.target.value))} />
              <div className="m3-months">
                {months.map((m) => (
                  <span key={m.t} style={{ left: `${((m.t - model.minTime) / span) * 100}%` }}>{m.label}</span>
                ))}
              </div>
            </div>
            <div className="m3-when">
              <b>{isToday ? "Today" : new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</b>
              <span>{isToday ? "drag to go back" : <button onClick={() => setAt(now)}>back to today</button>}</span>
            </div>
          </div>
        )}
      </div>
      {!model && <div className="m3-loading">Mapping your vault…</div>}
    </div>
  );
}
