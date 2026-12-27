import { api } from "./api";

/** Reads the lines of a film aloud, one at a time, with the voice of the computer. */

const GREEK = "alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|rho|sigma|tau|phi|omega|Delta|Sigma|Omega|Phi|infty";
/** A formula the way someone would say it. Good enough for one line; not a whole derivation. */
function spokenMaths(t: string): string {
  let s = t.replace(/\\(?:text)?color\{[^}]*\}/g, "").replace(/\\(?:mathbf|mathrm|text|vec|hat|bar|left|right|displaystyle|quad|qquad|,|;|!)/g, " ");
  for (let i = 0; i < 4; i++) s = s.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, " $1 over $2 ").replace(/\\sqrt\{([^{}]*)\}/g, " the square root of $1 ");
  return s
    .replace(/\\begin\{[^}]*\}[\s\S]*?\\end\{[^}]*\}/g, " this matrix ")
    .replace(/\^\{?2\}?(?!\d)/g, " squared ")
    .replace(/\^\{?3\}?(?!\d)/g, " cubed ")
    .replace(/\^\{?-1\}?/g, " inverse ")
    .replace(/\^\{([^}]*)\}|\^(\S)/g, " to the $1$2 ")
    .replace(/_\{([^}]*)\}|_(\S)/g, " $1$2 ")
    .replace(/\\(?:cdot|times)/g, " times ")
    .replace(/\\div/g, " divided by ")
    .replace(/\\(?:approx)/g, " is about ")
    .replace(/\\neq?/g, " is not ")
    .replace(/\\leq?|\\geq?/g, (m) => (m.startsWith("\\l") ? " is at most " : " is at least "))
    .replace(/\\pm/g, " plus or minus ")
    .replace(/\\(?:to|rightarrow)/g, " goes to ")
    .replace(/\\circ/g, " degrees ")
    .replace(new RegExp(`\\\\(${GREEK})\\b`, "g"), (_, g: string) => ` ${g === "infty" ? "infinity" : g.toLowerCase()} `)
    .replace(/=/g, " equals ")
    .replace(/\+/g, " plus ")
    .replace(/(^|[\s(=])[-−]\s*(?=[\w(])/g, "$1 minus ")
    .replace(/[-−]/g, " minus ")
    .replace(/\\([a-zA-Z]+)/g, " $1 ")
    .replace(/[{}\\&]/g, " ");
}
export const aloud = (text: string) =>
  text
    .replace(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g, (_, a, b) => spokenMaths(a ?? b))
    .replace(/[*_`#]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:?!])/g, "$1")
    .trim();

let turn = 0;
/** Stop talking. */
export function hush() {
  turn++;
  window.speechSynthesis?.cancel();
  void api.voiceQuiet().catch(() => undefined);
}
/** Resolves with true when it was said to the end, false when something else came between. */
export async function narrate(text: string): Promise<boolean> {
  const mine = ++turn;
  const say = aloud(text);
  if (!say) return true;
  const s = window.speechSynthesis;
  if (s && s.getVoices().length) {
    s.cancel();
    await new Promise<void>((done) => {
      const u = new SpeechSynthesisUtterance(say);
      u.onend = u.onerror = () => done();
      s.speak(u);
    });
    return mine === turn;
  }
  await api.voiceQuiet().catch(() => undefined);
  if (mine !== turn) return false;
  await api.voiceSpeak(say);
  for (;;) {
    await new Promise((r) => setTimeout(r, 200));
    if (mine !== turn) return false;
    if (!(await api.voiceSpeaking().catch(() => false))) return mine === turn;
  }
}
