let ready: Promise<typeof import("mermaid").default> | null = null;
function load() {
  ready ??= import("mermaid").then((m) => {
    m.default.initialize({ startOnLoad: false, theme: "neutral", look: "handDrawn", fontFamily: "Caveat Variable, cursive", securityLevel: "strict" });
    return m.default;
  });
  return ready;
}
let n = 0;

/** Turn the ```mermaid blocks inside `root` into drawings, in place. */
export async function drawDiagrams(root: HTMLElement) {
  const blocks = [...root.querySelectorAll<HTMLElement>("pre > code.language-mermaid")];
  if (!blocks.length) return;
  const m = await load();
  for (const code of blocks) {
    const pre = code.parentElement!;
    const box = document.createElement("div");
    try {
      box.innerHTML = (await m.render(`board-d${++n}`, code.textContent ?? "")).svg;
    } catch {
      box.textContent = "This diagram has a mistake in it. Ask the agent to fix it.";
    }
    box.className = `board-diagram ${pre.className}`.trim();
    pre.replaceWith(box);
  }
}
