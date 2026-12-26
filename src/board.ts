/** The live board: the agent writes one small Markdown file per step into
 *  .rhetoric/board/<topic>/ and Rhetoric shows each one as soon as it is saved.
 *  (See src-tauri/src/board.rs. A single .rhetoric/board.md works too.) */
export const BOARD_FILE = ".rhetoric/board.md";
export const BOARD_DIR = ".rhetoric/board";

const absBoard = (vaultPath: string) => `${vaultPath.replace(/[\\/]$/, "")}/${BOARD_DIR}`;

/** How to explain an idea. It follows the teachers people learn the most from:
 *  first the need and one small case you can see, the symbols last, and a reason
 *  for every step. The long version is the "teach-like-the-best" skill. */
export const TEACH =
  "Explain it in this order. 1) Start with the question this idea answers, in one or two sentences. 2) Show one small case with real numbers as a picture or a moving simulation, and say what to watch. " +
  "3) Ask me to predict what happens when one thing changes, then stop and wait for my answer. 4) Say the rule in plain words. 5) Only then write the symbols, and tie each symbol to something in the picture. " +
  "6) For each step of working, say what we do and why, never only what. Say why the first move is a sensible one to try. 7) Check the answer: units, sign, and an extreme case. " +
  "8) Finish with one new question that I can't answer by copying. Use my own notes' symbols.";

/** The same for a problem that is worked through: no guessing game in the middle. */
const WORK =
  "For each step of working write two lines, \"What:\" and \"Why:\". The why says why this operation and not another; \"because that is the formula\" is not a reason. Say why the first move is a sensible one to try, and mark the place where people slip. " +
  "Check the answer: units, sign, and an extreme case. Finish with one new question that I can't answer by copying. Use my own notes' symbols.";

const FORMAT =
  "Use Markdown, LaTeX for maths ($...$ inline, $$...$$ on its own line), ```mermaid blocks (flowchart TD, short labels) for flowcharts, and inline <svg viewBox=\"...\"> for graphs, geometry, vectors and circuits";

/** Standing rules, read by the agent when it starts. */
export function boardRules(vaultPath: string) {
  const dir = absBoard(vaultPath);
  return (
    `You have a whiteboard. You draw on it by saving files with your file-writing tool: the user sees every file you save in ${dir}/<topic>/ appear on a whiteboard beside this terminal within a second. ` +
    `Never say you can't see or use the board, and never ask the user what is on it: you are the one who writes on it. ` +
    `When the user asks you to explain, solve, derive, prove or draw something, or says "the board" or "whiteboard", pick a short folder name for the topic and save one file per step: ` +
    `${dir}/<topic>/01.md starts with "# Title", then 02.md, 03.md and so on each start with "## Step n: what we do" and say why we do it, not only what; the last one is "## Answer". ` +
    `Save each step before you work on the next, so the user can follow live. Use a new folder for a new problem. ${FORMAT}. ` +
    `When the user asks you to explain an idea, they say: "${TEACH}" For a problem that is worked through, points 6, 7 and 8 are enough. ` +
    `To see what is on the board now, read the newest folder in ${dir}. Keep the terminal reply to one line, e.g. "Done, see the board".`
  );
}

/** Added to a request that should be answered on the board. It repeats where to
 *  write, so it works with any agent and with small models that skip their rules. */
export function onBoard(vaultPath: string, kind: "explain" | "solve" = "explain") {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const dir = `${absBoard(vaultPath)}/${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const how =
    kind === "solve"
      ? `Finish with a file that starts with "## Answer". ${WORK}`
      : `${TEACH} On the board, end the file for point 3 with the line "**Your guess?** Type it to your agent, or say go on.", then wait. After my reply, carry on with the next file: first say what my guess got right, then show what happens.`;
  return (
    ` Write your explanation on my whiteboard. You do that by saving files with your write tool; each file shows on the whiteboard as soon as you save it. ` +
    `Save ${dir}/01.md (start it with "# " and a title), then ${dir}/02.md, ${dir}/03.md and so on, one step per file, each starting with "## Step n: what we do". ` +
    `Save each step before starting the next. ${how} ${FORMAT}. Don't write the explanation in the chat; just say "Done" there.`
  );
}

/** Marks a request to be answered on the board; the app swaps it for onBoard(). */
export const ON_BOARD = " [on-board]";
/** The same for a problem that has to be worked through. */
export const SOLVE_ON_BOARD = " [solve-on-board]";
export const wantsBoard = (text: string) => text.includes(ON_BOARD) || text.includes(SOLVE_ON_BOARD);
export const withBoard = (text: string, vaultPath: string) =>
  text.split(ON_BOARD).join(onBoard(vaultPath)).split(SOLVE_ON_BOARD).join(onBoard(vaultPath, "solve"));

/** Open the board (beside the agent) before asking the agent to explain something. */
export const openBoard = () => window.dispatchEvent(new Event("rhetoric-board-open"));
