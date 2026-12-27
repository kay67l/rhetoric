/** Formulas in a script need two backslashes ("$\\vec{a}$"). Written with one, JavaScript eats it
 *  and "$\vec{a}$" becomes nonsense, so it is put back before the script is read. */

const WORDS = new Set(
  ("alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega " +
    "Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega frac dfrac tfrac cfrac sqrt vec hat bar dot ddot tilde overline underline overrightarrow overbrace underbrace widehat " +
    "text textbf textit textcolor color colorbox boxed mathbf mathrm mathit mathbb mathcal mathsf boldsymbol bm operatorname cdot cdots ldots vdots ddots dots times div pm mp ast star circ bullet " +
    "leq geq neq le ge ne approx equiv sim simeq cong propto ll gg to rightarrow leftarrow Rightarrow Leftarrow leftrightarrow Leftrightarrow longrightarrow implies iff mapsto uparrow downarrow " +
    "sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln exp lim max min det dim ker gcd sum prod int iint iiint oint partial nabla infty forall exists in notin subset subseteq cup cap emptyset setminus " +
    "begin end left right big Big bigg Bigg langle rangle lfloor rfloor lceil rceil vert Vert lvert rvert lVert rVert mid parallel perp angle triangle square quad qquad hspace phantom prime degree ell hbar Re Im " +
    "displaystyle textstyle binom not therefore because tag hline stackrel overset underset mathring lbrace rbrace checkmark").split(" "),
);
/** Does this begin with the name of something in a formula? The whole name counts: \nabla isn't a new line and "abla". */
const command = (s: string) => {
  const m = /^[A-Za-z]+/.exec(s)?.[0];
  return !!m && WORDS.has(m);
};

/** The string or template that begins at i, put right, and where it ends. */
function piece(s: string, i: number, raw: boolean): { to: number; text: string } {
  const q = s[i];
  let j = i + 1;
  const parts: { text: string; code: boolean }[] = [{ text: "", code: false }];
  while (j < s.length && s[j] !== q) {
    if (s[j] === "\\") {
      parts[parts.length - 1].text += s.slice(j, j + 2);
      j += 2;
    } else if (q === "`" && s[j] === "$" && s[j + 1] === "{") {
      const end = braces(s, j + 2);
      parts.push({ text: "${" + mendFormulas(s.slice(j + 2, end)) + "}", code: true }, { text: "", code: false });
      j = end + 1;
    } else if (q !== "`" && s[j] === "\n") break; // it isn't a string after all
    else parts[parts.length - 1].text += s[j++];
  }
  const said = parts.map((p) => (p.code ? "0" : p.text)).join("");
  // one backslash and the name of something in a formula: whoever wrote it meant all of them as they stand
  const one = !raw && said.includes("$") && [...said.matchAll(/\\+/g)].some((m) => m[0].length === 1 && command(said.slice(m.index + 1)));
  const text = parts.map((p) => (p.code || !one ? p.text : doubled(p.text, q))).join("");
  return { to: Math.min(s.length, j + 1), text: q + text + (s[j] === q ? q : "") };
}
function doubled(t: string, q: string) {
  let out = "";
  let i = 0;
  while (i < t.length) {
    if (t[i] !== "\\") {
      out += t[i++];
      continue;
    }
    let n = 1;
    while (t[i + n] === "\\") n++;
    const next = t[i + n] ?? "";
    const known = command(t.slice(i + n));
    const keep = n === 1 ? next === q || next === "$" || next === "`" || (next === "n" && !known) : n !== 2 || known; // \\vec beside \vec is right already
    out += "\\".repeat(keep ? n : 2 * n);
    if (n % 2 && next) (out += next), i++;
    i += n;
  }
  return out;
}
/** Where the bracket is that closes what begins at i. */
function braces(s: string, from: number) {
  let deep = 1;
  let i = from;
  while (i < s.length) {
    const c = s[i];
    if (c === "'" || c === '"' || c === "`") i = skip(s, i);
    else {
      if (c === "{") deep++;
      if (c === "}" && --deep === 0) return i;
      i++;
    }
  }
  return i;
}
function skip(s: string, from: number) {
  const q = s[from];
  let i = from + 1;
  while (i < s.length && s[i] !== q) {
    if (s[i] === "\\") i += 2;
    else if (q === "`" && s[i] === "$" && s[i + 1] === "{") i = braces(s, i + 2) + 1;
    else if (q !== "`" && s[i] === "\n") return i;
    else i++;
  }
  return i + 1;
}

const PATTERN = /^\/(?:\\.|\[(?:\\.|[^\]\n])*\]|[^/\\\n[])+\//;
export function mendFormulas(s: string): string {
  if (!s.includes("\\")) return s;
  let out = "";
  let i = 0;
  const copy = (to: number) => {
    out += s.slice(i, to);
    i = to;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") {
      const e = s.indexOf("\n", i);
      copy(e < 0 ? s.length : e);
    } else if (c === "/" && s[i + 1] === "*") {
      const e = s.indexOf("*/", i + 2);
      copy(e < 0 ? s.length : e + 2);
    } else if (c === "/" && /[(,=:[!&|?{};\n]\s*$/.test(out.slice(-20)) && PATTERN.test(s.slice(i, i + 400))) copy(i + PATTERN.exec(s.slice(i, i + 400))![0].length); // a pattern, not a sum
    else if (c === '"' || c === "'" || c === "`") {
      const p = piece(s, i, c === "`" && /String\.raw\s*$/.test(out.slice(-14)));
      out += p.text;
      i = p.to;
    } else copy(i + 1);
  }
  return out;
}

/** The other way round: \\vec in a formula would be a new row and the word "vec". */
export const oneBackslash = (tex: string) => (/\\begin\s*\{/.test(tex) ? tex : tex.replace(/\\\\([A-Za-z]+)/g, (all, w: string) => (WORDS.has(w) ? `\\${w}` : all)));
