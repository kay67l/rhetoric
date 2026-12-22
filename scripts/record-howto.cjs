/**
 * Records the how-to video from the browser preview, so it can be made again for each version.
 *
 *   node scripts/record-howto.cjs [chapter ...]
 *
 * Needs Playwright, ffmpeg and the voice (see howto-audio.mjs). Writes how-to.mp4, .vtt and
 * .webp in site/assets, and prints the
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
let RATE;

const STYLE = `
#cap{position:fixed;left:50%;bottom:36px;transform:translateX(-50%);z-index:2147483646;background:#fffcf4;color:#1f2a44;border-left:8px solid #ffd24d;border-radius:6px;padding:13px 24px;font:600 22px/1.3 "Inter Variable",sans-serif;width:max-content;max-width:880px;box-shadow:0 12px 40px #000a;opacity:0;transition:opacity .3s;pointer-events:none}
#cap small{display:block;font-weight:400;font-size:17px;margin-top:3px}
#cur{position:fixed;z-index:2147483647;width:24px;height:24px;margin:-12px;border-radius:50%;background:#ffd24dcc;border:2px solid #1f2a44;left:640px;top:360px;pointer-events:none;transition:left .5s,top .5s,transform .15s}
#card{position:fixed;inset:0;z-index:2147483645;background:#0a0d13;color:#eef2f0;display:none;place-content:center;justify-items:center;text-align:center;font:700 46px "JetBrains Mono Variable",monospace}
#card p{font:400 24px "Inter Variable",sans-serif;margin:14px}#card img{width:110px;margin:0 auto 10px}
.bit-bubble{display:none!important}`;

/** Each step: d.cap(caption, small print, what the voice says). The next step waits for the voice. */
const CHAPTERS = [
  ["Start: folders, Tracks and books", "?empty", async (d) => {
    await d.card("How to use Rhetoric", "Every feature, step by step", "Welcome to Rhetoric, a study app built around your own notes. This video goes through every feature, step by step.");
    await d.cap("Open an empty folder, or your Obsidian vault", "Your notes stay on your computer", "Start by opening a folder. It can be your Obsidian vault, or a new empty one. Your notes stay on your computer, as ordinary files.");
    await d.cap("Make a Track for each course", "", "Next, make a Track for each course. Type its name, and the semester if you like.");
    await d.click(d.button("Create your first Track"));
    await d.type("MATH 140 Algebra");
    await d.click(d.page.locator('input[placeholder="Sem 1"]'));
    await d.type("Sem 1");
    await d.click(d.page.locator("button[type=submit]"));
    await d.cap("Rhetoric makes the folders for you", "Sources, notes, questions and past questions", "Rhetoric makes the folders for you: sources, notes, questions, and past questions.");
    await d.cap("Add your books, slides and PDFs", "The agent reads them and is told never to edit them", "Then add your books, slides and PDFs. The agent can read them, and it's told never to change them.");
    await d.click(d.button("Add books"), 1500);
  }],
  ["Reading, editing and search", "", async (d) => {
    await d.cap("Click a note to read it", "Maths, links and tables show properly", "Click any note to read it. Maths, links and tables all show properly.");
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 1200);
    await d.cap("Files stay open as tabs and keep your place", "", "Files you open stay as tabs along the top. Each one keeps your place, even after you close the app.");
    await d.wait(1200);
    await d.cap("Split shows your writing beside the page", "Ctrl+E switches between reading and editing", "Split shows your writing beside the finished page. Control E switches between reading and editing, and your changes save by themselves.");
    await d.click(d.button(/^\s*Split/), 2500);
    await d.click(d.button(/^\s*Read/), 500);
    await d.cap("Ctrl+K searches all your notes", "", "Press Control K to search all of your notes at once.");
    await d.page.keyboard.press("Control+k");
    await d.wait(500);
    await d.type("matrix");
    await d.wait(1500);
    await d.page.keyboard.press("Escape");
    await d.cap("Ctrl+N makes a new note", "", "Control N makes a new note.");
    await d.page.keyboard.press("Control+n");
    await d.wait(1500);
    await d.click(d.button(/^Cancel$/), 300);
    await d.track("Algebra");
    await d.cap("All files lists everything in the course", "PDFs, Word, PowerPoint, pictures, audio and video open here too", "All files lists everything in the course. PDFs, Word documents, slides, pictures, audio and video all open inside Rhetoric.");
    await d.click(d.button(/^\s*All files/), 1500);
  }],
  ["The agent and the whiteboard", "", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 800);
    await d.cap("Ctrl+J opens the agent", "It can read every file in this course", "Control J opens the agent. That's the AI that answers your questions, and it can read every file in this course.");
    await d.page.keyboard.press("Control+j");
    await d.wait(1000);
    await d.cap("Choose Claude Code, Antigravity CLI or OpenCode", "Press Start and sign in once, with your own account", "Choose Claude Code, Antigravity, or OpenCode. Press Start, and sign in once with your own account. You install the agent separately, and the Settings page helps you with that.");
    await d.point(d.page.locator(".agent select"));
    await d.cap("Set up track stops Claude editing your sources", "", "With Claude Code, press Set up track once. It stops Claude from editing your books.");
    await d.point(d.button("Set up track"));
    await d.cap("Quick chat gives a conversation a name", "So you can come back to it later", "You can name a chat, so you can find it again and carry on later.");
    await d.click(d.button("Quick chat"), 2200);
    await d.click(d.button("Quick chat"), 300);
    await d.cap("These buttons ask common questions for you", "", "These buttons ask common questions for you. Quiz me on this page, explain this page, or turn my newest source into notes.");
    await d.point(d.button("Quiz me on this page"));
    await d.cap("Board is a whiteboard the agent writes on", "", "This is the best part. Press Board, and the agent explains on a whiteboard.");
    await d.click(d.button(/^\s*Board/), 1200);
    await d.click(d.page.getByText("Explain what I'm reading on the board"), 800);
    await d.cap("It works through the page step by step", "This is a sample answer", "It works through the page step by step, with equations, graphs and diagrams, right beside what you're reading. This one is a sample answer.");
    await d.wait(6500);
    await d.cap("Turn the board black, save it, or clear it", "", "You can turn the board black, save it to your notes, or clear it. Drag the edge to make your page wider.");
    await d.click(d.page.locator('button[title^="Turn it into"]'), 1600);
    await d.point(d.page.locator('button[title="Save this board to your notes"]'));
  }],
  ["Voice and Gemini", "", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 500);
    await d.page.keyboard.press("Control+j");
    await d.cap("Turn on voice to talk to the agent", "One 140 MB download. Speech becomes text on your own computer.", "You can also talk to the agent. Turn on voice once, and your speech is turned into text on your own computer.");
    await d.point(d.button("Turn on voice"));
    await d.cap("Talk sends what you say. Call is hands-free.", "In a call, the agent answers out loud and listens again", "Then, Talk sends what you say. Call is hands free: the agent answers out loud, and listens again.");
    await d.cap("Prefer Gemini? It opens in the same panel", "Send this page puts your note in its message box", "If you prefer Gemini, it opens in the same panel. Send this page puts your note into its message box.");
    await d.click(d.page.locator(".agent-mode button", { hasText: "Gemini" }), 1500);
    await d.page.keyboard.press("Control+j");
    await d.track("Algebra");
    await d.cap("The Gemini button on a Track bundles all your notes", "It can also bring in your old Gemini chats", "The Gemini button on a Track puts all your notes in one file that you can attach. It can also bring in your old Gemini chats.");
    await d.click(d.page.locator(".gemini-wrap button"), 1500);
  }],
  ["Ink: write by hand", "", async (d) => {
    await d.nav("Ink");
    await d.cap("Ink is paper for maths and diagrams", "Use a pen, a tablet or a mouse", "Ink is paper for maths and diagrams. Write with a pen, a drawing tablet, or a mouse.");
    await d.wait(800);
    await d.draw([[[0, 60], [0, 0], [26, 0], [30, 16], [22, 30], [0, 30], [30, 60]], [[55, 24], [85, 24]], [[55, 38], [85, 38]], [[112, 0], [126, 60], [140, 0]], [[158, 60], [176, 0]], [[196, 0], [196, 60]], [[186, 0], [206, 0]], [[186, 60], [206, 60]]]);
    await d.cap("Pick a colour, a thickness, or the highlighter", "Lined, grid or blank paper", "Pick a colour, a thickness, or the highlighter, and choose lined, grid, or blank paper.");
    await d.click(d.page.locator(".ink-colours button").nth(2), 400);
    await d.draw([[[0, 80], [210, 80]]]);
    await d.point(d.page.locator('select[title="Paper"]'), 200);
    await d.page.locator('select[title="Paper"]').selectOption("grid");
    await d.cap("Use my phone turns your phone into the pen", "Scan the code. Both must be on the same Wi-Fi.", "No pen? Press Use my phone and scan the code. What you write on your phone appears here, as long as both are on the same Wi-Fi.");
    await d.point(d.button("Use my phone"));
    await d.cap("Send to agent has your working checked", "", "Send to agent has your working read and checked.");
    await d.point(d.button("Send to agent"));
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 500);
    await d.page.keyboard.press("Control+j");
    await d.cap("Ink also opens beside the page you're reading", "", "You can also open Ink beside a page, so you can read and write at the same time.");
    await d.click(d.page.locator(".agent-mode button", { hasText: "Ink" }), 1800);
  }],
  ["Practice", "", async (d) => {
    await d.nav("Practice");
    await d.cap("Practice shows what is due today and this week", "", "Practice shows what is due today, and for the rest of the week.");
    await d.cap("Make questions and flashcards from your new notes", "It runs only when you press this button", "This button makes questions and flashcards from your new notes. It only runs when you press it.");
    await d.point(d.button("Make practice from my new notes"));
    await d.cap("Try the question first", "", "Open a question, and try it yourself first.");
    await d.click(d.button("Redo them"), 1800);
    await d.cap("Get a hint, or have the agent check your working", "", "If you're stuck, ask for a hint. When you're done, have the agent check your working.");
    await d.point(d.button("Check with the agent"));
    await d.cap("Write it by hand, or see it on the board", "", "You can write your answer by hand, or have the method explained on the whiteboard.");
    await d.click(d.button("Write it by hand"), 1500);
    await d.point(d.button("Explain on the board"));
    await d.nav("Practice");
    await d.cap("Flashcards come back just before you forget them", "Write Q: and A: lines in any note to make one", "Flashcards come back just before you'd forget them. To make your own, write a line starting with Q, and a line starting with A, in any note.");
    await d.click(d.button(/Flashcards/), 1500);
    await d.cap("Quizzes holds your question banks and scores", "", "Quizzes holds all your question banks, and your scores.");
    await d.click(d.button(/^\s*Quizzes/), 1500);
    await d.cap("Mistakes come back after 1, 3, 7 and 21 days", "", "And Mistakes collects what you got wrong. Questions come back after one, three, seven, and twenty-one days, until they stick.");
    await d.click(d.button(/^\s*Mistakes/), 1500);
  }],
  ["Today, Schedule, Path and the timer", "", async (d) => {
    await d.cap("Today shows your plan, your exams and what to practise", "", "Today is your first screen. It shows your plan, how long until each exam, and what to practise.");
    await d.cap("Schedule holds study blocks, classes and exams", "Press + on a day to add one", "Schedule holds your study blocks, classes and exams. Press the plus on any day to add one.");
    await d.nav("Schedule");
    await d.cap("Plan with the agent fills the week in with you", "Add exam starts a countdown", "Or let the agent plan the week with you. Add exam starts a countdown.");
    await d.point(d.button("Plan with the agent"), 1800);
    await d.point(d.button("Add exam"));
    await d.track("Algebra");
    await d.cap("Path is a map of what to learn, in order", "Click a step to practise it or mark it done", "On a Track, Path is a map of what to learn, in order. Click a step to open its notes, practise it, or mark it done.");
    await d.click(d.button(/^\s*Path/), 1800);
    await d.click(d.page.getByText("Matrices and determinants"), 1500);
    await d.cap("The focus timer stays on every screen", "25 minutes of work, then a 5 minute break", "The focus timer stays with you on every screen. Twenty-five minutes of work, then a five minute break.");
    await d.nav("Focus timer");
  }],
  ["Mind", "", async (d) => {
    await d.nav("Mind");
    await d.cap("Each star is a note", "It glows while you remember it and greys out as it fades", "Mind shows everything you know. Each star is a note. It glows while you still remember it, and greys out as it fades, so you can see what to revise.");
    await d.wait(1500);
    await d.cap("Drag to turn it. Scroll to zoom.", "", "Drag to turn it, scroll to zoom, and double click a star to open that note.");
    await d.drag(760, 380, 960, 330);
    await d.cap("Graph shows how your notes link", "", "Switch to Graph to see how your notes link to each other.");
    await d.click(d.page.locator(".main button", { hasText: /^\s*Graph/ }), 2500);
  }],
  ["Toolkit, Labs and Skills", "", async (d) => {
    await d.nav("Toolkit");
    await d.cap("A scientific calculator that knows units", "", "Toolkit has a scientific calculator that understands units.");
    await d.fill(d.page.locator(".main input[type=text], .main input:not([type])"), "5 kN / 2 m^2 to kPa");
    await d.page.keyboard.press("Enter");
    await d.wait(1000);
    await d.cap("It also does equations, calculus, matrices and statistics", "", "It also handles equations, calculus, matrices and statistics.");
    await d.click(d.button(/^Matrix$/), 1500);
    await d.cap("Below it is a graph plotter", "", "Below it, there's a graph plotter.");
    await d.show(d.page.getByText("Graph plotter"), 1500);
    await d.cap("Labs has simulations for circuits, forces and 3D shapes", "", "Labs has simulations for circuits, forces, and 3D shapes. It suggests more for your courses, and you can add your own.");
    await d.nav("Labs");
    await d.wait(1800);
    await d.click(d.page.getByText("3D surface plotter"), 2000);
    await d.nav("Skills");
    await d.cap("Skills teach the agent how to work with you", "Such as giving hints instead of answers", "Skills teach the agent how to work with you. For example, one makes it give hints instead of answers.");
    await d.cap("Discover finds more. Add my own takes a link or a file.", "", "Find more under Discover, or add your own from a link or a file.");
    await d.click(d.button(/^\s*Discover/), 1500);
  }],
  ["Settings and Bit", "", async (d) => {
    await d.nav("Settings");
    await d.cap("Settings: your name, theme, colour and background picture", "", "In Settings, add your name, and choose a theme, a colour, or a background picture. This is Whiteboard, and this is Blackboard.");
    await d.wait(3600);
    await d.click(d.button(/^Whiteboard$/), 1500);
    await d.click(d.button(/^Blackboard$/), 1500);
    await d.cap("Choose your default agent here too", "", "You can choose your default agent here too.");
    await d.show(d.page.getByText("Reset agent commands"), 1000);
    await d.click(d.button(/^Terminal$/), 300);
    await d.cap("Click Bit for a tip, a focus round, or to hide it", "", "And this is Bit. Click it for a tip, to start a focus round, or to hide it.");
    await d.click(d.page.locator(".bit-body"), 1000);
    await d.card("Free for Windows and Linux", "kay67l.github.io/rhetoric", "Rhetoric is free, and open source, for Windows and Linux. Download it from the website, and happy studying.");
  }],
];

function director(page, name, misses, voice, spoken) {
  const wait = (ms) => page.waitForTimeout(ms);
  let quiet = 0; // when the voice finishes its current line
  const say = async (line) => {
    await d.hush();
    const samples = voice.get(line);
    spoken.push({ line, at: Date.now() / 1000 + 0.15, samples });
    quiet = Date.now() + 150 + (samples.length / RATE) * 1000;
  };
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
    hush: () => wait(Math.max(0, quiet + 350 - Date.now())),
    button: (t) => page.locator("button", { hasText: t }),
    nav: (t) => click(page.locator(".nav-item", { hasText: t })),
    track: (t) => click(page.locator(".nav-item", { hasText: t })),
    point: (l, ms = 600) => attempt(l, () => wait(ms)),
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
    cap: async (t, small, line) => {
      await say(line);
      await page.evaluate(([t, small]) => {
        const c = document.getElementById("cap");
        c.textContent = t;
        if (small) c.append(Object.assign(document.createElement("small"), { textContent: small }));
        c.style.opacity = 1;
      }, [t, small]);
    },
    card: async (t, small, line) => {
      await say(line);
      await page.evaluate(() => (document.getElementById("cap").style.opacity = 0));
      await page.evaluate(([t, small]) => {
        const c = document.getElementById("card");
        c.replaceChildren(Object.assign(new Image(), { src: "logo.svg" }), Object.assign(document.createElement("div"), { textContent: t }), Object.assign(document.createElement("p"), { textContent: small }));
        c.style.display = "grid";
      }, [t, small]);
      await d.hush();
      await wait(500);
      if (name !== CHAPTERS.at(-1)[0]) await page.evaluate(() => (document.getElementById("card").style.display = "none"));
    },
  };
  return d;
}

/** Every line the voice says, found by running the chapters against a stand-in that does nothing. */
async function script() {
  const lines = [];
  const nothing = new Proxy(() => nothing, { get: (_, k) => (k === "then" ? undefined : nothing) });
  const d = new Proxy({}, { get: (_, k) => (k === "cap" || k === "card" ? async (_t, _s, line) => void lines.push(line) : nothing) });
  for (const [, , play] of CHAPTERS) await play(d);
  return lines;
}

async function record(browser, port, i, misses, voice) {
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
  const spoken = [];
  const d = director(page, title, misses, voice, spoken);
  await play(d);
  await d.hush();
  await cdp.send("Page.stopScreencast");
  const end = Date.now() / 1000;
  await page.close();
  const list = times.map((t, n) => `file '${path.join(dir, `${n}.jpg`)}'\nduration ${Math.max(0.01, (times[n + 1] ?? end) - t).toFixed(4)}\n`).join("");
  fs.writeFileSync(path.join(dir, "list.txt"), list);
  fs.writeFileSync(path.join(work, `c${i}.json`), JSON.stringify(spoken.map(({ line, at }) => ({ line, at: at - times[0] }))));
  const out = path.join(work, `c${i}.mp4`);
  await new Promise((ok, bad) =>
    spawn("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=25,scale=1920:1080,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-threads", "1", out], { stdio: "inherit" }).on("exit", (c) => (c ? bad(new Error(`ffmpeg ${c}`)) : ok())),
  );
}

(async () => {
  const { speak, music, wav, RATE: rate } = await import("./howto-audio.mjs");
  RATE = rate;
  fs.mkdirSync(work, { recursive: true });
  const voice = await speak(await script(), path.join(work, "voice"));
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
  // Three at a time, each in its own browser, so the recordings stay smooth.
  await Promise.all([0, 1, 2].map(async () => {
    const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
    for (let i; (i = queue.shift()) !== undefined; ) await record(browser, server.address().port, i, misses, voice);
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
  // Put each line where it was said, and turn the music down under the voice.
  const length = (p) => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]);
  const clock = (t, dot) => `${new Date(Math.round(t * 1000)).toISOString().slice(11, 19)}${dot}${String(Math.round(t * 1000) % 1000).padStart(3, "0")}`;
  const total = parts.reduce((t, p) => t + length(p), 0);
  const track = new Float32Array(Math.ceil(total * RATE));
  const cues = [];
  let t = 0;
  for (const [i, p] of parts.entries()) {
    console.log(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")} ${CHAPTERS[i][0]}`);
    for (const { line, at } of JSON.parse(fs.readFileSync(path.join(work, `c${i}.json`), "utf8"))) {
      const samples = voice.get(line);
      const from = Math.round((t + at) * RATE);
      samples.forEach((s, n) => from + n < track.length && (track[from + n] += s));
      cues.push([t + at, t + at + samples.length / RATE, line]);
    }
    t += length(p);
  }
  fs.writeFileSync(path.join(work, "voice.wav"), wav(track));
  fs.writeFileSync(path.join(work, "music.wav"), wav(music(total)));
  const assets = path.join(root, "site/assets");
  fs.writeFileSync(path.join(assets, "how-to.vtt"), `WEBVTT\n\n${cues.map(([a, b, l]) => `${clock(a, ".")} --> ${clock(b, ".")}\n${l}\n`).join("\n")}`);
  const out = path.join(assets, "how-to.mp4");
  const mix = "[1:a]loudnorm=I=-16:TP=-2:LRA=7,aresample=48000,asplit[v][key];[2:a]aresample=48000,loudnorm=I=-27:TP=-6,aresample=48000[m];[m][key]sidechaincompress=threshold=0.03:ratio=3:attack=80:release=900[low];[v][low]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[a]";
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(work, "all.txt"), "-i", path.join(work, "voice.wav"), "-i", path.join(work, "music.wav"), "-filter_complex", mix, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart", out]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "1", "-i", out, "-frames:v", "1", "-vf", "scale=1280:-1", path.join(assets, "how-to.webp")]);
})();
