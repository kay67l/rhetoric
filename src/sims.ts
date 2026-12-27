import howto from "./sim/howto.md?raw";
import matrixVector from "./sim/ready/matrix-times-vector.js?raw";
import projectile from "./sim/ready/projectile.js?raw";
import lamps from "./sim/ready/lamps-series-parallel.js?raw";
import slope from "./sim/scenes/slope-at-a-point.js?raw";
import oneLamp from "./sim/scenes/one-lamp-then-two.js?raw";
import inSpace from "./sim/scenes/matrix-in-space.js?raw";
import { READY, readyScript } from "./sim/ready";
import { api, type SimFile, type Track } from "./api";
import { slug } from "./practiceFiles";
import { NOW_FILE } from "./viewing";

/** Live simulations: the agent saves one small script in .rhetoric/sims/ and Rhetoric
 *  runs it in a sealed page beside the agent (src/sim). Rhetoric writes back how it
 *  went in result.md, so that the agent can put its own mistakes right. */
export const SIM_DIR = ".rhetoric/sims";
const RESULT = `${SIM_DIR}/result.md`;

export interface SimWish {
  /** What to show, in the reader's words. */
  topic: string;
  track?: Track;
  /** Also use the page that is open. */
  page?: boolean;
  /** A simulation to change, or to put right. */
  change?: SimFile;
}

/** Ask the agent for a simulation, from anywhere. */
export const startSim = (w: SimWish) => window.dispatchEvent(new CustomEvent<SimWish>("rhetoric-sim", { detail: w }));
/** Show one: the agent's (by file) or a ready-made one (by name). */
export interface SimPick {
  file?: string;
  ready?: string;
}
export const showSim = (p: SimPick = {}) => window.dispatchEvent(new CustomEvent<SimPick>("rhetoric-sim-open", { detail: p }));

const abs = (vaultPath: string) => `${vaultPath.replace(/[\\/]$/, "")}/${SIM_DIR}`;

/** Every command with whole examples, kept up to date with the app. */
export async function writeHowTo() {
  const text = `${howto.trim()}\n\n## Six whole examples\n\nThe first three are made for a tutorial: every step moves the picture. The first one is in 3D. The folder ${EXAMPLES} beside this file has ${READY.length} more; start from the one that is nearest to what you need.\n\n${[inSpace, slope, oneLamp, matrixVector, projectile, lamps].map((c) => `\`\`\`js\n${c.trim()}\n\`\`\``).join("\n\n")}\n`;
  await put(`${SIM_DIR}/HOW-TO.md`, text);
}
const put = async (rel: string, text: string) => {
  if ((await api.readText(rel).catch(() => "")) !== text) await api.writeText(rel, text);
};
const EXAMPLES = "examples";
/** The ready-made ones as files, so that the agent can start from the nearest one. */
export async function writeExamples() {
  await put(`${SIM_DIR}/${EXAMPLES}/matrix-in-space.js`, inSpace);
  await put(`${SIM_DIR}/${EXAMPLES}/slope-at-a-point.js`, slope);
  await put(`${SIM_DIR}/${EXAMPLES}/one-lamp-then-two.js`, oneLamp);
  for (const r of READY) await put(`${SIM_DIR}/${EXAMPLES}/${r.id}.js`, await readyScript(r.id));
}
export const exampleFile = (vaultPath: string, id: string) => `${abs(vaultPath)}/${EXAMPLES}/${id}.js`;

/** Standing rules, read by the agent when it starts. */
export function simRules(vaultPath: string) {
  const dir = abs(vaultPath);
  return (
    `You can also build live simulations that the user watches and plays with beside this terminal. When they ask you to simulate, animate or visualise something, or to show it moving or in 3D, first read ${dir}/HOW-TO.md (every command, with examples), then save one JavaScript file as ${dir}/<short-name>.js. ` +
    `It runs the moment you save it. Then read ${dir}/result.md, which says OK or what went wrong, and fix the file until it says OK. Make it 3D unless the idea is flat. Never answer such a request with an HTML page, a Python script or only words. To explain or solve something on paper, use the whiteboard instead.`
  );
}

/** Does this topic live in space? Then a flat picture leaves out what matters. */
export const spatial = (topic: string) =>
  /\b3[- ]?d\b|three[- ]dimension|vector|matri|determinant|eigen|\bspan\b|\bbasis\b|\brank\b|linear (transformation|algebra|independence)|row (operation|reduction)|gauss|systems? of (linear )?equations|cross product|\bplanes?\b|\bspace\b|surface|solid|volume|partial derivative|gradient|multivariable|multiple integral|double integral|triple integral|divergence|\bcurl\b|flux|\bfields?\b|magnet|torque|\bmoments?\b|couple|rigid bod|angular|gyro|equilibrium|orbit|gravitation|project(ion|ed)|isometric|orthographic|cylind|spher|\bcones?\b|crystal|molecul|lattice|electromagnet|solenoid|\bcoils?\b|transformer|motor|generator/i.test(topic) &&
  !/projectile|field of (study|numbers)|space complexity|state space/i.test(topic);
export const IN_SPACE = "matrix-in-space";

/** The commands in a few lines, for a model that doesn't open the guide. */
export const SHORT =
  "In short: title(text, about); view3d({size}) or view2d({x:[a,b], y:[a,b]}); z is up; any value may be a function, which is asked again for every picture; " +
  "vector(v,{from,label,color}) point(p,{drag}) line([p,q]) curve(u=>[x,y,z],{from,to}) graph(x=>y) surface((x,y)=>z) plane polygon box(centre,[a,b,c]) ball(centre,r) cylinder(a,b,r) spring(a,b) angle(corner,a,b) space(M,{amount:()=>k,carry:[things that go along]}) field((x,y,z)=>[..]) trail(thing); " +
  'slider("Name",{min,max,value,unit}) works as a number; toggle choice button matrix("$A$",[[..]]); readout("Name",()=>number,"unit") plot("Name",{lines:{a:()=>..}}) formula(()=>"$..$"); write("$..$",{at:"top right"}); steps([{say,ask,show:[..],hide:[..],flash,center,zoom,secs,draw:p=>..}]); every((t,dt)=>..); ' +
  "body({at,vel,mass,force:b=>[..],floor}) forces(b,{Weight:()=>[..]}) collide world solve pendulum; circuit() with battery resistor lamp ac capacitor inductor diode switch wire ammeter voltmeter between two points; mul add scale dot cross det inverse eigen rad fmt tex.";

const TEACH =
  "Make it teach with steps([...]): 1) open with the question this idea answers; 2) one small case with whole numbers, and say what to watch; 3) ask me to predict what happens when one thing changes, before the step that shows it; " +
  "4) say the rule in plain words; 5) only then the symbols, each tied to something on screen; 6) for every step say what happens and why, never only what; 7) end with one new thing to try. Short plain sentences. Name anything you leave out, such as friction.";

const LOOK =
  "Give me at least one slider or something to drag, and live numbers for the quantities that matter. Use real units and real physics.";

/** The whole request. It spells out every path, so that it works with any agent and with small models. */
export function simPrompt(vaultPath: string, w: SimWish, file: string) {
  const dir = abs(vaultPath);
  const now = `${vaultPath.replace(/[\\/]$/, "")}/${NOW_FILE}`;
  const check =
    `When it is saved, wait a few seconds and read ${dir}/result.md: it says whether ${file} ran, which line went wrong, and where the picture doesn't do what your words say. Fix the file until it says OK, and check the numbers against the theory. ` +
    `Don't write the code in the chat; when it runs, tell me in one line what to try first.`;
  const deep = `Example of a whole film in 3D: ${exampleFile(vaultPath, IN_SPACE)}.`;
  if (w.change) {
    return (
      `Change the live simulation in ${dir}/${file}: ${w.topic.trim()}\n\n` +
      `Read that file first, and ${dir}/HOW-TO.md, which lists every command you may use. Then save the whole changed file under the same name; it runs again as soon as you save it. Keep what already works.${/\b3-?d\b|in space/i.test(w.topic) ? ` ${deep}` : ""} ${check}`
    );
  }
  return (
    `Build me a live simulation of this: ${w.topic.trim()}\n\n` +
    (w.page ? `It is about the page I have open: read ${now} first, and use that page's symbols and numbers.\n\n` : "") +
    `It plays in a window beside you as soon as you save the file. Do this: read ${dir}/HOW-TO.md, which lists every command and has examples. Then use your file-writing tool to save one JavaScript file: ${dir}/${file}. ` +
    `Use only the commands in that guide: no import, no HTML, no Python. ${spatial(w.topic) ? `This lives in space, so use view3d, with arrows and points of three numbers [x, y, z] and at least one move of the camera. ${deep}` : `Make it 3D whenever the idea has depth, with things that really move; make it 2D only if the idea is flat.`} Whatever the words say must happen on the screen in that same step. ${LOOK}\n\n${TEACH}\n\n${SHORT}\n\n${check}`
  );
}

export type Wrong = "words" | "space" | "flat" | "see" | { say: string };
/** What the reader says is wrong with a film, in words that a small model can work with. */
export function wrongWords(w: Wrong, n: SimNews | null, step: { i: number; text: string } | null): string {
  const at = step ? ` I was at step ${step.i + 1}, which says: "${step.text.replace(/\s+/g, " ").slice(0, 220)}".` : "";
  const seen = n?.warnings?.length ? ` Rhetoric noticed this: ${n.warnings.join(" ")}` : "";
  if (w === "words")
    return (
      `the picture doesn't do what the words say.${at}${seen} Go through steps([...]) one by one. For each sentence, find the thing it talks about and check that show, flash or draw of that same step does exactly that to exactly that thing. ` +
      `What moves must be drawn with a function: vector(() => [1 + k, 0]), not vector([1 + k, 0]). What a matrix moves goes into carry: space(A, { amount: () => k, carry: [i, j, box] }). A colour in the words must be the colour on the screen.`
    );
  if (w === "space")
    return (
      `make it 3D.${at} Use view3d({ size: ... }) instead of view2d, with z up. Give every point and arrow three numbers, and let the third one mean something (a 3×3 matrix instead of a 2×2 one, a plane instead of a line, a solid instead of a flat shape). ` +
      `Move the camera in at least two steps, so that I see the depth. Change the words and the formulas so that they fit the new picture.`
    );
  if (w === "flat") return `make it flat: use view2d({ x: [a, b], y: [a, b] }) and points of two numbers, because the depth only gets in the way here.${at} Keep the steps and what they show.`;
  if (w === "see")
    return `it is hard to see what matters.${at} Show fewer things at a time and hide what is no longer needed. Make the view fit the drawing (size, or x and y), go closer with center and zoom where something small happens, keep labels short, and give things that are near each other different colours.`;
  return `${w.say.trim()}.${at}`;
}

/** A file name nobody has yet. */
export function freeName(base: string, have: SimFile[]) {
  const taken = new Set(have.map((s) => s.file.toLowerCase()));
  for (let i = 1; ; i++) {
    const f = `${base}${i > 1 ? `-${i}` : ""}.js`;
    if (!taken.has(f)) return f;
  }
}
export function nameFor(topic: string, have: SimFile[]) {
  const base = slug(topic.replace(/^\s*(please\s+)?(simulate|animate|show me|visuali[sz]e|make|build)\s+(an?|the)?\s*/i, "")).split("-").slice(0, 6).join("-") || "simulation";
  return freeName(base, have);
}

export interface SimNews {
  /** "step": a part of an explanation begins; "end": the last one is over. */
  type: "ready" | "report" | "error" | "broken" | "picture" | "step" | "end";
  i?: number;
  n?: number;
  text?: string;
  message?: string;
  line?: number;
  warnings?: string[];
  /** What Rhetoric changed by itself so that the picture does what the words say. */
  mended?: string[];
  /** Steps whose picture still doesn't do what the words say, counted from 1. */
  off?: number[];
  numbers?: Record<string, string>;
  t?: number;
  flat?: boolean;
  url?: string;
}

/** Tell the agent how its script did. */
export function writeResult(file: string, n: SimNews) {
  const bad = n.type !== "report";
  const nums = Object.entries(n.numbers ?? {});
  const out = [`# ${file}: ${bad ? "ERROR" : n.warnings?.length ? "it runs, but fix these" : "OK"}`, "", `Run at ${new Date().toLocaleTimeString([], { hour12: false })}.`];
  if (bad) out.push("", `${n.line ? `Line ${n.line}: ` : ""}${n.message}`, "", `Fix ${file} and save it again. HOW-TO.md in this folder lists every command.`);
  if (n.warnings?.length) out.push("", ...n.warnings.map((w) => `- ${w}`));
  if (!bad && n.mended?.length) out.push("", `Rhetoric put this right by itself while it plays${n.warnings?.length ? "; do it in the file too" : ", so you can leave the file as it is. Do it right in the next one"}:`, "", ...n.mended.map((w) => `- ${w}`));
  if (nums.length) out.push("", `Numbers on the user's screen after ${(n.t ?? 0).toFixed(1)} s:`, "", ...nums.map(([k, v]) => `- ${k}: ${v}`));
  return api.writeText(RESULT, out.join("\n") + "\n").catch(() => undefined);
}

// ---------- what to ask for ----------
const TOPICS: [RegExp, string[]][] = [
  [/draw|draft|cad|graphic/i, ["First angle and third angle projection of an L-shaped block", "How an isometric view is made from a cube", "A cone cut by a turning plane: circle, ellipse, parabola", "Unfolding a cylinder into a flat sheet"]],
  [/electr|circuit|electronic/i, ["Kirchhoff's laws in a circuit with two loops", "Thevenin equivalent: the same current in the load", "Resonance in an RLC circuit", "How a transformer changes the voltage", "Three-phase voltages"]],
  [/mechan|physic|static|dynamic/i, ["Moments on a beam with two supports", "A pulley with two weights", "Forces on a car going round a banked curve", "A block and a spring with friction", "Centre of mass of two bodies"]],
  [/calcul|differen|integral/i, ["The derivative as the slope of a shrinking step", "The area under a curve from thin strips", "A solid made by turning a curve", "Taylor series closing in on sin x"]],
  [/math|algebra|matri|vector|trig|geometry/i, ["A matrix times a vector", "The cross product of two vectors", "Row operations on three planes that meet in a point", "The unit circle and sin, cos and tan", "Multiplying complex numbers turns and stretches"]],
  [/program|comput|logic|digital|algorithm|data/i, ["How bubble sort and quicksort move the bars", "A half adder and a full adder", "Binary search closing in", "How a stack and a queue differ"]],
  [/\bai\b|artificial|machine|neural|learning/i, ["A neural network with one hidden layer", "k-means finding three groups of points", "How the learning rate changes gradient descent"]],
  [/environ|climate|energy|earth/i, ["The greenhouse effect with rays and gases", "The water cycle", "How a wind turbine's power grows with wind speed"]],
];
const COMMON = ["A matrix times a vector", "Forces on a block that slides down a slope", "Current in series and parallel circuits", "The unit circle and sin, cos and tan"];
/** Which of the subjects with ready-made simulations a topic belongs to; "" when it is another one. */
export function subjectOf(t: Track | undefined, topic: string): string {
  const said = `${topic} ${t?.name ?? ""} ${t?.id ?? ""}`;
  if (/draw(ing|ings)|draft|\bcad\b|projection|isometric/i.test(said)) return "Drawing";
  if (/electr|circuit|capacit|induct|resistor|kirchhoff|voltage/i.test(said)) return "Electricity";
  if (/mechan|statics|dynamics|friction|momentum|newton/i.test(said)) return "Mechanics";
  if (/math|algebra|matri|vector|calcul|geometr|trig|equation|statistic|probab/i.test(said)) return "Maths";
  return "";
}
/** Topics to start from, for this Track. */
export function topicsFor(t?: Track): string[] {
  const hit = t && TOPICS.find(([r]) => r.test(`${t.name} ${t.id}`));
  return hit ? hit[1] : COMMON;
}
