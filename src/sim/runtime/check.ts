import * as THREE from "three";
import { S, Thing, colour, good, niceStep, type P3 } from "./stage";
import { Path } from "./things";
import { flow, goStep, now as numbersNow, plotted, shotAt, thingsIn, wordsOf } from "./panel";

/** Does the picture do what the words say? Every step is played once, out of sight, and what
 *  moved on the screen is held against its sentences. What is wrong is told to the agent, and
 *  put right here when there is only one sensible way. */

export interface Problem {
  kind: "still" | "grid" | "missing" | "dead" | "jump" | "adds";
  step: number;
  text: string;
  things?: number[];
  grid?: number;
}
/** What to change about a script to make its picture right. */
export interface Plan {
  live: boolean;
  carry: { thing: number; grid: number }[];
  amount: { grid: number; step: number } | null;
  /** Another view than the script asked for: one that everything fits in, flat or in space. */
  view: View | null;
}
export interface View {
  flat?: boolean;
  deep?: boolean;
  box?: { x: [number, number]; y: [number, number] };
  size?: number;
}
export const NOTHING: Plan = { live: false, carry: [], amount: null, view: null };

// ---------- words ----------
const COLOURS = "blue|yellow|green|red|purple|orange|teal|cyan|pink|gr[ae]y|white|gold|brown|silver";
const NOUNS: [RegExp, string[]][] = [
  [/^(arrow|vector)s?$/, ["arrow"]],
  [/^(grid|space|gridlines?)$/, ["grid"]],
  [/^(box(es)?|cubes?|blocks?|bricks?)$/, ["box", "shape", "area"]],
  [/^(square|rectangle|parallelogram|shape|house|triangle|polygon|region|patch|tile|letter|picture)s?$/, ["shape", "box", "area", "line"]],
  [/^(circle|ring|ellipse|oval)s?$/, ["circle", "line", "ball"]],
  [/^(ball|dot|point|sphere|mass|weight)(es|s)?$/, ["point", "ball"]],
  [/^(line|curve|graph|wave|segment)s?$/, ["line", "circle"]],
  [/^(plane|sheet|surface)s?$/, ["sheet", "shape"]],
];
const kindsOf = (w: string) => NOUNS.find(([r]) => r.test(w))?.[1];
const ANY = NOUNS.map(([r]) => r.source.slice(1, -1)).join("|");
const VERB = "moves?|moving|turns?|turning|rotates?|rotating|stretch(?:es)?|stretching|shrinks?|shrinking|squash(?:es)?|squeezes?|slides?|sliding|tilts?|tilting|spins?|spinning|swings?|swinging|shears?|travels?|sweeps?|grows?|growing";
/** These need the thing to be there already; "moves" and "grows" can also mean that it is being drawn. */
const TURNS = /turn|rotat|stretch|shrink|squash|squeez|tilt|spin|swing|shear/;
const NOT_NOW = /\b(not|never|stays?|staying|same|still|fixed|without|before|would|will|could|should|might|if|can|cannot|you|your|drag|slider|imagine|suppose|unless|nothing|no|only|which|what|where|does|did|do|than|had|was|were)\b|n't\b/i;

/** What a formula or a label says when it is read aloud, near enough: $\\mathbf{i}$ is i. */
export const plain = (s: string) =>
  s
    .replace(/\\(?:text)?color\s*\{[^}]*\}/g, "")
    .replace(/\\(?:mathbf|mathrm|text|hat|vec|bar|boldsymbol|bm|overrightarrow|textbf|mathit)\b/g, "")
    .replace(/\\[,;! ]/g, " ")
    .replace(/[$*{}`]/g, "")
    .replace(/\\([a-z]+)/gi, "$1")
    .replace(/\s+/g, " ")
    .trim();

interface Claim {
  colour?: string;
  kinds?: string[];
  names?: string[];
  grid?: boolean;
  every?: boolean;
  turns: boolean;
  said: string;
}
function claims(text: string): Claim[] {
  const out: Claim[] = [];
  const names = [...new Set(S.things.flatMap((t) => t.tags.map((l) => nameOf(l.text))).filter((n) => n && n.length <= 6))];
  for (const part of plain(text).split(/[.!?;:]|,|\b(?:but|while|because|so)\b/)) {
    const line = part.trim();
    if (!line || NOT_NOW.test(line)) continue;
    // "A moves every point", "the matrix turns all of space"
    const space = new RegExp(`\\b(?:${VERB})\\s+(every ?thing|every point|all (?:of )?(?:the )?(?:space|points)|the whole (?:grid|space|plane|sheet)|(?:the )?(?:grid|space|plane))\\b`, "i").exec(line);
    if (space) out.push({ grid: true, every: /every|all|whole/i.test(space[1]), turns: true, said: line });
    const re = new RegExp(`\\b(${VERB})\\b`, "gi");
    let from = 0;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      const before = line.slice(from, m.index).trim().split(/\s+/).slice(-9);
      from = m.index + m[0].length;
      if (space && m.index === space.index) {
        // the one who moves is the matrix
        continue;
      }
      const tint = before.map((w) => new RegExp(`^(${COLOURS})$`, "i").exec(w)?.[1]).filter(Boolean).pop();
      const noun = before.map((w) => kindsOf(w.toLowerCase())).filter(Boolean).pop();
      const said = before.filter((w) => names.includes(w));
      const last = before[before.length - 1] ?? "";
      if (tint || (noun && /^the$|^both$|^this$|^these$/i.test(before[Math.max(0, before.findIndex((w) => kindsOf(w.toLowerCase())) - 1)] ?? "")) || (said.length && names.includes(last)))
        out.push({ colour: tint?.toLowerCase(), kinds: noun, names: said.length ? said : undefined, turns: TURNS.test(m[1].toLowerCase()), said: line });
    }
  }
  return out;
}
const nameOf = (x: unknown) => {
  try {
    return plain(String(typeof x === "function" ? (x as () => unknown)() : x));
  } catch {
    return "";
  }
};

// ---------- colours ----------
const hsl = (c: string) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 });
/** Is this what people call blue? */
export function looks(c: string, name: string): boolean {
  const want = colour(name);
  if (c === want) return true;
  const [a, b] = [hsl(c), hsl(want)];
  if (/gr[ae]y|silver|white/i.test(name)) return a.s < 0.25;
  if (a.s < 0.25) return false;
  const d = Math.abs(a.h - b.h);
  return Math.min(d, 1 - d) < 0.07;
}
const tintOf = (t: Thing): string => (t as unknown as { tint?: string }).tint ?? "";
const wears = (t: Thing, name: string) => (tintOf(t) ? looks(tintOf(t), name) : false) || t.kind === "own";

// ---------- playing it ----------
type Shot = Map<Thing, number[]>;
const picture = (): Shot => {
  const m: Shot = new Map();
  for (const t of S.things) if (t.visible) {
    t.draw();
    m.set(t, t.mark());
  }
  return m;
};
const looksNow = () => {
  const l: string[] = [numbersNow()];
  for (const t of S.things) if (t.visible) l.push(t.skin());
  return l.join("\n");
};
const differs = (a: number[] | undefined, b: number[] | undefined) => {
  if (!a || !b) return false;
  if (a.length !== b.length) return true;
  const eps = 0.004 * (S.flat ? Math.min(S.box.x[1] - S.box.x[0], S.box.y[1] - S.box.y[0]) / 2 : S.size);
  return a.some((x, i) => Math.abs(x - b[i]) > eps);
};
const list = (l: Thing[]) => {
  const names = l.map((t) => t.tags.map((x) => nameOf(x.text)).find(Boolean)).filter(Boolean);
  return names.length ? ` (${names.slice(0, 4).join(", ")})` : "";
};

/** Play every step and note what is wrong. `tick` lets some time pass. */
export function measure(tick: (dt: number) => void): Problem[] {
  const out: Problem[] = [];
  Object.assign(seen, { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], z: 0, solid: false, wide: false, moved: false });
  const steps = flow.list;
  let before: Shot | null = null;
  const at = (t: Thing) => S.things.indexOf(t);
  steps.forEach((s, i) => {
    let a: Shot, b: Shot;
    try {
      goStep(i, true);
      s.draw?.(0);
      a = picture();
      const [x, moved] = [looksNow(), new Set<Thing>()];
      let other = false;
      const seen = (now: Shot) => now.forEach((m, t) => differs(a.get(t), m) && moved.add(t));
      if (s.draw) {
        for (const p of [0.35, 0.7, 1]) {
          s.draw(p);
          b = picture();
          seen(b);
          other ||= looksNow() !== x;
        }
        // from the beginning again: a step must be able to run twice
        const end = picture();
        s.draw(0);
        const back = picture();
        const adds = [...moved].filter((t) => differs(a.get(t), back.get(t)));
        if (adds.length && !S.alive) out.push({ kind: "adds", step: i, text: `draw adds to a value each time it is called. Work the value out from p, like draw: (p) => (k = 2 * p), so that the step can be played again.` });
        s.draw(1);
        if (adds.length === 0) seen(end);
      }
      // what jumps between two steps
      const words = wordsOf(s);
      if (before && s.draw && !S.alive && !/\b(back|again|start|reset|return|instead|another|other|new|undo|now)\b/i.test(plain(words))) {
        const jumps = [...a].filter(([t, m]) => differs(before!.get(t), m)).map(([t]) => t);
        if (jumps.length) out.push({ kind: "jump", step: i, things: jumps.map(at), text: `at its beginning ${jumps.length > 1 ? "things jump" : `the ${nameFor(jumps[0])} jumps`}: the step before ended somewhere else. Let draw go on from where that one stopped.` });
      }
      if (S.alive) {
        for (let k = 0; k < 10; k++) tick(0.06 / S.slow);
        b = picture();
        seen(b);
        other ||= looksNow() !== x;
      }
      before = picture();
      const eye = shotAt(i);
      extent(before, !!(eye.center || eye.zoom));
      if (s.draw && !moved.size && !other) out.push({ kind: "dead", step: i, text: `draw runs, but nothing on the picture changes. A plain value is read only once: write vector(() => [k, 0]) and { amount: () => k }, not vector([k, 0]) and { amount: k }.` });
      judge(s, i, moved, words, out);
    } catch (e) {
      const x = e as Error;
      if (!/^Step \d/.test(x.message)) x.message = `Step ${i + 1}: ${x.message}`;
      throw x;
    }
  });
  if (!steps.length) extent(picture());
  return out;

  function judge(s: (typeof steps)[number], i: number, moved: Set<Thing>, words: string, into: Problem[]) {
    const here = S.things.filter((t) => t.visible && good(t.mark().slice(0, 3) as never));
    const fresh = new Set(thingsIn(s.show));
    const grids = here.filter((t): t is Path => t instanceof Path && !!t.moves);
    const mover = grids.find((g) => moved.has(g));
    const told = new Set<Thing>();
    for (const c of claims(words)) {
      if (c.grid) {
        if (grids.length && !mover && ![...moved].some((t) => t.kind !== "beads")) {
          into.push({ kind: "grid", step: i, grid: at(grids[0]), text: `it says "${c.said}", but the grid stands still. Let draw change its amount: space(A, { amount: () => k }) and draw: (p) => (k = p).` });
          continue;
        }
        if (c.every && mover) {
          // what stands in space must go along, unless something else shows where it goes
          const left = here.filter((t) => !moved.has(t) && !told.has(t) && !fresh.has(t) && !t.carrier && ["arrow", "shape", "circle", "point", "box", "ball"].includes(t.kind) && !here.some((u) => u !== t && u.kind === t.kind && moved.has(u)));
          if (left.length) still(left, `it says "${c.said}", but the ${left.length > 1 ? "things" : nameFor(left[0])}${list(left)} in it ${left.length > 1 ? "stand" : "stands"} still`);
        }
        continue;
      }
      let l = here;
      if (c.colour) l = l.filter((t) => wears(t, c.colour!));
      if (c.kinds) {
        const k = l.filter((t) => c.kinds!.includes(t.kind));
        if (k.length || !c.colour) l = k;
      }
      if (c.names) {
        const n = l.filter((t) => t.tags.some((x) => c.names!.includes(nameOf(x.text))));
        if (n.length) l = n;
      }
      l = l.filter((t) => t.kind !== "writing" && t.kind !== "own");
      if (!l.length || l.some((t) => moved.has(t))) continue;
      if (!c.turns && l.some((t) => fresh.has(t))) continue;
      l = l.filter((t) => !told.has(t));
      if (l.length) still(l, `it says "${c.said}", but the ${c.colour ? `${c.colour} ` : ""}${nameFor(l[0], !!c.colour)}${l.length > 1 ? "s" : ""}${list(l)} ${l.length > 1 ? "don't" : "doesn't"} move`);
    }
    function still(l: Thing[], text: string) {
      l.forEach((t) => told.add(t));
      into.push({
        kind: "still",
        step: i,
        things: l.map(at),
        grid: mover ? at(mover) : undefined,
        text: `${text}. ${mover ? "They stand in the space that the matrix moves, so let it carry them: space(A, { amount: () => k, carry: [i, j] })." : "Draw them with a function that reads what draw changes, like vector(() => [1 + k, 0])."}`,
      });
    }
    // a colour that isn't there
    for (const m of plain(words).matchAll(new RegExp(`\\b(${COLOURS})\\s+(?:\\w+\\s+)?(${ANY})\\b`, "gi"))) {
      const name = m[1].toLowerCase();
      const all = S.things.filter((t) => t.visible);
      if (all.some((t) => wears(t, name)) || plotted.some((c) => looks(c, name)) || document.getElementById("maths")?.textContent) continue;
      if (into.some((p) => p.step === i && p.kind === "missing")) continue;
      into.push({ kind: "missing", step: i, text: `it names "${m[0]}", but nothing ${name} is on the picture then. Show it, or say what is really there.` });
    }
  }
}
const nameFor = (t: Thing, bare = false) => {
  const kind = { arrow: "arrow", grid: "grid", shape: "shape", circle: "circle", line: "line", point: "point", ball: "ball", box: "box", sheet: "surface" }[t.kind] ?? "thing";
  if (bare) return kind;
  const c = tintOf(t);
  const name = c ? ["blue", "yellow", "green", "red", "purple", "orange", "teal", "pink", "grey"].find((n) => looks(c, n)) : "";
  return `${name ? `${name} ` : ""}${kind}`;
};

// ---------- does it fit? ----------
/** How far everything reached while the steps were played; not where the camera had gone closer. */
const seen = { lo: [0, 0, 0] as P3, hi: [0, 0, 0] as P3, z: 0, solid: false, wide: false, moved: false };
/** These have a size of their own; graphs, grids and planes go on beyond the edge. */
const ENDS = new Set(["arrow", "point", "shape", "box", "ball", "circle", "solid", "spring"]);
const LOOSE = new Set(["line", "angle", "area", "writing", "beads", "trail"]);
export function extent(m: Shot, near = false) {
  if (near) seen.moved = true;
  m.forEach((l, t) => {
    const words = t.kind === "writing";
    if (words && !t.tags.length) return;
    if (!ENDS.has(t.kind) && !words) {
      if (!LOOSE.has(t.kind)) seen.wide = true;
      if (/^(sheet|solid|field|own|ground)$/.test(t.kind)) seen.solid = true;
      if (t.kind !== "line") return;
    }
    if (/^(box|ball|solid)$/.test(t.kind)) seen.solid ||= t.kind !== "ball";
    const pts: number[][] = [];
    if (/^(box|ball|solid)$/.test(t.kind) && l.length === 16) {
      // a body: its middle and how far it sticks out
      const r = [0, 1, 2].map((k) => (t.kind === "ball" ? Math.abs(l[k * 5]) : (Math.abs(l[k]) + Math.abs(l[4 + k]) + Math.abs(l[8 + k])) / 2));
      pts.push([l[12] - r[0], l[13] - r[1], l[14] - r[2]], [l[12] + r[0], l[13] + r[1], l[14] + r[2]]);
    } else for (let i = 0; i + 2 < l.length; i += 3) pts.push(l.slice(i, i + 3));
    if (t.kind === "line" && pts.length > 8) return void (seen.wide = true);
    for (const p of pts) {
      if (!p.every(Number.isFinite)) continue;
      seen.z = Math.max(seen.z, Math.abs(p[2]));
      if (near || t.kind === "line") continue; // lines are often longer than the picture on purpose
      for (const k of [0, 1, 2]) (seen.lo[k] = Math.min(seen.lo[k], p[k])), (seen.hi[k] = Math.max(seen.hi[k], p[k]));
    }
  });
}
const MOST = 2.6;
/** A view that everything fits in; null when the one there is will do. */
export function fit(old: Plan): { plan: Plan; text: string } | null {
  const v = old.view ?? {};
  const some = seen.lo[0] <= seen.hi[0];
  const list = (r: [number, number]) => `[${r.map((n) => +n.toPrecision(4)).join(", ")}]`;
  if (S.flat && seen.z > 0.12 * S.size && !v.deep && !S.bare) return { plan: { ...old, view: { deep: true } }, text: "It uses view2d, but some of it has a height (a third number that is not 0). It is shown in space now: write view3d({ size: … })." };
  if (!S.flat && !S.viewSet && !v.flat && some && seen.z < 1e-6 && !seen.solid) return { plan: { ...old, view: { flat: true } }, text: "Everything lies flat and there was no view, so it is shown in 2D now: write view2d({ x: […], y: […] })." };
  if (!some) return null;
  if (S.flat) {
    const { x, y } = S.box;
    const go = (r: [number, number], k: number): [number, number] => {
      const w = r[1] - r[0];
      const [lo, hi] = [seen.lo[k], seen.hi[k]];
      const step = niceStep(w / 10);
      const next: [number, number] = [...r];
      if (lo < r[0] - 0.02 * w) next[0] = Math.max(r[1] - MOST * w, Math.floor((lo - 0.05 * w) / step) * step);
      if (hi > r[1] + 0.02 * w) next[1] = Math.min(r[0] + MOST * w, Math.ceil((hi + 0.05 * w) / step) * step);
      return next;
    };
    const box = { x: go(x, 0), y: go(y, 1) };
    if (box.x[0] !== x[0] || box.x[1] !== x[1] || box.y[0] !== y[0] || box.y[1] !== y[1])
      return { plan: { ...old, view: { ...v, box } }, text: `Some of the drawing was outside the picture. The view is larger now: view2d({ x: ${list(box.x)}, y: ${list(box.y)} }).` };
    // a small drawing in a large empty view
    if (!seen.wide && !seen.moved && !S.alive && S.box.equal && !v.box && !S.bare) {
      const [w, h] = [0, 1].map((k) => Math.max(seen.hi[k], 0) - Math.min(seen.lo[k], 0));
      const most = Math.max(w / (x[1] - x[0]), h / (y[1] - y[0]));
      if (most > 1e-6 && most < 0.22) {
        const near = (k: number, r: [number, number]): [number, number] => {
          const pad = (0.5 * most * (r[1] - r[0])) / 2;
          const step = niceStep((most * (r[1] - r[0])) / 6);
          return [Math.floor((Math.min(0, seen.lo[k]) - pad) / step) * step, Math.ceil((Math.max(0, seen.hi[k]) + pad) / step) * step];
        };
        const b = { x: near(0, x), y: near(1, y) };
        return { plan: { ...old, view: { ...v, box: b } }, text: `The drawing was very small in a large view. It is closer now: view2d({ x: ${list(b.x)}, y: ${list(b.y)} }).` };
      }
    }
    return null;
  }
  if (!S.sizeSet || v.size) return null;
  const far = Math.max(...[0, 1, 2].flatMap((k) => [S.target[k] - seen.lo[k], seen.hi[k] - S.target[k]]));
  if (far > 1.12 * S.size || (far > 0 && far < 0.27 * S.size && !seen.wide && !seen.moved && !S.alive)) {
    const size = Math.min(MOST * S.size, +(1.12 * far).toPrecision(2));
    return { plan: { ...old, view: { ...v, size } }, text: far > S.size ? `Some of the drawing was outside the picture. The view is larger now: view3d({ size: ${size} }).` : `The drawing was very small in a large view. It is closer now: view3d({ size: ${size} }).` };
  }
  return null;
}

/** What could be done about it; null when there is nothing left to try. */
export function better(p: Problem[], old: Plan): Plan | null {
  const next: Plan = { ...old, carry: [...old.carry] };
  for (const x of p) {
    if (x.kind === "still" && x.grid !== undefined) for (const t of x.things ?? []) if (!next.carry.some((c) => c.thing === t)) next.carry.push({ thing: t, grid: x.grid });
    if (x.kind === "grid" && x.grid !== undefined && !next.amount) next.amount = { grid: x.grid, step: x.step };
  }
  return next.carry.length > old.carry.length || next.amount !== old.amount ? next : null;
}
/** Change the things of a script that has just run. */
export function mend(plan: Plan) {
  if (plan.amount) {
    const g = S.things[plan.amount.grid] as Path | undefined;
    const s = flow.list[plan.amount.step];
    if (g && s) {
      let k = 0;
      const old = s.draw;
      g.o.amount = () => k;
      s.draw = (p) => {
        k = p;
        old?.(p);
      };
      s.secs ??= 3;
    }
  }
  for (const c of plan.carry) {
    const [t, g] = [S.things[c.thing], S.things[c.grid] as Path | undefined];
    if (t && g?.moves) t.carrier = g.moves;
  }
}
