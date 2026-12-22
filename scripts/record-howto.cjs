/**
 * Records the how-to video from the browser preview, so it can be made again for each version.
 *
 *   node scripts/record-howto.cjs [chapter ...]
 *
 * Needs Playwright and ffmpeg. Writes site/assets/how-to.mp4 and how-to.webp, and prints the
 * chapter times to paste under the video on YouTube. The courses are made up: keep it that way.
 */
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const work = path.join(require("node:os").tmpdir(), "rhetoric-howto");
const demo = path.join(work, "demo");

const STYLE = `
#cap{position:fixed;left:50%;bottom:36px;transform:translateX(-50%);z-index:2147483646;background:#fffcf4;color:#1f2a44;border-left:8px solid #ffd24d;border-radius:6px;padding:13px 24px;font:600 22px/1.3 "Inter Variable",sans-serif;width:max-content;max-width:880px;box-shadow:0 12px 40px #000a;opacity:0;transition:opacity .3s;pointer-events:none}
#cap small{display:block;font-weight:400;font-size:17px;margin-top:3px}
#cur{position:fixed;z-index:2147483647;width:24px;height:24px;margin:-12px;border-radius:50%;background:#ffd24dcc;border:2px solid #1f2a44;left:640px;top:360px;pointer-events:none;transition:left .5s,top .5s,transform .15s}
#card{position:fixed;inset:0;z-index:2147483645;background:#0a0d13;color:#eef2f0;display:none;place-content:center;justify-items:center;text-align:center;font:700 46px "JetBrains Mono Variable",monospace}
#card p{font:400 24px "Inter Variable",sans-serif;margin:14px}#card img{width:110px;margin:0 auto 10px}
.bit-bubble{display:none!important}`;

const CHAPTERS = [
  ["Start: folders, Tracks and books", "?empty", async (d) => {
    await d.card("How to use Rhetoric", "Every feature, step by step", 2600);
    await d.cap("Open an empty folder, or your Obsidian vault", "Your notes stay on your computer", 3600);
    await d.cap("Make a Track for each course");
    await d.click(d.button("Create your first Track"));
    await d.type("MATH 140 Algebra");
    await d.click(d.page.locator('input[placeholder="Sem 1"]'));
    await d.type("Sem 1");
    await d.click(d.page.locator("button[type=submit]"));
    await d.cap("Rhetoric makes the folders for you", "Sources, notes, questions and past questions", 3600);
    await d.cap("Add your books, slides and PDFs", "The agent reads them and is told never to edit them");
    await d.click(d.button("Add books"), 3000);
  }],
  ["Reading, editing and search", "", async (d) => {
    await d.cap("Click a note to read it", "Maths, links and tables show properly");
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 2800);
    await d.cap("Split shows your writing beside the page", "Ctrl+E switches between reading and editing");
    await d.click(d.button(/^\s*Split/), 3000);
    await d.click(d.button(/^\s*Read/), 500);
    await d.cap("Ctrl+K searches all your notes");
    await d.page.keyboard.press("Control+k");
    await d.wait(500);
    await d.type("matrix");
    await d.wait(2200);
    await d.page.keyboard.press("Escape");
    await d.cap("Ctrl+N makes a new note");
    await d.page.keyboard.press("Control+n");
    await d.wait(1800);
    await d.click(d.button(/^Cancel$/), 300);
    await d.track("Algebra");
    await d.cap("All files lists everything in the course", "PDFs, Word, PowerPoint, pictures, audio and video open here too");
    await d.click(d.button(/^\s*All files/), 3000);
  }],
  ["The agent and the whiteboard", "", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 1000);
    await d.cap("Ctrl+J opens the agent", "It can read every file in this course");
    await d.page.keyboard.press("Control+j");
    await d.wait(3200);
    await d.cap("Choose Claude Code, Antigravity CLI or OpenCode", "Press Start and sign in once, with your own account");
    await d.point(d.page.locator(".agent select"), 3200);
    await d.cap("Set up track stops Claude editing your sources");
    await d.point(d.button("Set up track"), 2600);
    await d.cap("Quick chat gives a conversation a name", "So you can come back to it later");
    await d.click(d.button("Quick chat"), 2400);
    await d.click(d.button("Quick chat"), 300);
    await d.cap("These buttons ask common questions for you");
    await d.point(d.button("Quiz me on this page"), 2600);
    await d.cap("Board is a whiteboard the agent writes on");
    await d.click(d.button(/^\s*Board/), 1200);
    await d.click(d.page.getByText("Explain what I'm reading on the board"), 1500);
    await d.cap("It works through the page step by step", "This is a sample answer", 3500);
    await d.cap("", "", 7000);
    await d.cap("Save the board to your notes, or clear it");
    await d.point(d.page.locator('button[title="Save this board to your notes"]'), 2600);
  }],
  ["Voice and Gemini", "", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 500);
    await d.page.keyboard.press("Control+j");
    await d.cap("Turn on voice to talk to the agent", "One 140 MB download. Speech becomes text on your own computer.");
    await d.point(d.button("Turn on voice"), 3800);
    await d.cap("Then Talk sends what you say, and Call is hands-free", "In a call, the agent answers out loud and listens again", 3800);
    await d.cap("Prefer Gemini? It opens in the same panel", "Send this page puts your note in its message box");
    await d.click(d.page.locator(".agent-mode button", { hasText: "Gemini" }), 3600);
    await d.page.keyboard.press("Control+j");
    await d.track("Algebra");
    await d.cap("The Gemini button on a Track bundles all your notes", "It can also bring in your old Gemini chats");
    await d.click(d.page.locator(".gemini-wrap button"), 3800);
  }],
  ["Ink: write by hand", "", async (d) => {
    await d.nav("Ink");
    await d.cap("Ink is paper for maths and diagrams", "Use a pen, a tablet or a mouse");
    await d.wait(1200);
    await d.draw([[[0, 60], [0, 0], [26, 0], [30, 16], [22, 30], [0, 30], [30, 60]], [[55, 24], [85, 24]], [[55, 38], [85, 38]], [[112, 0], [126, 60], [140, 0]], [[158, 60], [176, 0]], [[196, 0], [196, 60]], [[186, 0], [206, 0]], [[186, 60], [206, 60]]]);
    await d.cap("Pick a colour, a thickness, or the highlighter");
    await d.click(d.page.locator(".ink-colours button").nth(2), 600);
    await d.draw([[[0, 80], [210, 80]]]);
    await d.cap("Choose lined, grid or blank paper");
    await d.point(d.page.locator('select[title="Paper"]'), 300);
    await d.page.locator('select[title="Paper"]').selectOption("grid");
    await d.wait(1800);
    await d.cap("Use my phone turns your phone into the pen", "Scan the code. Both must be on the same Wi-Fi.");
    await d.point(d.button("Use my phone"), 3200);
    await d.cap("Send to agent has your working checked");
    await d.point(d.button("Send to agent"), 2600);
  }],
  ["Practice", "", async (d) => {
    await d.nav("Practice");
    await d.cap("Practice shows what is due today and this week", "", 3200);
    await d.cap("Make questions and flashcards from your new notes", "It runs only when you press this button");
    await d.point(d.button("Make practice from my new notes"), 3200);
    await d.cap("Open a question and try it first");
    await d.click(d.button("Redo them"), 2600);
    await d.cap("Get a hint, or have the agent check your working");
    await d.point(d.button("Check with the agent"), 2600);
    await d.cap("Or write it by hand");
    await d.click(d.button("Write it by hand"), 2600);
    await d.cap("Explain on the board teaches the method");
    await d.point(d.button("Explain on the board"), 2400);
    await d.nav("Practice");
    await d.cap("Flashcards come back just before you forget them", "Write Q: and A: lines in any note to make one");
    await d.click(d.button(/Flashcards/), 3200);
    await d.cap("Quizzes keeps your scores");
    await d.click(d.button(/Quizzes/), 2600);
    await d.cap("Mistakes come back after 1, 3, 7 and 21 days");
    await d.click(d.button(/Mistakes/), 3000);
  }],
  ["Today, Schedule, Path and the timer", "", async (d) => {
    await d.cap("Today shows your plan, your exams and what to practise", "", 3600);
    await d.nav("Schedule");
    await d.cap("Schedule holds study blocks, classes and exams", "Press + on a day to add one", 3200);
    await d.cap("Plan with the agent fills the week in with you");
    await d.point(d.button("Plan with the agent"), 2600);
    await d.cap("Add exam starts a countdown");
    await d.point(d.button("Add exam"), 2200);
    await d.track("Algebra");
    await d.cap("Path is a map of what to learn, in order");
    await d.click(d.button(/^\s*Path/), 2800);
    await d.cap("Click a step to practise it or mark it done");
    await d.click(d.page.getByText("Matrices and determinants"), 3200);
    await d.cap("The focus timer stays on every screen", "25 minutes of work, then a 5 minute break");
    await d.nav("Focus timer");
    await d.wait(2800);
    await d.nav("Focus timer");
  }],
  ["Mind", "", async (d) => {
    await d.nav("Mind");
    await d.cap("Each star is a note", "It glows while you remember it and greys out as it fades", 4200);
    await d.cap("Drag to turn it. Scroll to zoom.");
    await d.drag(760, 380, 960, 330);
    await d.wait(2200);
    await d.cap("Graph shows how your notes link");
    await d.click(d.page.locator(".main button", { hasText: /^\s*Graph/ }), 4200);
  }],
  ["Toolkit, Labs and Skills", "", async (d) => {
    await d.nav("Toolkit");
    await d.cap("A scientific calculator that knows units");
    await d.fill(d.page.locator(".main input[type=text], .main input:not([type])").first(), "5 kN / 2 m^2 to kPa");
    await d.page.keyboard.press("Enter");
    await d.wait(2400);
    await d.cap("It also does equations, calculus, matrices and statistics");
    await d.click(d.button(/^Matrix$/), 2600);
    await d.cap("And there is a graph plotter");
    await d.show(d.page.getByText("Graph plotter"), 3000);
    await d.nav("Labs");
    await d.cap("Labs has simulations for circuits, forces and 3D shapes", "", 2800);
    await d.click(d.page.getByText("3D surface plotter"), 3600);
    await d.nav("Skills");
    await d.cap("Skills teach the agent how to work with you", "Such as giving hints instead of answers", 3000);
    await d.cap("Discover finds more. Add my own takes a link or a file.");
    await d.click(d.button(/^\s*Discover/), 3200);
  }],
  ["Settings and Bit", "", async (d) => {
    await d.nav("Settings");
    await d.cap("Settings: your name, theme, colour and background picture");
    await d.click(d.button(/^Whiteboard$/), 2800);
    await d.cap("Choose your default agent here too");
    await d.show(d.page.getByText("Reset agent commands"), 3000);
    await d.click(d.button(/^Terminal$/), 300);
    await d.cap("Click Bit for a tip, a focus round, or to hide it");
    await d.click(d.page.locator(".bit-body"), 2800);
    await d.cap("");
    await d.card("Free for Windows and Linux", "kay67l.github.io/rhetoric", 3600);
  }],
];

function director(page, name, misses) {
  const wait = (ms) => page.waitForTimeout(ms);
  const at = async (l) => {
    await l.first().waitFor({ timeout: 4000 });
    await l.first().scrollIntoViewIfNeeded();
    const r = await l.first().boundingBox();
    return [r.x + Math.min(r.width / 2, 120), r.y + r.height / 2];
  };
  const move = async (x, y) => {
    await page.evaluate(([x, y]) => Object.assign(document.getElementById("cur").style, { left: `${x}px`, top: `${y}px` }), [x, y]);
    await wait(620);
  };
  const attempt = async (l, act) => {
    try {
      const [x, y] = await at(l);
      await move(x, y);
      await act(x, y);
    } catch (e) {
      misses.push(`${name}: ${l} ${e.message.split("\n")[0]}`);
    }
  };
  const click = (l, after = 700) =>
    attempt(l, async (x, y) => {
      await page.evaluate(() => {
        const c = document.getElementById("cur");
        c.style.transform = "scale(.6)";
        setTimeout(() => (c.style.transform = ""), 180);
      });
      await page.mouse.click(x, y);
      await wait(after);
    });
  const d = {
    page, wait, click,
    button: (t) => page.locator("button", { hasText: t }),
    nav: (t) => click(page.locator(".nav-item", { hasText: t })),
    track: (t) => click(page.locator(".nav-item", { hasText: t })),
    point: (l, ms = 1500) => attempt(l, () => wait(ms)),
    show: (l, ms) => attempt(l, () => wait(ms)),
    type: async (t) => { await page.keyboard.type(t, { delay: 55 }); await wait(250); },
    fill: (l, t) => attempt(l, async (x, y) => { await page.mouse.click(x, y); await page.keyboard.type(t, { delay: 45 }); await wait(400); }),
    drag: async (x1, y1, x2, y2) => { await move(x1, y1); await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 25 }); await page.mouse.up(); },
    draw: async (strokes) => {
      const r = await page.locator(".ink-canvas").boundingBox();
      for (const s of strokes) {
        const pts = s.map(([x, y]) => [r.x + 130 + x * 1.7, r.y + 70 + y * 1.7]);
        await page.mouse.move(...pts[0]);
        await page.mouse.down();
        for (const p of pts.slice(1)) await page.mouse.move(...p, { steps: 7 });
        await page.mouse.up();
        await wait(90);
      }
    },
    cap: async (t, small = "", ms = 0) => {
      await page.evaluate(([t, small]) => {
        const c = document.getElementById("cap");
        if (t) {
          c.textContent = t;
          if (small) c.append(Object.assign(document.createElement("small"), { textContent: small }));
        }
        c.style.opacity = t ? 1 : 0;
      }, [t, small]);
      await wait(ms);
    },
    card: async (t, small, ms) => {
      await page.evaluate(([t, small]) => {
        const c = document.getElementById("card");
        c.replaceChildren(Object.assign(new Image(), { src: "logo.svg" }), Object.assign(document.createElement("div"), { textContent: t }), Object.assign(document.createElement("p"), { textContent: small }));
        c.style.display = "grid";
      }, [t, small]);
      await wait(ms);
      await page.evaluate(() => (document.getElementById("card").style.display = "none"));
    },
  };
  return d;
}

async function record(browser, port, i, misses) {
  const [title, query, play] = CHAPTERS[i];
  const dir = path.join(work, `c${i}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  await page.goto(`http://127.0.0.1:${port}/index.html${query}`);
  await page.locator(".nav-item").first().waitFor();
  await page.evaluate((css) => {
    document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
    for (const id of ["cap", "cur", "card"]) document.body.append(Object.assign(document.createElement("div"), { id }));
  }, STYLE);
  const cdp = await page.context().newCDPSession(page);
  const times = [];
  cdp.on("Page.screencastFrame", (f) => {
    fs.writeFileSync(path.join(dir, `${times.length}.jpg`), Buffer.from(f.data, "base64"));
    times.push(f.metadata.timestamp);
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 2 });
  await play(director(page, title, misses));
  await cdp.send("Page.stopScreencast");
  await page.close();
  const list = times.map((t, n) => `file '${path.join(dir, `${n}.jpg`)}'\nduration ${Math.max(0.01, (times[n + 1] ?? t + 0.3) - t).toFixed(4)}\n`).join("");
  fs.writeFileSync(path.join(dir, "list.txt"), list);
  const out = path.join(work, `c${i}.mp4`);
  await new Promise((ok, bad) =>
    spawn("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=25,scale=1920:1080,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-threads", "1", out], { stdio: "inherit" }).on("exit", (c) => (c ? bad(new Error(`ffmpeg ${c}`)) : ok())),
  );
}

(async () => {
  fs.mkdirSync(work, { recursive: true });
  execFileSync("npx", ["vite", "build", "--config", "vite.demo.config.ts", "--outDir", demo], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
  const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
  const server = http.createServer((q, r) => {
    const f = path.join(demo, path.normalize(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(demo) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return void r.writeHead(404).end();
    r.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream" });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const only = process.argv.slice(2).map(Number);
  const queue = CHAPTERS.map((_, i) => i).filter((i) => !only.length || only.includes(i));
  const misses = [];
  // Two at a time, each in its own browser, so the recordings stay smooth.
  await Promise.all([0, 1].map(async () => {
    const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
    for (let i; (i = queue.shift()) !== undefined; ) await record(browser, server.address().port, i, misses);
    await browser.close();
  }));
  server.close();
  if (misses.length) {
    console.error(`Could not find:\n${misses.join("\n")}`);
    process.exitCode = 1;
  }
  const parts = CHAPTERS.map((_, i) => path.join(work, `c${i}.mp4`));
  if (!parts.every(fs.existsSync)) return;
  fs.writeFileSync(path.join(work, "all.txt"), parts.map((p) => `file '${p}'\n`).join(""));
  const out = path.join(root, "site/assets/how-to.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(work, "all.txt"), "-c", "copy", "-movflags", "+faststart", out]);
  let t = 0;
  for (const [i, p] of parts.entries()) {
    console.log(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")} ${CHAPTERS[i][0]}`);
    t += +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]);
  }
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "1", "-i", out, "-frames:v", "1", "-vf", "scale=1280:-1", path.join(root, "site/assets/how-to.webp")]);
})();
