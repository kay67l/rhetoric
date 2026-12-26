import type { Track } from "./api";
import { isWindows } from "./platform";
import { slug } from "./practiceFiles";
import { NOW_FILE } from "./viewing";

/** Videos made with Manim, the free tool behind 3Blue1Brown's style of animation.
 *  The agent writes the script and renders it on this computer; Rhetoric offers to play it. */
export interface VideoWish {
  topic: string;
  track?: Track;
  page?: boolean;
}
export const startVideo = (w: VideoWish) => window.dispatchEvent(new CustomEvent<VideoWish>("rhetoric-video", { detail: w }));

/** A finished film in some videos/ folder (Manim's own scraps are kept elsewhere). */
export const isVideo = (rel: string) => /(^|\/)videos\/[^/]+\.(webm|mp4)$/i.test(rel);

export const INSTALL = isWindows
  ? ['powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"', 'uvx --from "manim[typst]" manim --version']
  : ["sudo dnf install uv gcc python3-devel pkg-config cairo-devel pango-devel", 'uvx --from "manim[typst]" manim --version'];

export function videoPrompt(vaultPath: string, w: VideoWish) {
  const root = vaultPath.replace(/[\\/]$/, "");
  const dir = `${root}/${w.track?.rel ? `${w.track.rel}/` : ""}videos`;
  const name = slug(w.topic).split("-").slice(0, 6).join("-") || "video";
  const media = `${root}/.rhetoric/manim`;
  return (
    `Make me a short video with Manim (the Community edition) about: ${w.topic.trim()}\n\n` +
    (w.page ? `It is about the page I have open: read ${root}/${NOW_FILE} first, and use that page's symbols and numbers.\n\n` : "") +
    `1. Check that Manim runs: uvx --from "manim[typst]" manim --version. If uv or a library is missing, stop, tell me exactly what to install, and wait. ${isWindows ? "" : `On Fedora that is: ${INSTALL[0]}. `}Don't use sudo yourself.\n` +
    `2. Write the script to ${dir}/${name}.py with one scene, class Film. Use ThreeDScene when the idea has depth and Scene when it is flat. Write formulas with MathTypst (Typst maths, for example MathTypst("A bold(v) = mat(2, 1; 0, 3) vec(1, 2)")); it needs no LaTeX. Use MathTex only if the latex command exists here.\n` +
    `3. Try it quickly in low quality, and correct any error: uvx --from "manim[typst]" manim render -ql --format webm --media_dir "${media}" -o ${name} "${dir}/${name}.py" Film\n` +
    `4. Then render it with -qm in place of -ql, and copy the finished ${name}.webm from ${media}/videos/${name}/720p30/ to ${dir}/${name}.webm. Rhetoric offers to play it as soon as it is there.\n\n` +
    `Keep it between 40 and 90 seconds. Order: the question it answers; one small case with whole numbers, moving; what we do at each step and why; the rule in plain words; then the symbols, tied to the picture. One idea at a time, few words on screen, nothing overlapping, and a pause of a second or two after each step. When it is done, tell me in one line.`
  );
}
