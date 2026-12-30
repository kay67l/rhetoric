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
    await d.card("Installing on Windows?", "Press More info, then Run anyway. The download page shows how.", "If you install it on Windows, a blue window warns you, because the app isn't signed yet. For the installer from our website, press More info, then Run anyway. The download page shows you how.");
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
  ["Meditate first", "?meditate", async (d) => {
    await d.cap("Rhetoric opens with a quiet moment", "Choose how long", "Before you study, Rhetoric gives you a quiet moment. Choose how long, from two minutes up to twenty, or type your own number.");
    await d.click(d.page.locator(".calm-minutes button").first(), 700);
    await d.point(d.page.locator(".calm-with button").first(), 500);
    await d.point(d.page.locator(".calm-with button").last(), 500);
    await d.hush();
    await d.click(d.page.locator(".calm-go"), 900);
    await d.cap("Breathe with the circle", "The app stays shut until the time is up", "Breathe with the circle. The app stays shut until the time is up, and a soft bell tells you when.");
    await d.wait(6500);
    await d.cap("Not for you? Skip it", "", "If it's not for you, you can skip it the first time.");
    await d.click(d.button("Change the time"), 900);
    await d.click(d.button("Not for me"), 1500);
    await d.hush();
    await d.high(true);
    await d.cap("Meditate is always in the sidebar", "Every time, once a day, or never", "You'll always find it under Meditate. There you choose if Rhetoric asks every time, once a day, or never, and you see your last seven days.");
    await d.nav("Meditate");
    await d.wait(700);
    await d.click(d.button("Once a day"), 900);
    await d.point(d.page.locator(".calm-week"), 1200);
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
    await d.cap("Every note has a history", "Also when the agent changes it", "Every note has a history, even when the agent makes the change. Press the clock to see what changed, and bring an older version back. Deleted notes can come back too.");
    await d.app(async (_, call) => {
      const rel = "sem-1/math-140-algebra/notes/week-3-matrices.md";
      const text = await call("read_text", { rel });
      await call("write_text", { rel, by: "other", content: text.replace("has no unique solution.", "has no unique solution, because the two lines are parallel or the same.") });
    });
    await d.click(d.page.locator('button[title^="History"]'), 3500);
    await d.point(d.button("Bring this version back"), 1500);
    await d.hush();
    await d.page.keyboard.press("Escape");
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
    await d.cap("The agent is a separate install", "Free steps for OpenCode: kay67l.github.io/rhetoric/agent", "The agent is a separate program that you install once. You can choose OpenCode, which has free models and needs no account, or Claude Code, or Antigravity. Our website takes you through it, step by step. Then press Start.");
    await d.point(d.page.locator(".agent select"));
    await d.cap("Set up track stops Claude editing your sources", "", "With Claude Code, press Set up track once. It stops Claude from editing your books.");
    await d.point(d.button("Set up track"));
    await d.cap("Coach gives hints, not answers", "Say \"show me\" when you want the full answer", "Want to work it out yourself? Turn on Coach. The agent asks what you think first, and gives one hint at a time. Say show me, when you want the full answer.");
    await d.click(d.button(/^\s*Coach/), 3500);
    await d.hush();
    await d.click(d.button("Turn it off"), 500);
    await d.cap("Quick chat gives a conversation a name", "So you can come back to it later", "You can name a chat, so you can find it again and carry on later.");
    await d.click(d.button("Quick chat"), 2200);
    await d.click(d.button("Quick chat"), 300);
    await d.cap("These buttons ask common questions for you", "", "These buttons ask common questions for you. Quiz me on this page, explain what I'm looking at, or turn my newest source into notes.");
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
  ["Live simulations", "", async (d) => {
    const sim = d.page.frameLocator(".sim-frame");
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 600);
    await d.page.keyboard.press("Control+j");
    await d.wait(500);
    await d.cap("Simulate builds a topic you can play with", "Type any topic, and press Build it", "Some ideas are easier to see than to read. Press Simulate, type a topic, and the agent builds it as a live simulation.");
    await d.click(d.page.locator(".agent button", { hasText: "Simulate" }).first(), 1200);
    await d.click(d.page.locator(".sim-start input"), 200);
    await d.type("A matrix times a vector");
    await d.click(d.button("Build it"), 600);
    await d.page.locator(".sim-frame").waitFor({ timeout: 20000 });
    await d.hush();
    await d.wait(800);
    await d.cap("It plays beside the agent", "This is a sample. The arrows go through the steps.", "It plays beside the agent. Go through the steps, and each one tells you what happens, and why. This one is a sample.");
    for (const ms of [3000, 3000, 3000]) await d.click(sim.locator("#steps .next"), ms);
    await d.cap("Drag to turn it, and change the numbers", "", "Drag to turn it, scroll to zoom, and change the numbers.");
    await d.turn(d.page.locator(".sim-frame"));
    await d.wait(1200);
    await d.high(true);
    await d.cap("Ask for a change in your own words", "Or save it as one file for a friend", "To change it, say what you want in your own words. You can also save it as one file, that opens in any browser.");
    await d.click(d.page.locator(".sim-ask textarea"), 200);
    await d.type("add a second vector");
    await d.point(d.button("Change this one"), 700);
    await d.high(false);
    await d.point(d.page.locator('.sim-stage button[title^="Save it as one file"]'), 900);
    await d.hush();
    await d.click(d.page.locator('.sim-stage button[title="Close"]'), 400);
    await d.page.keyboard.press("Control+j");
    await d.nav("Labs");
    await d.cap("Labs has 16 simulations ready to play", "They need no internet and no agent", "Labs has sixteen more, ready to play, for maths, mechanics, electricity, drawing, and machine learning. They need no internet, and no agent.");
    await d.show(d.page.getByText("Ready to play"), 1500);
    await d.click(d.page.locator(".sim-card", { hasText: "slope" }), 3500);
    await d.hush();
    await d.click(d.page.locator('.sim-stage button[title="Close"]'), 500);
    await d.cap("Or have the agent make a short video", "It needs a free program, installed once", "The agent can also make a short animated video of a topic. That needs a free program, which you install once.");
    await d.point(d.button("Make a video instead"), 1200);
  }],
  ["Path: a tutorial for every topic", "", async (d) => {
    const sim = d.page.frameLocator(".tut-sim iframe");
    await d.track("Algebra");
    await d.cap("Path shows what to learn, in order", "Your agent can draft it for you", "On a Track, Path shows what to learn, in order, with one idea in each step. Your agent can draft it from your course, and you can add steps yourself.");
    await d.click(d.button(/^\s*Path/), 1800);
    await d.cap("See it as chapters, or as a flowchart", "A long path opens as chapters", "You can see it as a flowchart, or as chapters that show how much of each is done.");
    await d.click(d.button(/^\s*Chapters/), 2200);
    await d.cap("Find a step by typing a word", "", "To find something, just type a word. It also looks inside your tutorials.");
    await d.click(d.page.locator(".path-find input"), 200);
    await d.type("matri");
    await d.wait(1500);
    await d.hush();
    await d.click(d.button(/^\s*Flowchart/), 1200);
    await d.high(true);
    await d.cap("Split a step that holds several topics", "Your agent can make the list", "If a step holds several topics, Rhetoric offers to split it. Write one topic on each line, or let your agent make the list, and each one gets its own tutorial.");
    await d.click(d.page.locator(".path-back button", { hasText: /^\s*Split/ }), 1800);
    await d.point(d.page.locator(".split-one textarea"), 900);
    await d.point(d.page.locator(".split-foot button").nth(1), 900);
    await d.hush();
    await d.click(d.page.locator('.path-split button[title="Close"]'), 600);
    await d.cap("Click a topic to learn it", "", "Never seen a topic before? Click it on the path.");
    await d.click(d.page.locator(".path-canvas").getByText("Matrices and determinants"), 900);
    await d.cap("Choose how it teaches you", "Ultimate teacher, 3Blue1Brown style, or another one", "First, choose how you want to be taught. Ultimate teacher takes you through the whole topic, and every kind of question. Or choose the style of Three Blue One Brown, the maths channel, where every point is shown first.");
    await d.click(d.page.locator(".teach-button"), 2500);
    await d.cap("Add a teaching skill of your own", "From GitHub, a file, or your own words", "Or add a teaching skill of your own, from GitHub, from a file, or in your own words.");
    await d.click(d.button("Add a teaching skill"), 1800);
    await d.hush();
    await d.page.keyboard.press("Escape");
    await d.cap("Your own books come first", "Untick this to use only your own files", "Your own books always come first. The agent also looks in your other Tracks, and in good free textbooks and past papers online, so nothing is left out. Untick this if you don't want that.");
    await d.point(d.page.locator(".teach-beyond input"), 1200);
    await d.hush();
    await d.click(d.button("Start the tutorial"), 900);
    await d.cap("The agent writes short pages", "This one is a sample", "Then press Start the tutorial. Your agent writes short pages: each idea, the reason for it, and questions worked out line by line. You can start on the first page while it makes the rest. This one is a sample.");
    await d.page.locator(".tut-page").waitFor({ timeout: 20000 });
    await d.high(true);
    await d.page.locator(".tut-sim iframe").waitFor({ timeout: 20000 });
    await d.hush();
    await d.cap("Every point has its own live simulation", "It plays by itself while you read", "Every point has its own live simulation. It plays by itself, and one or two lines tell you what to watch.");
    await d.wait(9000);
    await d.hush();
    await d.click(d.page.locator(".tut-dots button[role=tab]").nth(2), 700);
    await d.cap("Guess before you see the answer", "A wrong guess helps you remember too", "Answers stay hidden until you guess. Type your guess, show the answer, and say if you had it.");
    await d.click(d.page.locator(".tut-guess textarea"), 200);
    await d.type("It goes flat, so the area is 0");
    await d.click(d.button("Show the answer"), 1500);
    await d.show(d.page.locator(".tut-sim"), 4500);
    await d.click(d.button("I had it"), 700);
    await d.hush();
    await d.click(d.page.locator(".tut-dots button[role=tab]").nth(3), 700);
    await d.cap("Each page says where it comes from", "Your own file, or beyond your course", "Each page says where it comes from: your own file, or a source beyond your course.");
    await d.wait(3500);
    await d.point(d.page.locator(".tut-page", { hasText: "Beyond your course" }).locator("a[href]"), 1800);
    await d.hush();
    await d.click(d.page.locator(".tut-dots button[role=tab]").nth(8), 700);
    await d.high(false);
    await d.cap("The speaker reads it aloud", "Larger fills the window", "Press the speaker to have it read aloud, or Larger to fill the window.");
    await d.point(d.page.locator('.tut-head button[title^="Read the simulations"]'), 1200);
    await d.point(d.button("Larger"), 900);
    await d.hush();
    await d.high(true);
    await d.cap("Sometimes it stops and asks you first", "Think, then press Show me", "Sometimes it stops before the key moment, and asks what you think. Press Show me to go on.");
    await sim.locator("#steps .go").waitFor({ timeout: 40000 });
    await d.wait(1800);
    await d.click(sim.locator("#steps .go"), 1500);
    await d.cap("Stop it, go back, or skip ahead", "It is live, so you can also drag things", "You can stop it, go back, or skip ahead at any time. It's live, so you can also turn the picture, and drag things.");
    await d.wait(3500);
    await d.point(sim.locator("#steps .prev"), 700);
    await d.click(sim.locator("#steps .next"), 600);
    await sim.locator("#controls input").first().waitFor({ timeout: 40000 });
    await d.cap("Then the sliders are yours", "", "When it's over, the sliders are yours. Move them, and see what changes.");
    await d.slide(sim.locator("#controls input[type=range]"));
    await d.hush();
    await d.cap("Simulation not right? Say so", "Ask for 3D, or say what should change", "If a simulation looks wrong, press Not right. Say that the picture doesn't match the words, ask for it in 3D, or say what should change. Your agent changes it, and it plays in the same place.");
    await d.click(d.button("Not right?"), 1500);
    await d.point(d.page.locator(".tut-wrong .chip").first(), 900);
    await d.point(d.page.locator(".tut-wrong input"), 900);
    await d.hush();
    await d.click(d.button("Not right?"), 400);
    await d.high(false);
    await d.cap("Need more on a page?", "Another way, one more example, or a harder one", "If a page isn't clear, press Explain it another way. You can also see how questions use the idea, or ask for a harder one, up to the level of your exam. The answer becomes a new page, right after this one.");
    await d.point(d.button("How do questions use this?"), 900);
    await d.point(d.button("A harder one"), 900);
    await d.click(d.button("Explain it another way"), 5500);
    await d.hush();
    await d.cap("See what the tutorial covers", "Ideas, kinds of question, and how hard it gets", "This button shows everything that belongs to the topic, and which page teaches it. What was left out is at the top, with the reason.");
    await d.click(d.page.locator(".cover-button"), 3500);
    await d.cap("Teach me this adds the missing pages", "The list can miss something too, so check your outline", "Press Teach me this, and your agent adds the missing pages. The list can miss something too, so compare it with your course outline.");
    await d.click(d.page.locator(".cover-gaps button", { hasText: "Teach me this" }), 1800);
    await d.hush();
    await d.wait(5500);
    await d.cap("The buttons at the top", "Save it as a note, or have a new one written", "At the top, you can save the whole tutorial as a note, have a new one written, or change who teaches you.");
    await d.point(d.page.locator('.tut-head button[title^="Save the whole"]'), 900);
    await d.point(d.page.locator('.tut-head button[title^="Write a new"]'), 900);
    await d.point(d.page.locator(".tut-head .teach-button"), 900);
    await d.click(d.page.locator(".tut-dots button[role=tab]").last(), 700);
    await d.cap("At the end, see what stays", "Practise, make flashcards, or explain it back", "At the end, see what stays. Practise every kind of question the tutorial covered, from easy to hard. Make flashcards, or explain the topic back to your agent, by voice or by typing.");
    await d.point(d.page.locator(".tut-end button", { hasText: "Practise, easy to hard" }), 900);
    await d.point(d.page.locator(".tut-end button", { hasText: "Explain it back" }), 900);
    await d.hush();
    await d.click(d.page.locator(".tut-end button", { hasText: "Mark as done" }), 700);
    // What the agent would write after the topic was explained back to it.
    await d.app(async (_, call) => {
      const day = new Date().toISOString().slice(0, 10);
      await call("write_text", { rel: `sem-1/math-140-algebra/questions/explained/${day}-matrices-and-determinants.md`, by: "other", content: "# Matrices and determinants\n\n## Left out\n\n- What the sign of the determinant tells you\n\n## Not right\n\n- None\n" });
    });
    await d.page.keyboard.press("Control+j");
    await d.click(d.page.locator(".tut-head button").first(), 1200);
    await d.cap("Strong, Getting there or Needs work", "Click a topic to see why", "Back on the path, each topic shows if it's strong, getting there, or needs work. That comes from your questions, quizzes, and tutorials. Click a topic to see why.");
    await d.point(d.page.locator(".path-levels"), 900);
    await d.point(d.page.locator(".path-known"), 1200);
    await d.cap("What you left out shows here", "Teach me this adds a page about just that", "If you explained it back, what you left out shows here too. Teach me this adds a page about just that.");
    await d.point(d.button("Teach me this"), 1500);
    await d.hush();
    await d.cap("Finished topics come back as a short quiz", "After 2, 7, 21, 60 and 120 days", "Topics you mark as done come back as a short quiz, after two days, then seven, twenty-one, sixty, and a hundred and twenty. You find them here, and in Practice. Nothing starts until you press it.");
    await d.point(d.page.locator(".path-back.again button"), 1500);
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
    await d.cap("Ink is paper for maths and diagrams", "Use a pen, a tablet or a mouse", "Ink is paper for maths and diagrams. Write with a pen, a drawing tablet, or a mouse. Here you find the pages of all your courses.");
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
  ["Share a note with a friend", "", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.getByText("Week 3"), 800);
    await d.cap("Share makes one file of a note", "There is a Share button on the board too", "To send a note to a friend, press Share. It makes one file, with the maths, pictures and diagrams inside. You can share the whiteboard too.");
    await d.click(d.button(/^\s*Share/), 1200);
    await d.cap("Add your name, or leave it empty", "", "Add your name if you want, then save the file.");
    await d.point(d.page.locator("#share-by"));
    await d.click(d.button("Save the file"), 1500);
    await d.cap("Send it on WhatsApp, by email or on a USB stick", "It opens in any browser, on a phone too", "Send it on WhatsApp, by email, or on a USB stick. It opens in any browser, even on a phone, so your friend doesn't need Rhetoric.");
    await d.hush();
    await d.click(d.button(/^Done$/), 500);
    await d.cap("Got a note from a friend? Press Ctrl+N", "Then Add a note from a friend", "If a friend sends you one, press Control N, then Add a note from a friend, and choose the file.");
    await d.page.keyboard.press("Control+n");
    await d.wait(700);
    await d.point(d.button("Add a note from a friend"));
    await d.hush();
    await d.open(d.page.locator("input[type=file][accept*=html]"));
    await d.cap("Read it, choose a Track, and add it", "", "Read it first, choose a Track, and add it to your notes.");
    await d.wait(1500);
    await d.point(d.button("Add to my notes"), 1200);
  }],
  ["Reading a book: guess first, then check", "", async (d) => {
    await d.book("sem-1/math-140-algebra/sources");
    await d.track("Algebra");
    await d.click(d.button(/^\s*All files/), 900);
    await d.cap("Open a book from the course", "", "Rhetoric also helps you remember what you read. Open a book from the course.");
    const file = d.page.getByText("Linear algebra", { exact: false }).last();
    if (!(await file.isVisible())) await d.click(d.page.locator(".main, .content").getByText("sources").last(), 700);
    await d.click(file, 2000);
    await d.cap("Guess first asks about a chapter before you read it", "A wrong guess helps you remember too", "Before a chapter, press Guess first. The agent asks a few questions about it, and you guess the answers. A wrong guess helps you remember too.");
    await d.click(d.page.locator(".doc-bar button", { hasText: "Guess first" }), 1500);
    await d.hush();
    await d.high(true);
    await d.click(d.button("Write the questions"), 800);
    await d.page.keyboard.press("Control+j");
    await d.app(async (_, call) => {
      const g = Object.values(JSON.parse(localStorage.getItem("rhetoric.guess") ?? "{}"))[0];
      if (g) await call("write_text", { rel: g.rel, by: "other", content: "# Guess first\n\n### Q1\nWhat happens to a vector when you multiply it by a negative number?\n\n### Q2\nWhen can two vectors not reach every point of the plane?\n\n### Q3\nHow can you tell that two vectors are at a right angle?\n\n### Q4\nWhy do we measure the length of a vector with a square root?\n" });
    });
    await d.cap("The questions stay beside the book", "These are sample questions", "Then start reading. The questions stay beside the book, and you write down each answer when you find it. These are sample questions.");
    await d.page.locator(".guess-card textarea").first().waitFor({ timeout: 15000 });
    await d.click(d.page.locator(".guess-card textarea"), 200);
    await d.type("It turns around");
    await d.click(d.button("Start reading"), 900);
    await d.click(d.page.locator(".guess-pill"), 900);
    await d.click(d.page.locator(".guess-card textarea"), 200);
    await d.type("It points the opposite way");
    await d.click(d.button("Found on page"), 1200);
    await d.hush();
    await d.click(d.page.locator('.guess-card button[title="Fold away"]'), 400);
    await d.high(false);
    await d.cap("Finished a chapter? Check what you kept", "A short quiz and flashcards from exactly those pages", "When you finish a chapter, Rhetoric offers a short quiz and flashcards, made from exactly those pages. You can press this button at any time.");
    await d.click(d.page.locator(".doc-bar button", { hasText: "Finished a chapter" }), 2500);
    await d.point(d.button("Make them"), 1500);
  }],
  ["Read in passes, and sort what you read", "", async (d) => {
    await d.book("sem-1/math-140-algebra/sources");
    await d.cap("A long chapter is easier in four short rounds", "", "A long chapter is easier in four short rounds. Open the book, and press Read in passes.");
    await d.track("Algebra");
    await d.click(d.button(/^\s*All files/), 900);
    const file = d.page.getByText("Linear algebra", { exact: false }).last();
    if (!(await file.isVisible())) await d.click(d.page.locator(".main, .content").getByText("sources").last(), 700);
    await d.click(file, 2000);
    await d.click(d.page.locator(".doc-bar button", { hasText: "Read in passes" }), 1500);
    await d.hush();
    await d.high(true);
    await d.click(d.button("Just skim it"), 700);
    await d.cap("Skim, main ideas, read, then the gaps", "The panel says what to do, and for how long", "First, only skim it. The panel tells you what to do, and for about how long. Write one line about what it's about.");
    await d.click(d.page.locator(".pass-ask textarea"), 200);
    await d.type("Arrows, and what you can do with them");
    await d.hush();
    await d.click(d.button("Next: main ideas"), 600);
    await d.cap("Then write down the main ideas", "Put them on a map if you like", "Next, write down the main ideas. You can put them on a map, and draw how they hang together.");
    await d.click(d.page.locator(".pass-ask textarea"), 200);
    for (const t of ["Vector", "Scaling", "Length"]) { await d.type(t); await d.page.keyboard.press("Enter"); }
    await d.point(d.button("Draw how they hang together"), 700);
    await d.hush();
    await d.click(d.button("Next: read"), 700);
    await d.cap("While you read, sort what you find", "Steps, a comparison, an idea, evidence or a detail", "Now read it properly, and sort what you find. Mark some words in the book, or type them. Then say what they are: steps, a comparison, an idea, evidence, or a detail.");
    await d.click(d.page.locator(".sorter input"), 200);
    await d.type("Add two vectors part by part");
    await d.click(d.page.locator(".kinds .k-do"), 900);
    await d.click(d.page.locator(".sorter input"), 200);
    await d.type("The sign of a dot product");
    await d.click(d.page.locator(".kinds .k-detail"), 700);
    await d.click(d.page.locator(".sorter input"), 200);
    await d.type("Two vectors reach every point");
    await d.click(d.page.locator(".kinds .k-idea"), 700);
    await d.cap("Each kind has its own next step", "Practise it, test it, map it, or make a card", "Each kind has its own next step. Practise the steps, test the comparison, put the idea on your map, or make a card. Your agent can check your sorting, with questions.");
    await d.point(d.button("Practise it"), 900);
    await d.point(d.button("Make a card"), 900);
    await d.point(d.button("Check my sorting"), 900);
    await d.hush();
    await d.click(d.button("Next: gaps"), 700);
    await d.cap("Last, go back only for the gaps", "Stop after any round and go on later", "Last, write down what you couldn't say, and go back only for that. You can stop after any round, and it waits for you.");
    await d.click(d.page.locator(".pass-ask textarea"), 200);
    await d.type("Why a right angle gives zero");
    await d.point(d.button("Quiz me on it"), 1200);
  }],
  ["Maps: draw a topic from memory", "", async (d) => {
    await d.track("Algebra");
    await d.cap("Close the book, and draw what you know", "Open a Track, then Mind, then My maps", "Here's a strong way to learn. Close the book, and draw how a topic hangs together. Open a Track, then Mind, then My maps, and name your map.");
    await d.click(d.page.locator(".tabs button", { hasText: "Mind" }), 700);
    await d.click(d.button("My maps"), 900);
    await d.click(d.page.locator(".maps-new input"), 200);
    await d.type("Determinants");
    await d.click(d.button("New map"), 1000);
    await d.high(true);
    await d.cap("Type an idea, then press Enter", "Drag an idea to move it", "Type an idea, and press Enter. Drag the ideas to where they belong.");
    for (const t of ["Determinant", "Area", "Inverse"]) { await d.click(d.page.locator(".map-bar input"), 100); await d.type(t); await d.page.keyboard.press("Enter"); await d.wait(300); }
    await d.place("Determinant", 0.25, 0.4);
    await d.place("Area", 0.7, 0.3);
    await d.place("Inverse", 0.7, 0.65);
    await d.cap("Drag from the edge to draw an arrow", "Then write what the arrow means", "To draw an arrow, drag from the edge of one idea to another. Then write what it means, such as causes, or needs.");
    await d.arrow("Determinant", "Area", "says how much it grows");
    await d.arrow("Inverse", "Determinant", "needs it not to be 0");
    await d.hush();
    await d.track("Algebra");
    await d.cap("Group ideas, and make the main one large", "This is a finished sample", "This is a finished one. You can draw a box around ideas that belong together, and make the main idea large.");
    if (!(await d.page.locator(".maps-card").first().isVisible())) await d.click(d.page.locator(".tabs button", { hasText: "Mind" }), 700);
    await d.click(d.page.locator(".maps-card", { hasText: "Systems of equations" }), 1500);
    await d.point(d.page.locator(".map-bar button", { hasText: "Group" }), 700);
    await d.cap("Question my map finds the weak places", "The agent asks. It never draws for you.", "Then press Question my map. Your agent asks about weak arrows, and about what's missing. It never draws the map for you, because drawing it is how you learn.");
    await d.click(d.page.locator(".map-ask"), 4500);
    await d.click(d.page.locator(".map-asks li .linkish"), 1500);
    await d.click(d.page.locator(".map-tick"), 1500);
  }],
  ["Practice", "", async (d) => {
    await d.nav("Practice");
    await d.cap("Practice shows what is due today and this week", "", "Practice shows what is due today, and for the rest of the week.");
    await d.cap("Make questions and flashcards from your new notes", "It runs only when you press this button", "This button makes questions and flashcards from your new notes. It only runs when you press it.");
    await d.point(d.button("Make practice from my new notes"));
    await d.cap("One page for all your courses", "Or press the courses you want", "This page is for all your courses together. Press the ones you want at the top. Each Track has the same page for that course only.");
    await d.point(d.page.locator(".course-pick button", { hasText: "Algebra" }), 1200);
    await d.cap("Try again what you missed", "", "Redo them starts a quiz with the questions you missed.");
    await d.point(d.button("Redo them"), 1200);
    await d.cap("Flashcards come back just before you forget them", "Write Q: and A: lines in any note to make one", "Flashcards come back just before you'd forget them, and the ones you keep missing come back more often. To make your own, write a line starting with Q, and a line starting with A, in any note.");
    await d.click(d.button(/Flashcards/), 1500);
    await d.cap("Mistakes come back after 1, 3, 7 and 21 days", "", "And Mistakes collects what you got wrong. A question comes back after one, three, seven, and twenty-one days, until it sticks.");
    await d.click(d.button(/^\s*Mistakes/), 1500);
    await d.track("Algebra");
    await d.click(d.page.locator(".tabs button", { hasText: "Practice" }), 700);
    await d.cap("Explain a topic aloud, without the book", "You can type it instead", "You can also explain a topic aloud, without looking at the book. Say everything you know, or type it instead.");
    await d.click(d.button("Explain a topic aloud"), 900);
    await d.click(d.page.locator("#explain-topic"), 200);
    await d.type("Determinants");
    await d.point(d.button("Turn on voice"), 500);
    await d.hush();
    await d.click(d.button("Type it instead"), 500);
    await d.cap("The agent tells you what you left out", "", "Then the agent compares it with your book, tells you what you left out, and can turn that into flashcards.");
    await d.click(d.page.locator(".explain-text"), 200);
    await d.type("The determinant of a two by two matrix is ad minus bc. If it is zero there is no inverse.");
    await d.point(d.button("What did I leave out?"), 1200);
  }],
  ["Easy cards and stubborn cards", "", async (d) => {
    // Three cards that are easy by now, and one that was missed twice in a row.
    await d.app(async (_, call) => {
      const now = new Date();
      const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
      const rel = "sem-1/math-140-algebra/questions/flashcards/limits.md";
      const cards = [["When does a limit exist?", "When the left and the right limit are the same."], ["What does a limit tell you?", "The value a function comes close to."], ["When is a function continuous at $a$?", "When the limit at $a$ equals $f(a)$."], ["What is a derivative?", "The slope of the curve at one point."]];
      await call("write_text", { rel, content: `# Limits\n\n${cards.map(([q, a]) => `Q: ${q}\nA: ${a}`).join("\n\n")}\n` });
      const state = (o) => ({ due: "2099-01-01", interval: 6, ease: 2.5, reps: 3, lapses: 0, last: "2026-12-01", ...o });
      const all = Object.fromEntries((await call("cards", { dirs: [""] })).map((c) => [c.id, state({ reps: 1 })]));
      cards.forEach(([q], i) => (all[`${rel}#${q}`] = i < 3 ? state() : state({ due: day, reps: 0, lapses: 2, wrong: 2, interval: 0 })));
      await call("write_text", { rel: ".rhetoric/reviews.json", content: JSON.stringify(all) });
    });
    await d.track("Algebra");
    await d.click(d.page.locator(".tabs button", { hasText: "Practice" }), 600);
    await d.click(d.button(/^\s*Flashcards/), 700);
    await d.cap("Easy cards become one harder question", "It asks how they affect each other", "When you know some cards by heart, they teach you little. Rhetoric offers to put them together into one harder question, about how they affect each other.");
    await d.click(d.button("Make it harder"), 1800);
    await d.point(d.page.locator(".harder-cards label"), 700);
    await d.cap("Your agent writes it, or you do", "Miss it, and the easy cards come back", "Your agent can write it, or you can write it yourself. The easy cards rest behind it, and come back if you miss it.");
    await d.point(d.button("Ask my agent"), 700);
    await d.click(d.button("Write it myself"), 1200);
    await d.hush();
    await d.click(d.page.locator('.harder button[title="Close"]'), 500);
    await d.cap("Some cards just don't stick", "", "Some cards just don't stick. Watch what happens when you miss one three times in a row.");
    await d.click(d.button(/Review all/), 900);
    await d.page.keyboard.press("Space");
    await d.wait(1200);
    await d.hush();
    await d.page.keyboard.press("1");
    await d.wait(900);
    await d.high(true);
    await d.cap("Stop, and repair the card", "Five minutes on the idea, not another turn", "Rhetoric stops showing it, and asks you to repair it. What is it like? What does it belong with? How would you say it yourself?");
    await d.click(d.page.locator("#repair-0"), 200);
    await d.type("Like the speed of a car at one moment");
    await d.point(d.page.locator(".repair-help button"), 700);
    await d.hush();
    await d.cap("It comes back tomorrow, with your words on it", "Or delete a card you don't need", "The card comes back tomorrow, with your own words on it. And if you don't need a card, you can delete it.");
    await d.point(d.button("I don't need this card"), 700);
    await d.click(d.button("Keep it with the card"), 1500);
  }],
  ["Your question bank", "", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.locator(".tabs button", { hasText: "Practice" }), 700);
    await d.cap("Every question you have is in one place", "Open a Track, then Practice, then Question bank", "Every question you have is in one place. Open a Track, then Practice, then Question bank. The questions from your quizzes and mock exams are here too.");
    await d.click(d.button("Question bank"), 1200);
    await d.cap("Right once is solved. Right again later is mastered.", "The bar shows how far you are in a topic", "They're sorted by topic. Get a question right once, and it's solved. Get it right again on a later day, and it's mastered. The bar shows how far you are.");
    await d.click(d.page.locator(".bank-name"), 1800);
    await d.hush();
    await d.cap("Click a question, and try it first", "Type it, write it by hand, or snap your paper", "Click a question, and try it yourself first. Type your answer, write it by hand, or take a photo of your paper.");
    await d.click(d.page.locator(".bank-q").first(), 1000);
    await d.click(d.page.locator("textarea.attempt"), 200);
    await d.type("3 x 2 - 1 x 4 = 2, so it is invertible");
    await d.hush();
    await d.high(true);
    await d.cap("Get a hint, or have the agent check it", "Explain on the board shows you the method", "If you're stuck, ask for a hint. Then have the agent check your working, or have the method explained on the whiteboard.");
    await d.point(d.button(/^\s*Hint/), 700);
    await d.point(d.button("Check with the agent"), 900);
    await d.point(d.button("Explain on the board"), 900);
    await d.hush();
    await d.high(false);
    await d.click(d.page.locator("button", { hasText: "Question bank" }).last(), 800);
    await d.cap("Need more? Let your agent find them", "Without the answers, so you can try them", "Need more questions? Your agent can look on the internet, in free textbooks, and in past papers. They come without the answers, so you can try them.");
    await d.click(d.button("Add questions without a quiz"), 1200);
    await d.click(d.page.locator("#find-topic"), 200);
    await d.type("Determinants");
    await d.click(d.button("Only hard ones"), 700);
    await d.point(d.button("Find them"), 1200);
    await d.hush();
    await d.page.keyboard.press("Escape");
  }],
  ["Quizzes, and answers on paper", "?phone", async (d) => {
    await d.track("Algebra");
    await d.click(d.page.locator(".tabs button", { hasText: "Practice" }), 700);
    await d.click(d.button("Question bank"), 700);
    await d.cap("A quiz from your bank starts at once", "What you missed comes first, from easy to hard", "A quiz is a handful of questions for one sitting. From my bank starts at once, with the questions you missed first, from easy to hard.");
    await d.point(d.button("From my bank"), 1200);
    await d.cap("Or have your agent write new ones", "From your own sources, or the internet too", "Or have your agent write new ones, from your own sources, or from the internet too. Choose how many, and press Start.");
    await d.click(d.button("New questions"), 900);
    await d.point(d.button("My sources"), 700);
    await d.point(d.button("The internet too"), 700);
    await d.hush();
    await d.click(d.page.locator(".quiz-me .btn.primary"), 1000);
    await d.high(true);
    await d.cap("The questions appear on screen", "This is a sample quiz", "The questions appear on screen, one at a time. This is a sample quiz.");
    await d.page.locator(".quiz-choices button").first().waitFor({ timeout: 20000 });
    await d.hush();
    await d.cap("Pick an answer, type it, or write it by hand", "", "Pick an answer, type it, or write it by hand. If you're stuck, ask for a hint. If you need to stop, press Pause, and your answers are kept.");
    await d.click(d.page.locator(".quiz-choices button").first(), 900);
    await d.click(d.button(/^\s*Next/), 500);
    await d.type("It has no inverse");
    await d.point(d.button("Write it by hand"), 300);
    await d.hush();
    await d.click(d.button(/^\s*Next/), 700);
    await d.cap("Work it out on paper, and snap it", "Scan the code once, on the same Wi-Fi", "You can also work it out on paper. Press Snap it from paper, and scan the code with your phone. You do that once, and both must be on the same Wi-Fi.");
    await d.click(d.button("Snap it from paper"), 2500);
    await d.hush();
    await d.app(() => window.__rhetoricPhone.snap());
    await d.wait(900);
    await d.cap("The photo lands under your answer", "It is deleted when you finish the quiz", "Then press the green button on your phone, and the photo lands right here. It's deleted when you finish the quiz.");
    await d.app((jpeg) => window.__rhetoricPhone.snap(jpeg), d.paper);
    await d.show(d.page.locator(".snap-pic"), 1200);
    await d.click(d.page.locator(".snap-pic"), 3000);
    await d.page.keyboard.press("Escape");
    await d.hush();
    await d.cap("The agent needs a model that can see pictures", "In OpenCode: DeepSeek V4.1 Flash Free", "For photos, your agent needs a model that can see pictures. Our website tells you which free one can.");
    await d.click(d.button(/^\s*Next/), 700);
    await d.click(d.page.locator(".quiz-choices button").first(), 700);
    await d.click(d.button(/^\s*Next/), 500);
    await d.type("1/(ad - bc) times [d, -b; -c, a]");
    await d.cap("Mark my quiz has the agent mark every answer", "", "At the end, press Mark my quiz. The agent marks every answer, and tells you why.");
    await d.click(d.button("Mark my quiz"), 6500);
    await d.hush();
    await d.cap("See the exact step where it went wrong", "And if the rest was right from there", "It marks every line of your working. So you see the exact step where it went wrong, and if the rest was right from there.");
    await d.show(d.page.locator(".steps"), 4500);
    await d.hush();
    await d.high(false);
    await d.cap("What you missed comes back", "Explain on the board shows you how to do it", "What you got wrong goes back into your question bank, and to Mistakes. You can also have it explained on the board.");
    await d.point(d.page.locator(".quiz-result.wrong button", { hasText: "Explain on the board" }), 1500);
  }],
  ["Today, Schedule and the timer", "", async (d) => {
    await d.cap("Today shows your plan, your exams and what to practise", "", "Today is your first screen. It shows your plan, how long until each exam, and what to practise.");
    await d.app(async (_, call) => {
      const now = new Date();
      const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
      await call("write_text", { rel: ".rhetoric/time.json", content: JSON.stringify({ [day]: { "sem-1/math-140-algebra": [95, 40] } }) });
    });
    await d.nav("Schedule");
    await d.nav("Today");
    await d.cap("Practice against theory", "About five hours of practice for each hour of theory", "It also shows how long you read, and how long you practised, in the last seven days. For a skill, about five hours of practice for each hour of theory is a good guide.");
    await d.point(d.page.locator(".balance"), 1500);
    await d.hush();
    await d.page.locator(".main, .content").first().evaluate((e) => e.scrollTo(0, 0)).catch(() => {});
    await d.cap("Once a day, Rhetoric asks how much energy you have", "Plan my day opens it at any time", "Once a day, Rhetoric asks how much energy you have. You can also press Plan my day.");
    await d.click(d.button("Plan my day"), 1200);
    await d.cap("Low, Steady or Good", "Or press Not today", "Choose low, steady, or good, and it suggests a few sessions that fit. Or press Not today.");
    await d.click(d.page.locator(".checkin-levels button", { hasText: "Steady" }), 1500);
    await d.point(d.page.locator(".checkin button", { hasText: "Not today" }));
    await d.hush();
    await d.click(d.page.locator(".checkin button", { hasText: "Plan my day" }), 1500);
    await d.cap("Change anything, then add it to your schedule", "Nothing is added until you press the button", "Change the times, or untick what you don't want. Nothing goes on your schedule until you press Add.");
    await d.click(d.page.locator(".draft-tick").nth(1), 1200);
    await d.point(d.page.locator(".draft button", { hasText: "to my schedule" }), 1000);
    await d.hush();
    await d.click(d.page.locator(".draft button", { hasText: "to my schedule" }), 900);
    await d.cap("Schedule holds study blocks, classes and exams", "Press + on a day to add one", "Schedule holds your study blocks, classes and exams. Press the plus on any day to add one.");
    await d.nav("Schedule");
    await d.cap("Add exam starts a countdown", "", "Add exam starts a countdown.");
    await d.point(d.button("Add exam"), 900);
    await d.cap("Or have the agent draft your week", "", "Or have the agent draft your week. Say how much you want to study, when you study best, and which days to keep free.");
    await d.click(d.button("Draft it with the agent"), 1200);
    await d.click(d.page.locator(".ask-card button", { hasText: "Evening" }), 700);
    await d.click(d.page.locator(".ask-card button", { hasText: /^Sun$/ }), 700);
    await d.cap("You check the draft before it is added", "Ask for changes if it isn't right", "Then press Draft it. You get a list to check and change, just like the plan for the day. If it isn't right, ask for changes in your own words.");
    await d.point(d.page.locator(".ask-card button", { hasText: "Draft it" }), 1500);
    await d.cap("The focus timer stays on every screen", "25 minutes of work, then a 5 minute break", "The focus timer stays with you on every screen. Twenty-five minutes of work, then a five minute break.");
    await d.nav("Focus timer");
  }],
  ["Exams: get ready and sit a mock", "", async (d) => {
    await d.app(async (_, call) => {
      await call("import_files", { dest: "sem-1/elec-130-applied-electricity/past-questions", paths: ["2024 mid-sem.pdf", "2025 mid-sem.pdf"] });
    });
    await d.nav("Schedule");
    await d.cap("Click an exam to see how ready you are", "", "Click an exam to see how ready you are. Each topic shows how strong you are in it, from your questions, quizzes and mistakes.");
    await d.click(d.page.locator(".exam-chip", { hasText: "Applied Electricity" }), 2500);
    await d.point(d.button("Practise the weakest"), 600);
    await d.cap("Have the agent sort your past papers", "Then the topics worth the most marks come first", "Put your past papers in the Track, and the agent sorts them by topic. Then the topics that would bring you the most marks come first.");
    await d.point(d.button(/Sort my/), 1000);
    await d.hush();
    await d.high(true);
    await d.cap("Plan the exam", "What will come, what to study with, why and when", "Below, plan the exam. Write what you think will come, choose what to study with, and say why it will help, and when. Rhetoric finds free times for your schedule.");
    await d.click(d.page.locator(".exam-plan .exam-line"), 200);
    await d.type("Thevenin with two sources");
    await d.click(d.page.locator(".exam-plan .topic-pick", { hasText: "Past papers" }), 500);
    await d.click(d.page.locator('input[aria-label="Why Past papers"]'), 200);
    await d.type("The questions look like the real ones");
    await d.point(d.page.locator('select[aria-label="When Past papers"]'), 300);
    await d.page.locator('select[aria-label="When Past papers"]').selectOption({ index: 3 });
    await d.wait(500);
    await d.point(d.button("Save and add to my schedule"), 900);
    await d.hush();
    await d.high(false);
    await d.nav("Schedule");
    if (!(await d.page.locator(".exam-chip").first().isVisible())) await d.click(d.page.locator(".exam-page button", { hasText: "Schedule" }), 500);
    await d.click(d.page.locator(".exam-chip", { hasText: "Algebra quiz" }), 900);
    await d.cap("Sit a mock exam", "Made from your past papers, or your questions and notes", "When you're ready, sit a mock exam. The agent writes a paper from your past papers, with the topics mixed and the numbers changed.");
    await d.click(d.button("Sit a mock exam"), 1800);
    await d.click(d.button("Write my paper"), 1000);
    await d.page.locator("#mock-aim").waitFor({ timeout: 20000 });
    await d.hush();
    await d.cap("Your notes and the agent stay closed", "Until you hand in, or time is up. This is a sample paper.", "Say what you're aiming for, and start the clock. Your notes and the agent stay closed until you hand in, or time is up. This is a sample paper.");
    await d.click(d.page.locator("#mock-aim"), 200);
    await d.type("65%");
    await d.click(d.button("Start the clock"), 1500);
    await d.click(d.page.locator(".mock .quiz-choices button").first(), 800);
    await d.click(d.page.locator(".mock button", { hasText: /^\s*Next/ }), 600);
    await d.click(d.page.locator(".mock textarea"), 200);
    await d.type("It has no inverse");
    await d.click(d.page.locator(".mock button", { hasText: /^\s*Next/ }), 600);
    await d.click(d.page.locator(".mock textarea"), 200);
    await d.type("x = 1, y = 3");
    await d.hush();
    await d.cap("Hand in, and the agent marks it like an examiner", "", "Hand in, and the agent marks it like an examiner. What you missed goes to Mistakes.");
    await d.click(d.page.locator(".mock-bar button", { hasText: "Hand in" }), 1000);
    await d.click(d.button("Hand in for marking"), 6500);
    await d.cap("Look back for two minutes", "What you aimed for, what happened, why, and what you will change", "Then look back for two minutes. What were you aiming for, what happened, why, and what will you change? You can put that change on your schedule.");
    await d.click(d.page.locator("#db-next"), 300);
    await d.type("Practise ten questions on inverses");
    await d.point(d.button("Put the change on my schedule"), 1500);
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
    await d.cap("Labs also has tools made by others", "For circuits, forces, 3D shapes and graphs", "Labs also has tools made by others, for circuits, forces, 3D shapes, and graphs. It suggests more for your courses, and you can add your own.");
    await d.nav("Labs");
    await d.show(d.page.getByText("Ready-made labs"), 1800);
    await d.hush();
    await d.cap("Every lab has a tutorial", "Tick off the steps, then try the experiments", "Every lab has a tutorial. Tick off the first steps, then try the experiments, and check what you should see.");
    await d.click(d.page.locator(".lab-card", { hasText: "3D surface plotter" }).locator("button", { hasText: "Tutorial" }), 1800);
    await d.click(d.page.locator(".lab-guide input[type=checkbox]"), 900);
    await d.click(d.button("Show what you should see"), 1500);
    await d.nav("Skills");
    await d.cap("Skills teach the agent how to work with you", "Such as teaching a topic with nothing left out", "Skills teach the agent how to work with you. For example, one makes it teach a whole topic, and leave nothing out.");
    await d.cap("Choose which one teaches your tutorials", "Use in tutorials works on every skill", "Here you also choose how your tutorials teach you. Any skill can do it: press Use in tutorials.");
    await d.point(d.button("Use in tutorials"), 1500);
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
    await d.cap("Animations can be turned off", "If your computer feels slow", "If your computer feels slow, you can turn the animations off.");
    await d.show(d.page.getByText("Animations, including the logo"), 800);
    await d.cap("Click Bit for a tip, a focus round, or to hide it", "", "And this is Bit. Click it for a tip, to start a focus round, or to hide it.");
    await d.click(d.page.locator(".bit-body"), 1000);
  }],
  ["Updates", "?update", async (d) => {
    await d.nav("Settings");
    await d.cap("Rhetoric asks before it updates", "This one is an example", "When a new version is out, Rhetoric tells you, and asks if you want it. This one is an example. You can also check by yourself, in Settings.");
    await d.click(d.button("Check for updates"), 1500);
    await d.cap("Update, Not now, or Skip this version", "Nothing is installed until you say yes", "Press Update to download it while you keep working. Or press Not now, or skip this version.");
    await d.point(d.page.locator(".update-card button", { hasText: "Skip this version" }));
    await d.point(d.page.locator(".update-card button", { hasText: "Not now" }));
    await d.click(d.page.locator(".update-card button", { hasText: /^\s*Update/ }), 2000);
    await d.cap("Then press Restart and install", "Your notes stay as they are", "Then press Restart and install. Your notes stay as they are.");
    await d.point(d.button("Restart and install"), 1200);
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
    await l.first().scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {}); // Bit never stands still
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
    get paper() { return fs.readFileSync(path.join(work, "paper.jpg")).toString("base64"); },
    hush: () => wait(Math.max(0, quiet + 350 - Date.now())),
    button: (t) => page.locator("button", { hasText: t }),
    nav: (t) => click(page.locator(".nav-item", { hasText: t })),
    track: (t) => click(page.locator(".nav-item", { hasText: t })),
    point: (l, ms = 600) => attempt(l, () => wait(ms)),
    show: (l, ms) => attempt(l, () => wait(ms)),
    type: async (t) => { await page.keyboard.type(t, { delay: 55 }); await wait(250); },
    /** Move the caption to the top, or back, when it would cover something. */
    high: (on) => page.evaluate((on) => Object.assign(document.getElementById("cap").style, on ? { top: "52px", bottom: "auto" } : { top: "", bottom: "" }), on),
    /** Do something inside the preview that the agent or a file manager would do. */
    app: (f, arg) => page.evaluate(`(${f})(${JSON.stringify(arg ?? null)}, window.__TAURI_INTERNALS__.invoke)`).catch((e) => misses.push(`${name}: ${e.message.split("\n")[0]}`)),
    /** Put a small textbook in a folder, because the preview has no PDFs. */
    book: async (dest) => {
      const rel = `${dest}/Linear algebra.pdf`;
      const data = fs.readFileSync(path.join(work, "book.pdf")).toString("base64");
      await d.app(async ({ dest, rel, data }, call) => {
        await call("import_files", { dest, paths: ["Linear algebra.pdf"] });
        await call("write_base64", { rel, data });
      }, { dest, rel, data });
    },
    /** Choose the file that Share saved last. */
    open: async (l) => { if (d.shared) await l.setInputFiles(await d.shared); await wait(1200); },
    fill: (l, t) => attempt(l, async (x, y) => { await page.mouse.click(x, y); await page.keyboard.type(t, { delay: 45 }); await wait(400); }),
    drag: async (x1, y1, x2, y2) => { await move(x1, y1); await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 25 }); await page.mouse.up(); },
    /** Drag inside a 3D picture, so that it turns. */
    turn: async (l) => { const r = await l.boundingBox(); await d.drag(r.x + r.width * 0.35, r.y + r.height * 0.3, r.x + r.width * 0.55, r.y + r.height * 0.34); },
    /** Move a slider up and down, so that the picture follows. */
    slide: (l) => attempt(l, async () => { const r = await l.first().boundingBox(); const y = r.y + r.height / 2; for (const [a, b] of [[0.75, 0.3], [0.3, 0.9]]) { await d.drag(r.x + r.width * a, y, r.x + r.width * b, y); await wait(500); } }),
    /** On a map: put an idea somewhere, given as parts of the board, and draw an arrow with words on it. */
    place: (t, fx, fy) => attempt(page.locator(".map-world .map-idea", { hasText: t }), async (x, y) => { const b = await page.locator(".map-board").boundingBox(); await d.drag(x, y, b.x + b.width * fx, b.y + b.height * fy); await wait(300); }),
    arrow: (a, b, words) => attempt(page.locator(".map-world .map-idea", { hasText: a }), async (x, y) => {
      await page.mouse.move(x, y);
      const from = await page.locator(".map-world .map-idea", { hasText: a }).first().locator(".map-handle.top").boundingBox();
      const to = await page.locator(".map-world .map-idea", { hasText: b }).first().boundingBox();
      await d.drag(from.x + from.width / 2, from.y + from.height / 2, to.x + to.width / 2, to.y + to.height / 2);
      await wait(300);
      await d.type(words);
      await page.keyboard.press("Enter");
      await wait(500);
    }),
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
  page.on("download", (f) => (d.shared = (async () => {
    const to = path.join(work, f.suggestedFilename());
    await f.saveAs(to);
    return to;
  })()));
  return d;
}

/** A made-up textbook: three short chapters with a table of contents. */
const BOOK = [
  ["1 Vectors", [
    ["Arrows and numbers", "A vector has a length and a direction. We draw it as an arrow and write it as a list of numbers, such as (3, 2): three steps to the right and two steps up. Two arrows with the same length and direction are the same vector, wherever they start.", "To add two vectors, walk along the first and then along the second. In numbers, add the parts one by one: (3, 2) + (1, 4) = (4, 6)."],
    ["Scaling and reach", "Multiplying a vector by a number changes its length. By 2 it becomes twice as long. By a negative number it points the opposite way.", "With two vectors that don't lie on one line, scaling and adding can reach every point of the plane. When they lie on the same line, you can never leave that line."],
    ["Length and angle", "By Pythagoras, the length of (a, b) is the square root of a² + b².", "The dot product of (a, b) and (c, d) is ac + bd. When it is zero, the vectors are at a right angle. The sign tells you whether the angle is smaller or larger than that."],
  ]],
  ["2 Matrices", [
    ["What a matrix does", "A matrix is a table of numbers that moves every vector to a new place. Its columns say where the arrows (1, 0) and (0, 1) end up."],
    ["Multiplying", "Doing one matrix after another gives a third matrix, their product. The order matters: turning and then stretching is not the same as stretching and then turning."],
    ["Systems of equations", "Two equations in x and y are one matrix equation. Solving it asks which vector ends up at the right-hand side."],
  ]],
  ["3 Determinants", [
    ["Area", "The determinant ad - bc tells you how much a two by two matrix changes areas."],
    ["Zero", "A determinant of zero means the plane is squashed onto a line, so the matrix has no inverse."],
    ["Using it", "Check the determinant before you solve a system. If it isn't zero, there is exactly one solution."],
  ]],
];
async function printBook(browser) {
  const page = await browser.newPage();
  const parts = BOOK.map(([title, pages]) => pages.map(([head, ...text], i) => `<section>${i ? "" : `<h1>${title}</h1>`}<h2>${head}</h2>${text.map((x) => `<p>${x}</p>`).join("")}</section>`).join("")).join("");
  await page.setContent(`<title>Linear algebra</title><style>body{font:19px/1.65 Georgia,serif}section{break-after:page}section:last-child{break-after:auto}h1{font-size:38px;margin:0 0 30px}h2{font-size:25px}</style>${parts}`);
  await page.pdf({ path: path.join(work, "book.pdf"), format: "A5", margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" }, outline: true, tagged: true });
  // The photo of an answer on paper, with the slip that the pretend agent finds in it.
  await page.setViewportSize({ width: 900, height: 720 });
  const font = fs.readFileSync(path.join(root, "site/assets/caveat.woff2")).toString("base64");
  await page.setContent(`<style>@font-face{font-family:C;src:url(data:font/woff2;base64,${font})}body{margin:0;background:#8a7a66;overflow:hidden}div{position:absolute;inset:-30px 40px -30px 60px;transform:rotate(-2deg);background:#fdfbf3 repeating-linear-gradient(#0000 0 78px,#a9c3dd 78px 80px);box-shadow:0 0 60px #0008;padding:92px 70px;font:60px/80px C;color:#22356b}p{margin:0}</style><div><p>y = 5 - 2x</p><p>5x + 3(5 - 2x) = 13</p><p>5x + 15 - 6x = 13</p><p>-x = 2</p><p>x = -2,  y = 9</p></div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(work, "paper.jpg"), type: "jpeg", quality: 85 });
  await page.close();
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
  // Always nine in the morning, so the greeting and the plan for the day look the same at any hour.
  const zone = ((new Date().getUTCHours() - 9 + 36) % 24) - 12;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, timezoneId: `Etc/GMT${zone < 0 ? zone : `+${zone}`}` });
  // The daily question has its own scene, so it counts as answered everywhere.
  await page.addInitScript(() => {
    const d = new Date();
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    localStorage.setItem("rhetoric.checkin", JSON.stringify({ day }));
  });
  await page.goto(`http://127.0.0.1:${port}/index.html${query}`);
  await page.locator(".nav-item").first().waitFor();
  await page.waitForFunction(() => !document.getElementById("splash"));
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
  const printer = await chromium.launch();
  await printBook(printer);
  await printer.close();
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
    for (const { line, at: said } of JSON.parse(fs.readFileSync(path.join(work, `c${i}.json`), "utf8"))) {
      const at = Math.max(0, said); // the very first line can start just before the first picture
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
