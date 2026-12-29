/** The two help pages: getting past the Windows warning, and setting up OpenCode with a free model. */

/** When the free models and OpenCode's screens were last looked at. Check both again before changing it. */
const CHECKED = "29 December 2026";
const NPM = 'npm.cmd install -g "@opencode/cli" "--allow-scripts=@opencode/cli"';

const cmd = (text) => `<div class="cmd"><pre><code>${text}</code></pre><button type="button" class="copy">Copy</button></div>`;
const COPY = `<script>
for (const b of document.querySelectorAll(".copy")) b.onclick = async () => {
  const code = b.previousElementSibling;
  try { await navigator.clipboard.writeText(code.textContent); b.textContent = "Copied"; }
  catch { getSelection().selectAllChildren(code); b.textContent = "Press Ctrl+C"; }
  setTimeout(() => (b.textContent = "Copy"), 2000);
};
</script>`;
const step = (n, title, body, picture = "") => `<li class="step${picture ? " pictured" : ""}"><div><h2><span class="n">${n}</span>${title}</h2>${body}</div>${picture ? `<div class="picture">${picture}</div>` : ""}</li>`;
const smartscreen = (file, open) => `<div class="win" role="img" aria-label="${open ? "The same blue window, now with a Run anyway button at the bottom" : "A blue window titled Windows protected your PC, with a small More info link under the text"}">
<b>Windows protected your PC</b>
<p>Microsoft Defender SmartScreen prevented an unrecognized app from starting. Running this app might put your PC at risk.</p>
${open ? `<p>App: ${file}<br>Publisher: Unknown publisher</p>` : `<p><span class="hit link">More info</span></p>`}
<div class="row">${open ? `<span class="hit btn">Run anyway</span>` : ""}<span class="btn">Don't run</span></div></div>`;

/** `versions`: newest first. The page starts the download itself when it is opened with ?get=<version>. */
export function windowsPage({ page, esc, versions }) {
  const files = Object.fromEntries(versions.flatMap((v) => v.files.filter((f) => f.id === "windows").map((f) => [v.version, { url: f.url, name: f.name, sha: f.sha }])));
  const newest = Object.keys(files)[0];
  if (!newest) return null;
  const f = files[newest];
  const json = JSON.stringify(files).replace(/</g, "\\u003c");
  return page({
    title: "Install Rhetoric on Windows",
    about: "What Windows shows when you install Rhetoric, and what to press.",
    root: "../",
    here: "windows/",
    body: `<main class="band paper first help">
<h1>Install Rhetoric on Windows</h1>
<p class="lead"><span id="started">Download the installer, then follow the steps below.</span> <a id="file" href="${esc(f.url)}">Download Rhetoric <span id="v">${newest}</span></a></p>
<p class="note"><b>Windows will warn you, and that is expected.</b> It warns about any app that isn't signed with a paid certificate, and Rhetoric isn't signed yet. Here is what you'll see and what to press.</p>
<ol class="walk">
${step(1, "Open the file you downloaded", `<p>It is in your Downloads folder and its name ends in <b>setup.exe</b>.</p>
<p><b>If Edge holds the file back</b> and says it isn't commonly downloaded:</p>
<ul><li>Press <b>Ctrl+J</b> to see your downloads.</li><li>Point at the file, press the three dots, and choose <b>Keep</b>.</li><li>Choose <b>Show more</b>, then <b>Keep anyway</b>.</li></ul>
<p>Other browsers may ask something similar. Choose to keep the file.</p>`)}
${step(2, "Press More info", `<p>A blue window says <b>Windows protected your PC</b>. The only button is <b>Don't run</b>, so it looks like a dead end.</p><p>Press the small words <b>More info</b> under the text.</p>`, smartscreen(esc(f.name), false))}
${step(3, "Press Run anyway", `<p>A new button appears at the bottom. Press <b>Run anyway</b>.</p>`, smartscreen(esc(f.name), true))}
${step(4, "Finish the installer", `<p>Press <b>Next</b> until it is done. Then open Rhetoric from the Start menu.</p>`)}
</ol>
<p class="small">The blue windows are drawings. Yours may look a little different.</p>
<a class="onward" href="../agent/"><b>Next: set up your AI agent</b><span>Rhetoric doesn't come with one. It's free, and these steps take you through it.</span></a>
<h2>If it still won't install</h2>
<h3>There is no "Run anyway", and it mentions Smart App Control</h3>
<p>Some Windows 11 computers have a stricter setting that blocks every unsigned app, with no way to allow just one. You would have to turn it off for the whole computer, under <b>Windows Security</b>, <b>App &amp; browser control</b>, <b>Smart App Control settings</b>. That lowers your protection for every app, so decide whether it's worth it to you. If you turn it off, you can usually turn it on again after installing, but it may then block Rhetoric from opening.</p>
<h3>It's a school or work computer</h3>
<p>The people who manage it may have blocked new apps. Ask them, or use your own computer.</p>
<h2>Is it safe?</h2>
<p>Only do this for an installer you got from this website. Don't press <b>Run anyway</b> on a Rhetoric file somebody sent you. The app's code is open for anyone to read.</p>
<div id="check"${f.sha ? "" : " hidden"}><p>To check that your file is the real one, open PowerShell and paste this:</p>
${cmd(`(Get-FileHash "$HOME\\Downloads\\<span id="name">${esc(f.name)}</span>").Hash`)}
<p>It should print this, in capital letters:</p>
<pre><code id="sha">${esc(f.sha.toUpperCase())}</code></pre></div>
</main>
${COPY}
<script>{
  const files = ${json};
  const asked = new URLSearchParams(location.search).get("get");
  if (asked !== null) {
    const v = Object.hasOwn(files, asked) ? asked : "${newest}", f = files[v];
    const at = (id) => document.getElementById(id);
    at("file").href = f.url;
    at("file").textContent = "Download it again";
    at("started").textContent = "Rhetoric " + v + " is downloading. Nothing happening?";
    at("name").textContent = f.name;
    at("sha").textContent = f.sha.toUpperCase();
    at("check").hidden = !f.sha;
    // Going back or reloading must not download it a second time.
    history.replaceState(null, "", location.pathname);
    addEventListener("load", () => (location.href = f.url));
  }
}</script>`,
  });
}

const modelMenu = `<div class="term" role="img" aria-label="OpenCode's list of free models, with DeepSeek V4.1 Flash highlighted"><div class="line"><b>Free models</b><span>esc</span></div>
<div class="dim">Search</div><div>Big Pickle</div><div class="hit">DeepSeek V4.1 Flash 1214 Free</div><div>Muse Ember 1.1 Free</div><div>Flint 1.1 Free</div><div>Hy4.1 flash Free</div><div class="dim">and a few more</div></div>`;

const useIt = (from) => `
${step(from, "Start it in Rhetoric", `<p><b>Close Rhetoric and open it again</b>, so that it can find OpenCode.</p><p>Open a Track and press <b>Ctrl+J</b>. Choose <b>OpenCode</b> in the menu at the top of the agent window, then press <b>Start</b>. You don't need an account.</p>`)}
${step(from + 1, "Choose the free model", `<p>In the agent window, type this and press <b>Enter</b>:</p>${cmd("/models")}<p>Use the arrow keys to go to <b>DeepSeek V4.1 Flash 1214 Free</b> and press <b>Enter</b>. If it then asks for a variant, press <b>Enter</b> again to keep <b>Default</b>.</p><p>OpenCode starts on a model called Big Pickle, so do this once before your first question.</p>`, modelMenu)}
${step(from + 2, "Ask it something", `<p>Type a question and press <b>Enter</b>, for example:</p>${cmd("What is in this course folder, and what should I study first?")}<p>If it answers, you're done. Rhetoric's agent buttons send their requests to it too.</p>`)}`;

export function agentPage({ page }) {
  return page({
    title: "Set up a free AI agent for Rhetoric",
    about: "Install OpenCode on Windows or Linux, step by step, and choose a free model. No account or card needed.",
    root: "../",
    here: "agent/",
    body: `<main class="band paper first help">
<h1>Set up a free AI agent</h1>
<p class="lead">The agent is the AI that reads your notes and answers you. It's a separate program, so Rhetoric can't answer questions until you install one. These steps set up <b>OpenCode</b> with a free model. You don't need an account, a key or a bank card.</p>
<p class="jump"><a href="#windows">Windows</a><a href="#linux">Linux</a><a href="#models">Which free model?</a><a href="#others">Claude Code or Antigravity</a><a href="#problems">Something went wrong</a></p>

<section id="windows"><h2 class="os">On Windows</h2>
<ol class="walk">
${step(1, "Install Node.js", `<p>OpenCode is installed with Node.js, a free program.</p><ul><li>Open <a href="https://nodejs.org/en/download">nodejs.org/en/download</a>.</li><li>Press <b>Windows Installer (.msi)</b> and open the file.</li><li>Press <b>Next</b> until it finishes. Leave every option as it is.</li></ul>`)}
${step(2, "Open PowerShell", `<p>Press the <b>Start</b> button, type <b>powershell</b>, and open <b>Windows PowerShell</b>. A window opens where you can type.</p><p>If it was already open, close it and open it again, so that it can find Node.js.</p>`)}
${step(3, "Install OpenCode", `<p>Copy this line, paste it into PowerShell with <b>Ctrl+V</b>, and press <b>Enter</b>. It can take a few minutes.</p>${cmd(NPM)}<p>Then check that it worked:</p>${cmd("opencode.cmd --version")}<p>You should see <b>opencode v2</b> and some more numbers.</p>`)}
${useIt(4)}
</ol></section>

<section id="linux"><h2 class="os">On Linux</h2>
<ol class="walk">
${step(1, "Install OpenCode", `<p>Open a terminal, paste this line and press <b>Enter</b>:</p>${cmd("curl -fsSL https://opencode.ai/v2/install | bash")}<p>Open a new terminal and check that it worked. You should see <b>opencode v2</b> and some more numbers.</p>${cmd("opencode --version")}`)}
${useIt(2)}
</ol></section>

<section id="models"><h2>Which free model should I choose?</h2>
<div class="scroll"><table><thead><tr><th>Choose</th><th>Model</th><th>Why</th></tr></thead><tbody>
<tr><td><b>First</b></td><td>DeepSeek V4.1 Flash 1214 Free</td><td>Made for long tasks with many steps. OpenCode says your notes aren't kept or used for training.</td></tr>
<tr><td><b>If that one is busy or gone</b></td><td>Hy4.1 flash Free</td><td>The same promise about your notes, and it can take in a lot of text at once.</td></tr>
<tr><td><b>Only for notes you don't mind sharing</b></td><td>Big Pickle, Iceman, Flint, Nemotron</td><td>What you send may be kept or logged, and used to improve them.</td></tr>
</tbody></table></div>
<p>The first two can also look at pictures. Big Pickle can't.</p>
<p>Free models have a daily limit, and OpenCode doesn't say how big it is. They are also offered for a limited time, so names come and go. This list was checked on ${CHECKED}. <a href="https://opencode.ai/docs/zen">OpenCode's own list</a> is always current.</p></section>

<section id="problems"><h2>If something goes wrong</h2>
<h3>"npm is not recognized"</h3><p>PowerShell was open before Node.js was installed. Close it, open it again and repeat the step. If it still says so, install Node.js again.</p>
<h3>"opencode is not recognized", or Rhetoric says it can't find it</h3><p>Close PowerShell and Rhetoric, open them again, and try once more. If it still fails, restart the computer.</p>
<h3>"Running scripts is disabled on this system"</h3><p>In PowerShell, use the lines on this page exactly as they are, with <b>.cmd</b> in them. If you see this inside Rhetoric, you have version 0.15.0 or older: <a href="../windows/">get the newest version</a>.</p>
<h3>"postinstall script was not run"</h3><p>Part of the install was skipped. Paste the whole install line again, including the part that starts with <b>--allow-scripts</b>.</p>
<h3>The version starts with 1, or it says free models aren't supported</h3><p>You have the old OpenCode, which no longer gets free models. Remove it with this line, then install it again with the step above:</p>${cmd("npm.cmd uninstall -g opencode-ai")}<p class="small">On Linux, leave out <b>.cmd</b>.</p>
<h3>"Free usage exceeded", or a limit was reached</h3><p>Type <b>/models</b> and choose another free model, or carry on tomorrow. You don't have to pay.</p>
<h3>Something else</h3><p>Copy the message into any AI chat and ask what it means, or <a href="https://github.com/kay67l/rhetoric/issues">tell us about it</a>.</p>
</section>

<section id="others"><h2>Using Claude Code or Antigravity instead</h2>
<p><b>Claude Code</b> needs a Claude Pro plan or higher. In Rhetoric, open <b>Settings</b> and look under <b>Agents</b> for the line that installs it.</p>
<p><b>Antigravity CLI</b> is Google's agent and needs a Google account. Follow Google's own steps to install it.</p>
<p>Then close Rhetoric and open it again, choose the agent in the agent window, press <b>Start</b> and sign in.</p></section>
</main>
${COPY}`,
  });
}
