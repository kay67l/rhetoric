## Start here

### Open your notes
The first time you open Rhetoric, press **Open a vault** and choose a folder.

- **You already use Obsidian or have Markdown notes:** choose that folder. Nothing is moved or converted, and Obsidian keeps working on it.
- **You're starting fresh:** make an empty folder, for example "Uni", and choose it.

To change folder later, press **Open another vault** at the bottom of the sidebar.

### Make a Track for each course
A Track is one course or subject. Press **+** next to "Tracks" in the sidebar, type the course name, add a semester if you want courses grouped, and press **Create Track**. Rhetoric makes these folders for you:

| Folder | What goes in it |
| --- | --- |
| sources | Books, slides and PDFs |
| notes | Notes and summaries |
| questions | Practice questions, flashcards and quizzes |
| past-questions | Past papers |

If your folder already has courses in it, Rhetoric finds them. If it picks the wrong ones, press the folder button next to "Tracks" and tick the right folders. The button at the top right of a Track changes its name, its colour and which folders it uses.

### Add your books
Open the Track and press **Add books & PDFs**. The files are copied into its sources folder. The agent reads them and is told never to edit them.

### Set up an agent
The agent is the AI that answers your questions. It is a separate program that you install once. Rhetoric never asks for a password or key.

**New to this?** Follow [Set up a free AI agent](../agent/). It takes you through installing OpenCode on Windows or Linux and choosing a good free model, one step at a time.

| Agent | What you need |
| --- | --- |
| OpenCode | Nothing: it has free models that need no account |
| Claude Code | A Claude Pro plan or higher |
| Antigravity CLI | A Google account |

For Claude Code, **Settings**, under **Agents**, shows how to install it. For Antigravity CLI, follow Google's own steps. In the same place you can pick your default agent.

## The agent

### Ask a question
Press **Ctrl+J**, or **Ask the agent** on a Track. Choose the agent, press **Start**, and type your question at the bottom. The first time, Claude Code and Antigravity CLI ask you to sign in. It works inside that Track's folder, so it can read all of that course's files.

The buttons at the bottom of the panel ask common questions for you:

- **Ingest newest source** turns the newest file in sources into notes.
- **Check the wiki** looks for contradictions and missing links in your notes.
- **Quiz me on this page** makes a five-question quiz that you [answer on screen](#take-a-quiz).
- **Explain what I'm looking at** explains the page you have open or the part you highlighted.

You can also highlight any passage and press the **Ask the agent** button that appears.

### Protect your sources
With Claude Code, press **Set up track** once per course. It points Claude at your course rules and stops it editing your sources.

### Keep separate chats
Press **Quick chat** and give the chat a name, such as "Linear algebra / Echelon form". With Claude Code you can come back later and carry on the same conversation.

### Coach mode
Press **Coach** above the agent when you want to work things out yourself. The agent asks what you think first and gives one hint at a time, not the answer. Say "show me" when you want the full solution. A line above the chat shows that it's on, with a button to turn it off.

### Whiteboard
Press **Board** at the top of the agent panel, then **Explain what I'm reading on the board**. The agent writes the working step by step, with equations, graphs and diagrams, beside your page. You can also ask it to put anything there, such as "solve question 2 on the board". The buttons at the top of the board switch the handwriting on or off, save the board to your notes, share it, and clear it. The half-circle button turns the board black or white.

When the board opens beside a PDF, the PDF shrinks so you still see the whole page. Drag the edge between them to change the width.

### Live simulations
Press **Simulate** at the top of the agent panel, type a topic such as "A matrix times a vector", and press **Build it**. The agent writes a simulation and it plays between your page and the agent, in 3D when the idea has depth and in 2D when it is flat. **Simulate this page**, at the bottom of the panel, makes one about the page you have open.

- Drag to turn it, scroll to zoom, and move the sliders. The arrows under the picture go through the steps, and each one says what happens and why.
- To change it, type what you want in the bar below it, such as "add air drag", and press **Change this one**.
- The buttons at the top show the code, save the simulation as one file that opens in any browser, or hide your page to make room.
- If it stops with an error, press **Ask the agent to fix it**.

The simulations you have, and 16 ready-made ones, are in [Labs](#labs). Those cover maths, mechanics, electricity, technical drawing and machine learning, and need no internet and no agent.

### Videos of a topic
In **Labs**, press **Make a video instead**, or press the film button on a simulation. The agent makes a short animated film with a free program called Manim, and Rhetoric tells you when it's ready to watch. You have to install Manim once, and the tutorial there shows how. A film takes a few minutes to make, so try a simulation first.

### Talk to it
Press **Turn on voice** once. It downloads about 140 MB. After that:

- **Talk** listens until you pause, then sends what you said.
- **Call** is hands-free. The agent answers out loud and then listens again. Press **End call** to stop.

Rhetoric uses the microphone chosen in your system's sound settings and shows its name while it listens. Wireless headphones can take a few seconds to start, so wait for "Listening" before you speak.

Your speech is turned into text on your own computer. On Linux, spoken answers need a speech program. On Fedora, run `sudo dnf install espeak-ng`.

### Gemini
Press **Gemini** at the top of the agent panel to use Google's Gemini beside your notes, signed in with your Google account. **Send this page** puts the open page, or the part you highlighted, into its message box.

The **Gemini** button on a Track does more:

- **Bundle this Track's notes** makes one file of all your notes that you can attach in Gemini.
- **Import old Gemini chats** brings in past chats from a Google Takeout file.

## Reading and writing

### Read and edit notes
Click any note to read it. Maths, links, tables and callouts are shown properly. **Read**, **Edit** and **Split** at the top right switch between reading, writing, and both side by side. Changes save by themselves. Files you open stay as tabs along the top, and each one keeps your place, even after you close Rhetoric. Press the x on a tab to close it. The panel on the right lists the headings on the page and the other notes that link to it.

- **Ctrl+N** makes a new note in the current Track.
- Type `[[` to link to another note.
- Write maths between dollar signs, such as `$x^2$`.
- Mermaid diagrams, the kind Obsidian uses, show as drawings.

### Go back to an older version
Rhetoric keeps a note as it was before each change, also when the agent or another program makes the change. Press the clock button at the top of a note to see its older versions and what changed since. **Bring this version back** restores one, and the newer text stays in the history.

You can bring back a deleted note for about six months. Open its Track, then **All files**, and press the button that says how many deleted notes there are.

When the agent changes the note you're reading, Rhetoric tells you and can show you what is different.

### Open other files
PDFs, Word documents, PowerPoint, pictures, audio, video and code open inside the Track. They are all under **All files**. Word and PowerPoint files look best with the free LibreOffice installed. Without it you see their text only. Scanned books show their pages, and a PDF with a password asks you for it.

### Search
Press **Ctrl+K** and type. It looks through every note in the folder, or in one Track, and finds books and slides by their file name.

### Share a note
Press **Share** at the top of a note, or the share button on the board, then **Save the file**. You get one file with the note's maths, pictures and diagrams in it, and nothing else from your folder. Send it on WhatsApp, by email or on a USB stick. It opens in any browser, on a phone too.

Your friend sees the name in the **From** box. Leave it empty to send the note without a name. **Copy the text** copies only the words, to paste into a chat.

To keep a note somebody sent you, press **Ctrl+N**, then **Add a note from a friend**, and choose the file. You can read it before you add it to one of your Tracks.

### Write by hand with Ink
**Ink** is paper for maths and diagrams. In the sidebar it shows the pages of all your courses, and in a Track only that course's. Write with a pen, a drawing tablet or a mouse. You get a pen, a highlighter, an eraser, three thicknesses, any colour, and lined, grid or blank paper. Scroll down for more paper.

- **Use my phone** shows a code. Scan it with your phone's camera, and what you write on the phone appears on your computer. Both must be on the same Wi-Fi. If the page doesn't open on your phone, turn on the phone's hotspot and connect the computer to it.
- **Ink beside a page:** press **Ctrl+J**, then **Ink** at the top of the panel, to write while you read.
- **Send to agent** has it read your handwriting and check your working.

If the phone can't connect on Fedora, run `sudo firewall-cmd --add-port=8765-8784/tcp`. On Windows, allow Rhetoric on private networks when asked.

### Read in passes
A long chapter is easier in four short rounds. Open a PDF, press **Read in passes** above it, check the page numbers and press **Just skim it**. A small panel beside the book says what to do and for about how long:

1. **Skim:** look at the headings and pictures, and write one line about what it's about.
2. **Main ideas:** write down three to five. **Draw how they hang together** puts them on a [map](#draw-a-map-from-memory).
3. **Read:** read it properly, and [sort what you find](#sort-what-you-read).
4. **Gaps:** write down what you couldn't say, and go back only for that. **Quiz me on it** ends with a short quiz.

**Stop for now** keeps your place, and the next round waits for you in the book. What you write is kept in the Track's reading folder.

### Sort what you read
Press **Sort** above a PDF, or use it in the third round. Mark a few words in the book, or type them, and say what they are. Each kind has its own next step:

| Kind | What it is | What to do |
| --- | --- | --- |
| Steps | How something is done | Practise it |
| Comparison | Like something you know | Test where it's the same and where it stops working |
| Idea | What something is, or why | Put it on your map |
| Evidence | A fact or example that backs up an idea | Keep it and use it later |
| Detail | A name or a number | Make a card |

Once you have sorted three things, **Check my sorting** has the agent ask about the ones it would sort differently. It doesn't sort for you.

### Guess first
Before you read a chapter in a PDF, press **Guess first** above it. Check the page numbers and press **Write the questions**. The agent asks three to five questions about those pages, and you guess the answers. A wrong guess helps you remember too.

Then press **Start reading**. The questions stay beside the book. When you find an answer, write it down and press **Found on page**. At the end, **Check my answers** has the agent compare them with the book.

## Practice

### Make questions from your notes
Open **Practice**, choose an agent and press **Make practice from my new notes**. It reads the notes you added or changed this week and writes questions and flashcards. It runs only when you press the button.

### One page or one course
**Practice** in the sidebar puts all your courses together. Press the courses you want at the top, or leave it on **All courses**. The **Practice** tab inside a Track is the same thing for one course, with the same progress.

### Your question bank
Every question you have lives in **Practice**, under **Question bank**, sorted by topic. That includes the ones from your quizzes and mock exams. The bar beside a topic shows how far you are.

- A question you get right once is **Solved**. Right again on a later day makes it **Mastered**. One you got wrong waits under **To try again**.
- The buttons at the top show only the questions you haven't tried, or only those to try again.
- Click a topic to see its questions, and click a question to answer it.

### Take a quiz
A quiz is a handful of questions for one sitting. In **Question bank**, look for **Quiz me**:

- **From my bank** starts at once. It takes the questions you missed or never tried first, from easy to hard.
- **New questions** has your agent write fresh ones. Choose **My sources** to use only your own notes, books and past papers, or **The internet too** for free textbooks and past papers online. The questions stay in your bank.

Pick a topic, choose **5**, **10** or **20**, and press **Start**. With **All topics** the questions come mixed. You can also press **Quiz me** beside one topic.

Pick an answer, type it, press **Write it by hand**, or [snap it from paper](#snap-your-answer-from-paper). **Hint** gives one short hint. **Pause** keeps your answers so you can come back later. At the end, **Mark my quiz** has the agent mark your answers.

### See where a step went wrong
The agent marks every line of your working. You see the exact step where it went wrong, and whether the rest was right from there. Each question also shows how hard it was and where it came from.

What you got wrong goes back into the bank and to **Mistakes**. **Explain on the board** shows you how to do it. Every quiz is kept under **Past quizzes**, where you can take it again, or press **Mark it** if it has no marks yet.

### Snap your answer from paper
Work the question out on paper and send a photo of it with your phone. This works in quizzes, mock exams and the question bank.

1. Press **Snap it from paper** under the question.
2. Scan the code with your phone's camera. You do this once. Both must be on the same Wi-Fi.
3. Press the green button on your phone. The photo lands under your answer on the computer, where you can turn it or leave it out.

The page doesn't save the photo to your phone, and the computer deletes it when you finish the quiz. Your agent needs a model that can see pictures. In OpenCode, **DeepSeek V4.1 Flash Free** can and Big Pickle can't. [How to choose one](../agent/#models).

### Answer one question
Click any question in the bank. Type your answer, write it by hand or snap it. Then:

- **Hint** gives one hint, not the answer.
- **Check with the agent** marks what you did.
- **Show solution** works once you have written an answer, if the question has a solution.
- **Save my answer** keeps it in the question's file.

**Explain on the board** goes through it on the whiteboard. If you haven't tried it yet, the agent teaches the method on a similar example instead of solving yours.

### Find more questions
In **Question bank**, press **Add questions without a quiz**. Type a topic, choose **Easy to hard** or **Only hard ones**, choose how many, and press **Find them**. The agent looks on the internet, in free textbooks and in past papers, starting with kinds of question you have never been asked. They arrive in your bank without the answers.

### Check yourself after a chapter
When you reach the end of a chapter in a PDF, Rhetoric offers a five-question quiz and flashcards made from exactly those pages. You can also press **Finished a chapter** above the PDF at any time. Check the page numbers, untick what you don't want, then press **Make them**. A finished step on your Path offers the same.

### Explain it aloud
Say everything you know about a topic without looking at the book. Open a Track, then **Practice**, and press **Explain a topic aloud**. Type the topic and start talking. Pauses are fine, and you can type instead. Then press **What did I leave out?** The agent compares it with your book and tells you what was missing. It can turn that into flashcards.

### Draw a map from memory
Close the book and draw how a topic hangs together. Open a Track, then **Mind**, then **My maps**. Type the topic and press **New map**.

- Type an idea at the bottom and press Enter. You can also double-click an empty spot.
- Click an idea, then drag from the dot on its edge to another idea to draw an arrow. Write on the arrow what it means, such as "causes" or "needs". Drop it on an empty spot to start a new idea there.
- **Group** draws a box round ideas that belong together. The star makes the main idea large, and an arrow can be made thick when it matters most.
- **Question my map** has the agent ask about weak arrows, ideas that stand alone and what is missing. Tick a question when you have thought it through. The agent doesn't draw or give the answer, because the drawing is how you learn it.

You can also start one with **Draw a map** on a topic of the [Path](#path), or when you finish a chapter. Maps are Obsidian canvas files in the Track's maps folder, so they open there too, and canvases you made in Obsidian open here.

### Review on a schedule
- **Review** shows what is due today and this week.
- **Flashcards** come back just before you would forget them. Cards you keep missing come back more often until you know them. To make one yourself, write `Q:` on one line of a note and `A:` on the next. **Back** and **Next**, or the left and right arrow keys, move between cards. Go back to change an answer if you pressed the wrong one.
- **Questions to redo** are the ones you missed or left half done. **Ready for a second clean solve** holds the ones you got right on an earlier day. One more time makes them mastered.
- **Mistakes** lists the flashcards you missed and the questions you got wrong. A missed card leaves the list once you get it right on a later day. A question comes back 1, 3, 7 and 21 days after the mistake. **Explain** and **Review them with the agent** help you see what went wrong.

### Turn easy cards into a harder question
When you have known a few flashcards three times in a row, **Flashcards** offers **Make it harder**. Choose two to five cards that belong together. **Ask my agent** writes one question about how they affect each other, or press **Write it myself**. The easy cards rest behind it, and come back if you miss it.

### Repair a card that doesn't stick
When you miss a card three times in a row, Rhetoric stops showing it over and over. Take five minutes to say what it is like, what it belongs with, and how you would put it yourself. **Let my agent ask me about it** helps with questions. Press **Keep it with the card**, and it comes back tomorrow with your own words on it. **I don't need this card** deletes it.

## Planning

### Today
**Today** is the first screen. It shows your plan for the day, how long until each exam, what to practise, and how each course is going. Click an item in the plan to tick it off.

### Practice against theory
**Today** and each Track show how long you read and how long you practised in the last seven days, once there are 15 minutes to show. For a skill, about five hours of practice for each hour of theory is a good guide. The numbers stay in your own folder, and you can turn this off in **Settings**.

### Plan my day
Once a day, Rhetoric asks how much energy you have: **Low**, **Steady** or **Good**. Press **Plan my day** and it suggests a few sessions that fit, based on what is due and which exams are close. Low gives you two short sessions, and Good gives you four longer ones. Change or untick anything, then press the **Add to my schedule** button. Nothing is added before that.

Press **Not today** to skip it. You can ask for a plan later with **Plan my day** on the Today page, or turn the daily question off in **Settings**.

### Schedule
**Schedule** shows one week. Press **+** on a day to add a study block, class or exam. **Add exam** starts a countdown.

To have the week planned for you, press **Draft it with the agent**. Say how long to plan for, how many hours a day you want, when you study best and which days to keep free, then press **Draft it**. The agent reads your roadmaps and exams and writes a draft. Change any row, or press **Ask for changes** and say what you want, such as "nothing on Friday". Press the **Add to my schedule** button when you're happy with it.

### Get ready for an exam
Click an exam in **Schedule** or on **Today** to see how ready you are. Each topic shows how strong you are in it, from your questions, quizzes and mistakes. **Practise the weakest** starts a session on the topics that need it most. If a topic isn't in the exam, press the x beside it.

Put past papers in the Track's past-questions folder and press **Sort my past papers by topic**. The agent reads them, and then the topics that would bring you the most marks come first.

Under **Plan it**, write what you think will come, choose what to study with, and say why it will help and when. **Save and add to my schedule** finds free times, and you check them before they're added.

### Sit a mock exam
Press **Sit a mock exam** on an exam's page, or **Mock exam** in **Question bank**. Choose the time and the number of questions, then press **Write my paper**. The agent makes it from your past papers, with the topics mixed and the numbers changed. Without past papers, it uses your questions and notes.

- Press **Start the clock** when you're ready. Your notes and the agent stay closed until you hand in or time is up. The calculator still works.
- Press **Hand in**, and the agent marks the paper like an examiner. What you missed goes to **Mistakes**.
- **Look back** then asks what you were aiming for, what happened, why, and what you will change. **Put the change on my schedule** saves you a time for it. After a normal quiz, press **Look back at it for two minutes**.

### Path
The **Path** tab on a Track shows what to learn and in what order, with one idea or method in each step. Let the agent draft it, or add steps yourself with **Add step**. Click a step to start its tutorial, mark it done, open its notes, or practise just that topic.

- **Chapters** lists the steps under broad topics, with how many are done. **Flowchart** shows what leads to what. A path with more than 15 steps opens as chapters.
- **Find a step** by typing a word such as "equations". It also looks at what each tutorial teaches.
- **Split them** appears when a step holds several topics. Write one topic on each line, or have your agent make the list, then press **Make steps**. The old step stays, with its tutorial and marks. To split any other step, click it and press **Split this step**.

### A tutorial for a topic
Click a topic on the **Path** and press **Start the tutorial**. The agent reads the topic in your own books, notes and past papers, then writes short pages. Each idea comes with its reason, a question worked out line by line, and one for you to try. Then come the kinds of question it is asked in, up to exam level. A whole topic can take 15 to 30 short pages, and you can start on the first one while it makes the rest.

- **Every point has a live simulation.** It plays by itself, and a line under it says what to watch. You can stop it, go back, or drag things. Sometimes it stops and asks what you think. Press **Show me** to go on. When it's over you get the sliders. **Larger** makes it fill the window.
- **Not right?** is under every simulation your agent made. Say that the picture doesn't do what the words say, ask for it in 3D or flat, or type what should change. The agent changes that one, and it plays in the same place. Rhetoric also checks the steps itself, and tells you if one may be wrong.
- **Answers stay hidden.** Type a guess, press **Show the answer**, then **I had it** or **Not quite**.
- **Need more on a page?** Press **How do questions use this?**, **Explain it another way**, **One more example**, **A harder one** or **Ask about this page**. The answer becomes a new page, right after the one you're reading.
- **The speaker button** at the top reads the simulations aloud while they play. On Linux this needs a speech program, as for [spoken answers](#talk-to-it).
- The other buttons at the top save the whole tutorial as a note, or have a new one written.
- If a page has no simulation, press **Ask the agent to make it**. If the agent stopped before the last page, press **Write the rest** or **Ask it to go on**.

At the end, **Practise, easy to hard** gives you a quiz with every kind of question the tutorial covered. You can also make flashcards, explain the topic back, or mark it as done. Your place and your guesses are kept, so you can stop at any time.

### See what a tutorial covers
Above the pages, a button such as **Covered: 9 of 11** opens a list of everything that belongs to the topic. It has the ideas, the kinds of question, and how hard it gets. Click an item to go to the page that teaches it.

What was left out is at the top, with the reason. Press **Teach me this** and your agent adds the missing pages. **Check it once more** has it look for anything the list forgot. Your agent makes this list, so it can miss something too. Compare it with your course outline.

### Choose how tutorials teach you
Under **Start the tutorial**, press **Teach me like** to choose a style:

- **Ultimate teacher** goes through the whole topic from start to finish: see it, learn to spot it in a question, then solve every kind. You get this one if you never choose.
- **3Blue1Brown** is in the style of the maths channel: you see each idea move first, and the formula comes last. The channel is not connected to Rhetoric.
- **Teach like the best** says what to do and why at every step, and where marks are lost.
- **Add a teaching skill** takes one from GitHub, from a file, or in your own words. Any skill in your library works too.

To change the style of a tutorial you already have, press **Taught like** at the top of it, choose another, then press **Teach it again**. The new pages replace the old ones.

### Look beyond your own files
Your own books and notes always come first. With **Look beyond my own files too** ticked, the agent also uses your other Tracks, and good free textbooks and past papers online, for what your course leaves out. Each page says where it comes from, and what isn't from your files is marked **Beyond your course**. Untick it, under the style, to use only your own files.

### How well you know a topic
Each topic on the Path shows **Strong**, **Getting there** or **Needs work** once you have answered something about it. This is counted from your questions, quizzes and tutorials, and the questions you haven't tried yet count too. An exam's page shows the same rating. Click the topic to see why.

Press **Explain it back** to teach the topic to your agent, by voice or by typing. What you left out shows on the topic, and **Teach me this** adds a page about just that.

### Finished topics come back
A topic you mark as done returns as a short quiz after 2 days, then after 7, 21, 60 and 120 days while you still know it. If a quiz goes badly, it comes back sooner. You get at most two a day for each Track. They are at the top of the Path and in **Practice**, under **Review**. Nothing starts until you press it.

### Meditate first
When Rhetoric opens, it asks how long you want to sit still: 2, 5, 10, 15 or 20 minutes, or your own number. Press **Start**, and the app stays shut until the time is up. **Change the time** lets you pick a shorter one. A circle to breathe with and a soft bell help, and you can switch both off.

The first time, **Not for me, open Rhetoric without it** turns it off. You can change this under **Meditate** in the sidebar: ask **Every time**, **Once a day** or **Never**.

**Meditate** also starts one whenever you like, and shows your last seven days. There, **End now** stops it early.

### Focus timer
**Focus timer** in the sidebar runs 25 minutes of work and then a 5 minute break. It stays on every screen. In **Toolkit** you can change the times, turn the sound off, or pop it out so it stays on top of other programs.

## Seeing how you're doing

### Mind
**Mind** shows every note as a star, grouped by course. A star glows while you still remember the note, and greys out as it fades. Drag to turn it, scroll to zoom, and double-click a star to open the note. The play button replays how your notes grew.

Switch to **Graph** for a flat map of how notes link, like the one in Obsidian. A Track's own **Mind** tab shows only that course, with **Graph** for its pages and **My maps** for the [maps you draw](#draw-a-map-from-memory).

## Tools

### Calculator and graphs
**Toolkit** has a scientific calculator with tabs for equations, calculus, matrices, statistics and unit conversion. It understands units, such as `5 kN / 2 m^2 to kPa`, and complex numbers. Below it is a graph plotter. Type one function of x per line, then drag to move and scroll to zoom.

### Labs
**Labs** starts with the simulations: type a topic for the agent to build, or open one that is ready to play. The ones you asked your agent for are here too, and you can delete those you don't need. Simulations from a tutorial stay in that tutorial.

Below them are labs made by others, for circuits, forces, 3D shapes, graphs and more. The 3D surface plotter works offline, and most of the others need the internet. Press **Tutorial** on a lab to see the first steps, everything it can do, and things to try. Tick them off as you go. For a lab you added yourself, the agent can write a tutorial.

Rhetoric also suggests more labs for your courses. Press **Add** to keep one, or **Not for me** to hide it. **Add a lab** saves any web page as a lab.

### Skills
A skill teaches the agent a way of working, such as giving hints instead of answers. Open **Skills**:

- **My library** lists the skills you have. Press **Use now** to try one. **Use in tutorials** makes a skill the way your [tutorials](#a-tutorial-for-a-topic) teach you.
- **Discover** has ready-made skills and searches GitHub for more. Among them are **ultimate-teacher**, which teaches a whole topic with nothing left out, and **learning-path**, which keeps each step on your Path small.
- **Add my own** takes a link or a file, or lets you write one.

Read a skill from the internet before you use it, because the agent follows what it says.

## Make it yours

### Look
In **Settings** you can choose a theme: Terminal, Whiteboard, Blackboard, Light, Dark, or the same as your system. You can also pick a theme colour and a background picture, with sliders to dim or blur it.

The logo draws itself when Rhetoric starts, and pages and cards move smoothly. If your computer feels slow, turn animations off in the same place.

### Bit
Bit is the small robot in the corner. It reminds you when something is due and gives tips. Set **Your name** in Settings and it will greet you. Click Bit to start a focus round, get a tip, or hide it.

### Updates
When you're online and a new version is out, a card asks if you want it. Nothing is downloaded or installed until you say yes.

- **Update** downloads it while you keep working. Then press **Restart and install**. Fedora asks for your password.
- **Not now** asks again later. **Skip this version** stops asking about that one.

To look yourself, open **Settings** and press **Check for updates**. Versions older than 0.7.0 can't update themselves, so download the new one from this website once.

## Keyboard shortcuts

| Keys | What they do |
| --- | --- |
| Ctrl+K | Search |
| Ctrl+J | Open or close the agent |
| Ctrl+E | Switch between reading and editing |
| Ctrl+N | New note |
| Alt+Left, Alt+Right | Go back, go forward |

## Your files

Everything stays on your computer as ordinary files that any program can open. The agent you choose sends what it reads to its own company to answer you, in the same way as using that AI on the web. Rhetoric keeps your schedule, flashcard progress and named chats in a hidden `.rhetoric` folder inside your notes. Keep that folder when you move or back up your notes.
