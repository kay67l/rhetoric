/**
 * Builds the download website into _site/. Plain HTML, one page per version.
 *
 *   node site/build.mjs                      releases come from GitHub (GITHUB_REPOSITORY, GITHUB_TOKEN)
 *   node site/build.mjs --releases file.json releases come from a file, to look at the site locally
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { agentPage, windowsPage } from "./help.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "_site");
const repo = process.env.GITHUB_REPOSITORY || "kay67l/rhetoric";
const source = `https://github.com/${repo}`;

async function loadReleases() {
  const i = process.argv.indexOf("--releases");
  if (i > 0) return JSON.parse(readFileSync(process.argv[i + 1], "utf8"));
  const all = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers: { accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN && { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }) },
    });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} for the list of releases`);
    const batch = await r.json();
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const size = (n) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`;
const byVersion = (a, b) => {
  const [x, y] = [a, b].map((r) => r.version.split(".").map(Number));
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
};

const KINDS = [
  { id: "windows", match: /-setup\.exe$/, os: "Windows", what: "Installer", who: "Windows 10 and 11, 64-bit" },
  { id: "fedora", match: /\.rpm$/, os: "Linux", what: "Fedora package (.rpm)", who: "Fedora, 64-bit" },
  { id: "appimage", match: /\.AppImage$/, os: "Linux", what: "AppImage", who: "Ubuntu 24.04 or newer and other Linux, 64-bit" },
  { id: "msi", match: /\.msi$/, os: "Windows", what: "MSI package", who: "For IT departments" },
];

/** Published versions, newest first, each with the files people can download. */
function toVersions(releases) {
  return releases
    .filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name))
    .map((r) => ({
      version: r.tag_name.slice(1),
      date: r.published_at,
      notes: r.body ?? "",
      files: KINDS.flatMap((k) => {
        const a = r.assets.find((x) => k.match.test(x.name));
        return a ? [{ ...k, name: a.name, size: a.size, url: a.browser_download_url, sha: (a.digest ?? "").replace("sha256:", "") }] : [];
      }),
    }))
    .sort(byVersion);
}

/** Versions in CHANGELOG.md that were never published here: listed for the record, with no files. */
function earlier(published) {
  return readFileSync(join(here, "..", "CHANGELOG.md"), "utf8")
    .split(/^## +/m)
    .slice(1)
    .map((p) => ({ version: p.split("\n")[0].trim(), notes: p.slice(p.indexOf("\n") + 1) }))
    .filter((e) => /^\d+\.\d+\.\d+$/.test(e.version) && !published.some((v) => v.version === e.version))
    .filter((e) => !published.length || byVersion(e, published.at(-1)) > 0)
    .sort(byVersion);
}

function page({ title, about, root, here: at, body }) {
  const nav = [["agent/", "Set up the agent"], ["guide/", "How to use it"], ["downloads/", "Downloads"], ["changes/", "What changed"]];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(about)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(about)}">
<link rel="icon" href="${root}assets/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="${root}style.css">
</head>
<body>
<header class="top">
  <a class="brand" href="${root}"><img src="${root}assets/logo.svg" alt="" width="36" height="36">rhetoric</a>
  <nav>${nav.map(([h, t]) => `<a href="${root}${h}"${at === h ? ' aria-current="page"' : ""}>${t}</a>`).join("")}<a href="${source}">Source code</a></nav>
</header>
${body}
<footer>
  <p>Rhetoric is free and open source under the <a href="${source}/blob/main/LICENSE">MIT licence</a>.</p>
  <p><a href="${source}/issues">Report a problem</a></p>
</footer>
</body>
</html>
`;
}

/** The how-to video: from YouTube once site/video.json has an id, from this site until then. */
const youtube = JSON.parse(readFileSync(join(here, "video.json"), "utf8")).youtube;
if (youtube && !/^[\w-]{11}$/.test(youtube)) throw new Error("site/video.json: youtube must be the 11-character video id");
const video = (root) =>
  youtube
    ? `<iframe class="video" src="https://www.youtube-nocookie.com/embed/${youtube}" title="How to use Rhetoric" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>`
    : `<video class="video" controls preload="none" playsinline poster="${root}assets/how-to.webp"><source src="${root}assets/how-to.mp4" type="video/mp4"><track kind="captions" srclang="en" label="English" src="${root}assets/how-to.vtt"></video>`;

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function guide() {
  const text = readFileSync(join(here, "guide.md"), "utf8");
  const heads = [...text.matchAll(/^(##|###) (.+)$/gm)].map((m) => ({ top: m[1] === "##", title: m[2] }));
  const toc = heads.map((h) => `<a class="${h.top ? "part" : ""}" href="#${slug(h.title)}">${esc(h.title)}</a>`).join("");
  const html = marked
    .parse(text)
    .replace(/<h([23])>(.*?)<\/h\1>/g, (_, n, t) => `<h${n} id="${slug(t.replace(/&#39;/g, "'").replace(/&amp;/g, "&"))}">${t}</h${n}>`)
    .replace(/<table>/g, '<div class="scroll"><table>')
    .replace(/<\/table>/g, "</table></div>");
  return page({
    title: "How to use Rhetoric",
    about: "A guide to every feature of Rhetoric, with a video: Tracks, the agent, the whiteboard, practice, Ink, Mind and the tools.",
    root: "../",
    here: "guide/",
    body: `<main class="band paper first">
<h1>How to use Rhetoric</h1>
<p>Watch the video for a tour, or jump to the part you need. The video shows version 0.15.0, so some buttons have moved since. The text below is up to date.</p>
${video("../")}
<div class="guide"><nav class="toc" aria-label="In this guide">${toc}</nav><article>${html}</article></div>
</main>`,
  });
}

/** The Windows installer is downloaded from a page that shows the warning Windows gives and how to get past it. */
const link = (f, version, root) => (f.id === "windows" ? `${root}windows/?get=${version}` : esc(f.url));
const fileButton = (f, version, root) => `<a class="get" data-os="${f.os.toLowerCase()}" href="${link(f, version, root)}"><b>${f.id === "windows" ? "Windows" : f.id === "fedora" ? "Fedora" : "Other Linux"}</b><span>${f.what.replace(/ \(.+/, "")}, ${size(f.size)}</span></a>`;

const INSTALL = {
  windows: (f, root) => `<h3>Windows</h3><ol><li>Open the installer you downloaded.</li><li>Windows will say it protected your PC. Press <b>More info</b>, then <b>Run anyway</b>.</li><li>Open Rhetoric from the Start menu.</li></ol><p><a href="${root}windows/">See the steps with pictures</a></p>`,
  fedora: (f) => `<h3>Fedora</h3><p>In a terminal:</p><pre><code>sudo dnf install ~/Downloads/${esc(f.name)}</code></pre><p>If it warns that the package is not signed, you can go on. Then open Rhetoric from the app menu.</p>`,
  appimage: (f) => `<h3>Other Linux</h3><p>Nothing to install. Make the file runnable, then open it:</p><pre><code>chmod +x ~/Downloads/${esc(f.name)}\n~/Downloads/${esc(f.name)}</code></pre>`,
};
const install = (v, root) => `<div class="steps">${v.files.filter((f) => INSTALL[f.id]).map((f) => `<section>${INSTALL[f.id](f, root)}</section>`).join("")}</div><p>Then <a href="${root}agent/">set up a free AI agent</a>, so that Rhetoric can answer your questions.</p>`;

const table = (versions, root) => `<div class="scroll"><table class="versions">
<thead><tr><th>Version</th><th>Released</th><th>Download</th><th></th></tr></thead>
<tbody>${versions
  .map((v) => `<tr><th scope="row"><a href="${root}downloads/${v.version}/">${v.version}</a></th><td>${day(v.date)}</td><td class="files">${v.files.filter((f) => f.id !== "msi").map((f) => `<a href="${link(f, v.version, root)}">${f.id === "windows" ? "Windows" : f.id === "fedora" ? "Fedora" : "AppImage"}</a>`).join("")}</td><td><a href="${root}downloads/${v.version}/">What's new</a></td></tr>`)
  .join("")}</tbody></table></div>`;

function home(versions) {
  const v = versions[0];
  const main = v?.files.filter((f) => f.id !== "msi") ?? [];
  return page({
    title: "Rhetoric, a study app for your own notes",
    about: "Rhetoric opens your Markdown notes, gives every course its own AI agent, and turns your notes into practice. Free for Windows and Linux.",
    root: "./",
    here: "",
    body: `<main>
<section class="hero">
  <div class="say">
    <h1>Study from your own notes, with an agent that has read them</h1>
    <p>Rhetoric opens your Obsidian vault or any folder of Markdown. Every course gets its own AI agent that can read all of its notes, books and past questions.</p>
    ${v ? `<div class="gets">${main.map((f) => fileButton(f, v.version, "./")).join("")}</div><p class="small">Version ${v.version}, ${day(v.date)}. <a href="downloads/">All versions</a></p><p class="heads">Before you start: <a href="windows/">Windows shows a warning</a> you need to click past, and <a href="agent/">the AI agent is a separate, free install</a>.</p>` : `<p class="soon">The first public version is being built. Downloads for Windows and Linux will appear here.</p>`}
  </div>
  <img class="shot" src="assets/board.webp" width="1980" height="1230" alt="A page of algebra notes on the left, a whiteboard with the worked solution and a graph in the middle, and the agent's terminal on the right">
</section>
${v?.files.some((f) => f.id === "windows") ? `<section class="band start">
  <h2>Two things you'll run into</h2>
  <div class="two">
    <a href="windows/"><b>Windows will warn you</b><span>A blue window says "Windows protected your PC". The way past it is hidden behind <i>More info</i>.</span><em>See what to press</em></a>
    <a href="agent/"><b>The AI agent is a separate install</b><span>Rhetoric can't answer questions until you add one. OpenCode is free and needs no account.</span><em>Set it up, step by step</em></a>
  </div>
</section>` : ""}
<section class="band paper">
  <h2>What it does with your notes</h2>
  <div class="tour">
    <figure><img loading="lazy" src="assets/practice.webp" width="1980" height="1230" alt="The Practice screen, listing questions and mistakes due today"><figcaption><h3>Brings questions back before you forget them</h3><p>Flashcards, question banks and your past mistakes return on a schedule. You answer first. The agent checks your working after.</p></figcaption></figure>
    <figure><img loading="lazy" src="assets/mind.webp" width="1980" height="1230" alt="The Mind screen, showing courses as clusters of stars in the shape of a brain"><figcaption><h3>Shows what is fading</h3><p>Each star is a page. It glows while you still hold it and greys out as it fades, until you revise it.</p></figcaption></figure>
    <figure><img loading="lazy" src="assets/page.webp" width="1980" height="1230" alt="A page of notes with typeset maths, an outline and backlinks"><figcaption><h3>Leaves your files where they are</h3><p>Your notes stay as plain Markdown on your computer, and Obsidian keeps working on the same folder. Maths, links and backlinks all show.</p></figcaption></figure>
  </div>
  <p class="small">The screens show a sample set of notes.</p>
</section>
<section class="band how">
  <div><h2>See how it works</h2><p>A tour of every feature, from making your first course to practising for the exam.</p><p><a href="guide/">Read the step-by-step guide</a></p></div>
  ${video("./")}
</section>
<section class="band need">
  <h2>What you need</h2>
  <ul>
    <li>A 64-bit computer with Windows or Linux.</li>
    <li>For the agent: <a href="agent/">OpenCode with a free model</a>, Claude Code (needs a paid Claude plan), or Google's Antigravity CLI.</li>
    <li>Everything else works without an agent, including notes, search, practice and the calculator.</li>
  </ul>
</section>
${v ? `<section class="band paper"><h2>Versions</h2>${table(versions.slice(0, 5), "./")}<p><a href="downloads/">See every version and how to install</a></p></section>` : ""}
</main>
<script>{
  const os = /Windows/.test(navigator.userAgent) ? "windows" : /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? "linux" : "";
  for (const b of document.querySelectorAll('.get[data-os="' + os + '"]')) b.classList.add("yours");
}</script>`,
  });
}

const downloads = (versions, old) =>
  page({
    title: "Download Rhetoric",
    about: "Every version of Rhetoric for Windows and Linux, newest first.",
    root: "../",
    here: "downloads/",
    body: `<main class="band paper first">
<h1>Downloads</h1>
${versions.length ? `<p>The newest version is <b>${versions[0].version}</b>. Pick an older one only if the newest gives you trouble.</p>${table(versions, "../")}<h2>How to install</h2>${install(versions[0], "../")}` : `<p class="soon">The first public version is being built. Come back soon.</p>`}
${old.length ? `<h2>Before the public release</h2><p>${old.map((o) => o.version).join(", ")} were test versions and have no download. You can still read <a href="../changes/">what changed in them</a>.</p>` : ""}
</main>`,
  });

const changes = (versions, old) =>
  page({
    title: "What changed in Rhetoric",
    about: "What changed in every version of Rhetoric.",
    root: "../",
    here: "changes/",
    body: `<main class="band paper first"><h1>What changed</h1>${[...versions, ...old]
      .map((v) => `<article class="change"><h2>${v.date ? `<a href="../downloads/${v.version}/">${v.version}</a>` : v.version}</h2><div><p class="small">${v.date ? day(v.date) : "Test version, no download"}</p>${marked.parse(v.notes)}</div></article>`)
      .join("")}</main>`,
  });

const release = (v, newest) =>
  page({
    title: `Rhetoric ${v.version}`,
    about: `Download Rhetoric ${v.version} for Windows and Linux, and see what changed.`,
    root: "../../",
    here: "downloads/",
    body: `<main class="band paper first">
<h1>Rhetoric ${v.version}</h1>
<p>Released ${day(v.date)}. ${v === newest ? "This is the newest version." : `<a href="../${newest.version}/">Version ${newest.version}</a> is newer.`}</p>
<div class="scroll"><table class="list"><thead><tr><th>File</th><th>For</th><th>Size</th></tr></thead><tbody>${v.files
      .map((f) => `<tr><td><a href="${link(f, v.version, "../../")}">${f.os}: ${f.what}</a></td><td>${f.who}</td><td>${size(f.size)}</td></tr>`)
      .join("")}</tbody></table></div>
<h2>What's new</h2>
<div class="notes">${marked.parse(v.notes)}</div>
<h2>How to install</h2>
${install(v, "../../")}
${v.files.some((f) => f.sha) ? `<details><summary>Check your download (SHA-256)</summary><pre><code>${v.files.filter((f) => f.sha).map((f) => `${esc(f.sha)}  ${esc(f.name)}`).join("\n")}</code></pre></details>` : ""}
<p><a href="${source}/tree/v${v.version}">Source code for ${v.version}</a></p>
</main>`,
  });

const versions = toVersions(await loadReleases());
const old = earlier(versions);
rmSync(out, { recursive: true, force: true });
const write = (path, html) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), html);
};
cpSync(join(here, "assets"), join(out, "assets"), { recursive: true });
cpSync(join(here, "style.css"), join(out, "style.css"));
write("index.html", home(versions));
write("downloads/index.html", downloads(versions, old));
write("guide/index.html", guide());
write("agent/index.html", agentPage({ page }));
const windows = windowsPage({ page, esc, versions });
if (windows) write("windows/index.html", windows);
write("changes/index.html", changes(versions, old));
for (const v of versions) write(`downloads/${v.version}/index.html`, release(v, versions[0]));
console.log(`Built _site with ${versions.length} published version(s)`);
