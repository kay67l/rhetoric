import type { Terminal } from "@xterm/xterm";

/** Getting a request into an agent's own text box, reliably.
 *  Agents take anything from one to fifteen seconds to start, and drop what is
 *  typed before that. So: wait until the agent is ready, paste, check that the
 *  text really arrived, and only then press Enter. */
export interface AgentTerm {
  term: Terminal;
  lastOutput: number; // when the terminal last printed something
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const letters = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, "");

/** What the terminal shows, and what has scrolled away above it. Two long requests in a row often end in the same
 *  words: on the screen alone the new one takes the place of the old one, and it looks as if nothing had arrived. */
function textOf(term: Terminal) {
  const b = term.buffer.active;
  let out = "";
  for (let y = Math.max(0, b.length - 6000); y < b.length; y++) out += (b.getLine(y)?.translateToString(true) ?? "") + "\n";
  return out;
}
const pastes = (s: string) => (s.match(/\[pasted/gi) ?? []).length;

/** Agents switch on "bracketed paste" when their text box is ready. Some Windows
 *  consoles hide that signal, so a terminal that has gone quiet counts as well. */
export async function agentReady(s: AgentTerm, startedAt: number, windows: boolean) {
  for (;;) {
    const now = Date.now();
    const printed = s.lastOutput > startedAt;
    const quiet = now - s.lastOutput;
    if (printed && s.term.modes.bracketedPasteMode && quiet > 400) return true;
    if (windows && printed && now - startedAt > 4000 && quiet > 1500) return true;
    if (now - startedAt > 30000) return false;
    await sleep(100);
  }
}

/** Pastes the text into the agent's box. True once it can be seen there. */
export async function pasteToAgent(s: AgentTerm, text: string, write: (data: string) => Promise<unknown>, tries: number) {
  const clean = text.replace(/\r\n?/g, "\n").trim();
  const key = letters(clean);
  const head = key.slice(0, 24);
  const tail = key.slice(-24);
  for (let i = 0; i < tries; i++) {
    const before = textOf(s.term);
    const had = letters(before);
    await write(s.term.modes.bracketedPasteMode ? `\x1b[200~${clean}\x1b[201~` : clean);
    for (let t = 0; t < 20; t++) {
      await sleep(100);
      const now = textOf(s.term);
      const has = letters(now);
      const count = (hay: string, needle: string) => hay.split(needle).length - 1;
      if (pastes(now) > pastes(before) || count(has, head) > count(had, head) || count(has, tail) > count(had, tail)) {
        await sleep(200);
        return true;
      }
    }
  }
  return false;
}
