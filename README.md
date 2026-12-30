# Rhetoric

A study app for Windows and Linux, built around your own Markdown files.

**[Download Rhetoric](https://kay67l.github.io/rhetoric/)** for Windows, Fedora or other Linux, see [how to use it](https://kay67l.github.io/rhetoric/guide/), or read [what changed](CHANGELOG.md) in each version.

- **Opens your Obsidian vault, or any Markdown folder, in place.** Nothing is copied or converted, and Obsidian keeps working on the same files.
- **Each subject folder is a Track**, laid out as an LLM wiki: `raw/` sources, `wiki/` pages the agent maintains, `AGENTS.md` rules, `index.md` and `log.md`.
- **Each Track has its own agent.** The Agent panel (Ctrl+J) runs [Claude Code](https://code.claude.com) or Google's Antigravity CLI inside the Track's folder, signed in with your own account. It can read every source, wiki page and note in that Track. Rhetoric never asks for or stores an API key.
- **Read and write** with live preview, LaTeX maths (KaTeX), `[[wikilinks]]` with autocomplete, callouts, frontmatter, backlinks and an outline.
- **Search everything** with Ctrl+K (SQLite full-text search), in one Track or the whole vault.
- **Ask about anything you highlight.** Select a passage and press "Ask the agent".
- **Today**: today's plan, exam countdowns, cards due and skills progress for every Track.
- **Practice**: one question bank per course (`questions/*.md` with `### Q1` blocks and `status::` fields). A quiz takes a handful of its questions, your agent marks them, and what you got wrong comes back until it is mastered. Plus flashcards from your own notes (`Q:` / `A:` lines or `question :: answer`), reviewed on a spaced schedule.
- **Schedule**: a week view of study blocks, classes and exams, which the agent can fill in for you.
- **Mind**: a graph of how your pages link, for one Track or the whole vault.
- **Skills**: a checklist per Track in `skills.md`, drafted by the agent from your course outline.
- **Toolkit**: a calculator with units and matrices, a graph plotter and a focus timer.
- **Labs**: live 3D simulations that your agent builds on any topic, 16 ready-made ones, and a tutorial for every lab (circuits, mechanics, GeoGebra and more).

![Reading a page of notes](docs/page.png)
![The agent's whiteboard beside a page](docs/board.png)

## Install

Get the installer for your computer from the [downloads page](https://kay67l.github.io/rhetoric/downloads/). Each version there has install steps for Windows, Fedora and other Linux.

### Set up the agents

```bash
# Claude Code (needs a Claude Pro plan or higher)
curl -fsSL https://claude.ai/install.sh | bash
claude   # sign in once in your browser
```

For Antigravity CLI, follow Google's Linux install steps, then check that its command name matches the one in Rhetoric's Settings (default `agy`).

In a Track, open the Agent panel (Ctrl+J), pick the agent and press **Start**. **Set up track** creates a `CLAUDE.md` that points Claude Code at the Track's `AGENTS.md`, and a `.claude/settings.json` that stops it editing your sources. It never overwrites files you already have.

## How a vault is read

| Vault layout | Tracks |
| --- | --- |
| Folders that hold layer folders (`notes/`, `sources/`, `questions/`, `past-questions/`, `wiki/`…), at any depth, such as `sem-1/math-140-algebra/` | Each such folder is a Track, grouped by its parent (e.g. one group per semester) |
| The vault itself has `raw/` and `wiki/` or `concepts/` | The whole vault is one Track |
| Otherwise | Each top-level folder is a Track |

You can also pick the Track folders yourself (the folder button next to "Tracks"), and choose each Track's sources, wiki, notes and practice folders in its settings. A wiki (`concepts/`), `SCHEMA.md` or `log.md` higher up in the vault is shared by every Track below it.

Inside a Track, Rhetoric looks for `raw/` (or `sources/`, `books/`), `wiki/`, `notes/`, `practice/` (or `questions/`), `AGENTS.md` (or `CLAUDE.md`, `GEMINI.md`), and `index.md` / `log.md` in the Track or its `wiki/` folder. Track names and colours can be changed in the app.

Rhetoric keeps its search index, your Track colours, schedule, flashcard progress and named chats in a hidden `.rhetoric/` folder inside the vault. Obsidian ignores it. Deleting it loses everything in that list except the index, which is rebuilt.

Try it with the sample vault: `rhetoric examples/sample-vault`.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+K | Search |
| Ctrl+J | Show or hide the Agent panel |
| Ctrl+E | Switch between Read and Edit |
| Ctrl+N | New note in the current Track |
| Alt+Left / Alt+Right | Back / forward |

## Build from source (Fedora)

```bash
sudo dnf install webkit2gtk4.1-devel openssl-devel curl wget file \
  libappindicator-gtk3-devel librsvg2-devel libxdo-devel nodejs rpm-build
sudo dnf group install "c-development"
curl --proto '=https' --tlsv1.2 https://sh.rustup.rs -sSf | sh

npm install
npm run tauri dev                         # run in development
npm run tauri build -- --bundles rpm      # build the .rpm
```

The `.rpm` lands in `src-tauri/target/release/bundle/rpm/`. Rust tests: `cd src-tauri && cargo test`.

## Project layout

| Path | What it does |
| --- | --- |
| `src-tauri/src/vault.rs` | Finds Tracks and their LLM-wiki layers; keeps every path inside the vault |
| `src-tauri/src/index.rs` | SQLite full-text search, `[[link]]` resolving (Obsidian rules) and backlinks |
| `src-tauri/src/pty.rs` | Terminal sessions that run the agent CLIs in a Track folder |
| `src-tauri/src/lib.rs` | Commands the UI calls, and the file watcher that keeps the index current |
| `src/components/` | React screens: Home, Track home, page view, editor, search, Agent panel |

## Roadmap

Done: vault, Tracks, editor, search, Agent panel, Today, Practice, Schedule, Mind, Skills, Toolkit and Labs on Linux. Next: a PDF reader with highlight-to-ask, and the Android app with sync.

## Browser preview

`npx vite build --base ./ --outDir dist-demo` builds a version that runs in a browser with a sample vault held in memory (`src/demo/`). Repack the sample with `node scripts/pack-demo.mjs <vault-folder>`.

## Publish a new version

1. Set the new version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` (and run `cargo check` in `src-tauri` so `Cargo.lock` follows).
2. Add a `## x.y.z` section to `CHANGELOG.md` saying what changed.
3. Push to `main`.

GitHub then builds and tests the Windows and Linux installers, publishes them as a release, and adds the version to the website. A push that keeps the same version number only builds and tests. `node scripts/release.mjs check` tells you if step 1 or 2 is incomplete.

Each release also carries `latest.json`, a signed description of the update that the app reads from `https://github.com/kay67l/rhetoric/releases/latest/download/latest.json`. The signing key is the `TAURI_SIGNING_PRIVATE_KEY` secret of the repository.

The website lives in `site/`. The guide is `site/guide.md`. The how-to video is recorded by `node scripts/record-howto.cjs` (needs Playwright and ffmpeg); to play it from YouTube instead, put the video's id in `site/video.json`. To see it on your computer: `node site/build.mjs`, then open `_site/index.html`.

## Licence

[MIT](LICENSE)
