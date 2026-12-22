/** The live board: the agent writes one small Markdown file per step into
 *  .rhetoric/board/<topic>/ and Rhetoric shows each one as soon as it is saved.
 *  (See src-tauri/src/board.rs. A single .rhetoric/board.md works too.) */
export const BOARD_FILE = ".rhetoric/board.md";
export const BOARD_DIR = ".rhetoric/board";

const absBoard = (vaultPath: string) => `${vaultPath.replace(/[\\/]$/, "")}/${BOARD_DIR}`;

const FORMAT =
  "Use Markdown, LaTeX for maths ($...$ inline, $$...$$ on its own line), ```mermaid blocks (flowchart TD, short labels) for flowcharts, and inline <svg viewBox=\"...\"> for graphs, geometry, vectors and circuits";

/** Standing rules, read by the agent when it starts. */
export function boardRules(vaultPath: string) {
  const dir = absBoard(vaultPath);
  return (
    `You have a whiteboard. You draw on it by saving files with your file-writing tool: the user sees every file you save in ${dir}/<topic>/ appear on a whiteboard beside this terminal within a second. ` +
    `Never say you can't see or use the board, and never ask the user what is on it: you are the one who writes on it. ` +
    `When the user asks you to explain, solve, derive, prove or draw something, or says "the board" or "whiteboard", pick a short folder name for the topic and save one file per step: ` +
    `${dir}/<topic>/01.md starts with "# Title", then 02.md, 03.md and so on each start with "## Step n: what we do" and a one-line reason; the last one is "## Answer". ` +
    `Save each step before you work on the next, so the user can follow live. Use a new folder for a new problem. ${FORMAT}. ` +
    `To see what is on the board now, read the newest folder in ${dir}. Keep the terminal reply to one line, e.g. "Done, see the board".`
  );
}

/** Added to a request that should be answered on the board. It repeats where to
 *  write, so it works with any agent and with small models that skip their rules. */
export function onBoard(vaultPath: string) {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const dir = `${absBoard(vaultPath)}/${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  return (
    ` Write your explanation on my whiteboard. You do that by saving files with your write tool; each file shows on the whiteboard as soon as you save it. ` +
    `Save ${dir}/01.md (start it with "# " and a title), then ${dir}/02.md, ${dir}/03.md and so on, one step per file, each starting with "## Step n: what we do". ` +
    `Save each step before starting the next, and finish with a file that starts with "## Answer". ${FORMAT}. Don't write the explanation in the chat; just say "Done" there.`
  );
}

/** Marks a request to be answered on the board; the app swaps it for onBoard(). */
export const ON_BOARD = " [on-board]";

/** Open the board (beside the agent) before asking the agent to explain something. */
export const openBoard = () => window.dispatchEvent(new Event("rhetoric-board-open"));
