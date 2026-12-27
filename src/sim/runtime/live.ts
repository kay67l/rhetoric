import { parse, type Node } from "acorn";

/** The mistake agents make most: `let k = 0; vector([k, 0])` reads k once, so the arrow never
 *  moves although a step changes k later. This writes `vector(() => [k, 0])` for them. It is only
 *  used when a picture stands still that should move, and only kept when that helps. */

type Any = Record<string, unknown>;
type N = Node & Any;
const isNode = (x: unknown): x is N => !!x && typeof x === "object" && typeof (x as Any).type === "string";
const isFunction = (n: N) => /Function/.test(n.type);
function* kids(n: N): Generator<[string, N]> {
  for (const [k, v] of Object.entries(n)) {
    if (k === "loc") continue;
    if (isNode(v)) yield [k, v];
    else if (Array.isArray(v)) for (const x of v) if (isNode(x)) yield [k, x];
  }
}
/** Names that are read in here; `deep`: also inside functions. */
function reads(n: N, deep: boolean, out = new Set<string>()): Set<string> {
  if (n.type === "Identifier") return out.add(n.name as string);
  if (!deep && isFunction(n)) return out;
  for (const [k, c] of kids(n)) {
    if (n.type === "MemberExpression" && k === "property" && !n.computed) continue;
    if (n.type === "Property" && k === "key" && !n.computed) continue;
    reads(c, deep, out);
  }
  return out;
}

/** Commands whose arguments may be functions. */
const DRAWS = new Set("vector arrow point dot3d line segment polygon parallelogram parallelepiped plane box ball sphere cylinder cone spring circle angle space flow label write readout formula".split(" "));
/** Commands that make something: what they give is a thing, not a number to work out again. */
const MAKES = new Set([...DRAWS, ..."curve graph surface area field trail ground group body world solve pendulum pulley circuit slider toggle checkbox choice select button matrix plot steps title about say view2d view3d every forces collide".split(" ")]);
const OPTIONS = new Set("color label opacity width from amount radius size rotate normal through turns height dashed at glow".split(" "));

export function makeLive(source: string): string {
  let tree: N;
  try {
    tree = parse(source, { ecmaVersion: "latest", sourceType: "script", allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true }) as unknown as N;
  } catch {
    return source;
  }
  // what a function changes later on
  const lets = new Set<string>();
  const changed = new Set<string>();
  const objects = new Set<string>();
  const top = (tree.body as N[]) ?? [];
  for (const s of top) if (s.type === "VariableDeclaration") for (const d of s.declarations as N[]) {
    const id = d.id as N;
    if (id.type !== "Identifier") continue;
    if (s.kind !== "const") lets.add(id.name as string);
    if (isNode(d.init) && /^(Object|Array)Expression$/.test(d.init.type)) objects.add(id.name as string);
  }
  const look = (n: N, inside: boolean) => {
    if (inside && (n.type === "AssignmentExpression" || n.type === "UpdateExpression")) {
      const to = (n.left ?? n.argument) as N;
      if (to.type === "Identifier" && lets.has(to.name as string)) changed.add(to.name as string);
      let o = to;
      while (o.type === "MemberExpression") o = o.object as N;
      if (o !== to && o.type === "Identifier" && objects.has(o.name as string)) changed.add(o.name as string);
      if (to.type === "ArrayPattern") for (const e of to.elements as N[]) if (e?.type === "Identifier" && lets.has(e.name as string)) changed.add(e.name as string);
    }
    for (const [, c] of kids(n)) look(c, inside || isFunction(n));
  };
  look(tree, false);
  if (!changed.size) return source;

  // values worked out once from those
  const again = new Map<string, N>();
  const called = (n: N): string[] => [...(n.type === "CallExpression" && (n.callee as N).type === "Identifier" ? [(n.callee as N).name as string] : []), ...[...kids(n)].flatMap(([, c]) => (isFunction(c) ? [] : called(c)))];
  const moves = (n: N) => [...reads(n, false)].some((x) => changed.has(x) || again.has(x));
  for (const s of top) if (s.type === "VariableDeclaration") for (const d of s.declarations as N[]) {
    const [id, init] = [d.id as N, d.init as N | null];
    if (id.type !== "Identifier" || !init || isFunction(init) || changed.has(id.name as string) || init.type === "Identifier") continue;
    if (moves(init) && !called(init).some((c) => MAKES.has(c))) again.set(id.name as string, init);
  }

  /** The source of a piece, with those values worked out again wherever they are read. */
  const text = (n: N): string => {
    const cuts: { from: number; to: number; text: string }[] = [];
    const go = (x: N, parent?: N, key?: string) => {
      if (x.type === "Identifier" && again.has(x.name as string)) {
        if (parent?.type === "MemberExpression" && key === "property" && !parent.computed) return;
        if (parent?.type === "Property" && key === "key") return;
        cuts.push({ from: x.start, to: x.end, text: parent?.type === "Property" && parent.shorthand ? `${x.name}: __again_${x.name}()` : `__again_${x.name}()` });
        return;
      }
      for (const [k, c] of kids(x)) go(c, x, k);
    };
    go(n);
    return stitch(source.slice(n.start, n.end), cuts, n.start);
  };
  const edits: { from: number; to: number; text: string }[] = [];
  const wrap = (n: N) => {
    if (isFunction(n)) {
      const t = text(n);
      if (t !== source.slice(n.start, n.end)) edits.push({ from: n.start, to: n.end, text: t });
    } else if (moves(n)) edits.push({ from: n.start, to: n.end, text: `() => (${text(n)})` });
  };
  const options = (o: N, only: Set<string>) => {
    for (const p of o.properties as N[]) {
      if (p.type !== "Property" || p.computed || p.method) continue;
      const key = String((p.key as N).name ?? (p.key as N).value);
      if (!only.has(key)) continue;
      if (p.shorthand) {
        if (moves(p.value as N)) edits.push({ from: p.start, to: p.end, text: `${key}: () => (${text(p.value as N)})` });
      } else wrap(p.value as N);
    }
  };
  const SAID = new Set(["say", "ask"]);
  const visit = (n: N) => {
    if (isFunction(n)) return;
    if (n.type === "CallExpression" && (n.callee as N).type === "Identifier") {
      const name = (n.callee as N).name as string;
      const args = n.arguments as N[];
      if (DRAWS.has(name)) {
        args.forEach((a) => (a.type === "ObjectExpression" ? options(a, OPTIONS) : a.type === "Literal" || a.type === "SpreadElement" ? undefined : wrap(a)));
        return;
      }
      if (name === "steps" && args[0]?.type === "ArrayExpression") {
        for (const s of args[0].elements as N[]) if (s?.type === "ObjectExpression") options(s, SAID);
        return;
      }
    }
    for (const [, c] of kids(n)) visit(c);
  };
  visit(tree);
  for (const s of top) if (s.type === "VariableDeclaration") {
    const mine = (s.declarations as N[]).filter((d) => again.get((d.id as N).name as string) === d.init);
    if (mine.length) edits.push({ from: s.end, to: s.end, text: mine.map((d) => `;const __again_${(d.id as N).name} = () => (${text(d.init as N)});`).join("") });
  }
  return stitch(source, edits, 0);
}
function stitch(s: string, cuts: { from: number; to: number; text: string }[], at: number) {
  let out = s;
  for (const c of [...cuts].sort((a, b) => b.from - a.from || b.to - a.to)) out = out.slice(0, c.from - at) + c.text + out.slice(c.to - at);
  return out;
}
