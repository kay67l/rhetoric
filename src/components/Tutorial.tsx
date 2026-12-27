import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Bot, Check, CheckCheck, Eye, FileDown, Layers, ListChecks, Loader2, Maximize2, MessageCircleQuestion, Mic, Minimize2, RefreshCw, RotateCcw, Send, Shuffle, Wand2 } from "lucide-react";
import { api, type SimFile, type Track, type TutorialPage } from "../api";
import { drawDiagrams } from "../diagrams";
import { decorateCallouts, ownLines, renderMarkdown } from "../markdown";
import type { Step } from "../path";
import { READY, readyScript } from "../sim/ready";
import { SIM_DIR, simPrompt, type SimNews } from "../sims";
import { beginTutorial, extraAfter, goOnPrompt, isComplete, isLast, pagePrompt, pageRel, partsOf, progressOf, readTutorial, saveAsNote, saveProgress, setWriting, titleOf, useWriting, type Part, type Progress, type Wish } from "../tutorial";
import { setViewing } from "../viewing";
import SimFrame from "./SimFrame";

interface Props {
  track: Track;
  step: Step;
  steps: Step[];
  vaultPath: string;
  onAsk: (prompt: string) => void;
  onBack: () => void;
  onOpen: (rel: string) => void;
  onQuiz: () => void;
  onCards: () => void;
  onExplain: () => void;
  onDone: () => void;
}

/** A tutorial on one topic of the path, one page at a time. The agent writes the
 *  pages in the terminal beside it, so the first is read while the rest is written. */
export default function Tutorial({ track, step, steps, vaultPath, onAsk, onBack, onOpen, onQuiz, onCards, onExplain, onDone }: Props) {
  const [pages, setPages] = useState<TutorialPage[] | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const writing = useWriting(track, step);

  // the page last read, and every new page as soon as it is saved
  useEffect(() => {
    let alive = true;
    void progressOf(track, step).then((p) => alive && (setProgress(p), setAt((a) => a ?? p.at ?? null)));
    const look = () =>
      readTutorial(track, step).then(
        (l) => alive && setPages((old) => (JSON.stringify(old) === JSON.stringify(l) ? old : l)),
        () => alive && setPages((old) => old ?? []),
      );
    void look();
    const id = window.setInterval(look, writing ? 900 : 4000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [track.id, step.id, !!writing]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = pages ?? [];
  const i = Math.max(0, list.findIndex((p) => p.file === at));
  const page = list[i];
  const complete = isComplete(list);
  const tries = progress?.tries ?? {};

  const go = useCallback(
    (file: string | undefined) => {
      if (!file) return;
      setAt(file);
      setAsking(false);
      setProgress((p) => ({ ...p, at: file }));
      void saveProgress(track, step, (p) => ({ ...p, at: file }));
      window.setTimeout(() => top.current?.scrollIntoView({ block: "start" }), 0);
    },
    [track.id, step.id], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // An extra page opens by itself: it was just asked for. The whole tutorial is finished when its last page is there.
  useEffect(() => {
    if (!writing || writing.looking) return;
    if (writing.extra) {
      if (list.some((p) => p.file === writing.extra)) (setWriting(track, step, null), go(writing.extra));
    } else if (complete) setWriting(track, step, null);
  }, [writing, pages, complete]); // eslint-disable-line react-hooks/exhaustive-deps

  // so that "this page" means something to the agent
  useEffect(() => {
    if (page) setViewing({ tutorial: pageRel(track, step, page.file) });
    return () => setViewing({ tutorial: undefined });
  }, [page?.file]); // eslint-disable-line react-hooks/exhaustive-deps

  const last = !!page && i === list.length - 1;
  const atEnd = last && complete && !writing;
  useEffect(() => {
    if (atEnd && progress && !progress.finished) void saveProgress(track, step, (p) => ({ ...p, finished: new Date().toISOString().slice(0, 10) })).then(setProgress);
  }, [atEnd, progress]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select, [contenteditable], .xterm") || document.querySelector(".overlay")) return;
      if (e.key === "ArrowRight") go(list[i + 1]?.file);
      if (e.key === "ArrowLeft") go(list[i - 1]?.file);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [list, i, go]);

  const wish = (w: Wish) => {
    if (!page) return;
    const extra = extraAfter(page.file, list.map((p) => p.file));
    setWriting(track, step, { since: Date.now(), extra, about: w === "other" ? "another explanation" : w === "example" ? "one more example" : w.ask.trim() });
    setAsk("");
    setAsking(false);
    onAsk(pagePrompt(vaultPath, track, step, page.file, extra, w));
  };
  const goOn = () => {
    setWriting(track, step, { since: Date.now() });
    onAsk(goOnPrompt(vaultPath, track, step, list));
  };
  const answer = (key: string, t: { guess: string; right?: boolean }) => {
    setProgress((p) => ({ ...p, tries: { ...p?.tries, [key]: t } }));
    void saveProgress(track, step, (p) => ({ ...p, tries: { ...p.tries, [key]: t } }));
  };

  const busy = !!writing;
  return (
    <div className="tutorial" ref={top}>
      <div className="tut-head">
        <button className="btn small" onClick={onBack}>
          <ArrowLeft size={14} /> Path
        </button>
        <b className="tut-title">{step.title}</b>
        <div className="spacer" />
        {list.length > 0 && !busy && (
          <>
            <button
              className="icon-btn"
              title="Save the whole tutorial as a note in this Track"
              onClick={() =>
                void saveAsNote(track, step, list).then(
                  (rel) => onOpen(rel),
                  (e) => setNote(String((e as Error).message ?? e)),
                )
              }
            >
              <FileDown size={15} />
            </button>
            <button
              className={sure ? "btn small danger" : "icon-btn"}
              title="Write a new tutorial instead of this one"
              onBlur={() => setSure(false)}
              onClick={() => {
                if (!sure) return setSure(true);
                setSure(false);
                setAt(null);
                setPages([]);
                setProgress({});
                void beginTutorial(vaultPath, track, step, steps, onAsk);
              }}
            >
              <RefreshCw size={sure ? 13 : 15} /> {sure ? "Throw this one away and write a new one?" : ""}
            </button>
          </>
        )}
      </div>

      {list.length > 0 && (
        <div className="tut-dots" role="tablist" aria-label="Pages">
          {list.map((p, n) => (
            <button key={p.file} role="tab" aria-selected={n === i} className={`${n === i ? "on" : n < i ? "read" : ""} ${/[a-z]\.md$/.test(p.file) ? "extra" : ""}`} title={titleOf(p.text)} aria-label={`Page ${n + 1}: ${titleOf(p.text)}`} onClick={() => go(p.file)} />
          ))}
          {busy && !writing.extra && <i className="tut-coming" title="Your agent is writing the next page" />}
          <span className="saved">
            Page {i + 1} of {list.length}
            {busy && !writing.extra ? " so far" : ""}
          </span>
        </div>
      )}

      {pages && !list.length && (
        <Waiting
          writing={writing}
          onStart={() => void beginTutorial(vaultPath, track, step, steps, onAsk)}
          onAgain={goOn}
        />
      )}

      {page && (
        <article className="tut-page" key={page.file}>
          <Page page={page} tries={tries} live={busy} vaultPath={vaultPath} onAnswer={(key, t) => answer(`${page.file}#${key}`, t)} onAsk={onAsk} />
        </article>
      )}

      {page && writing?.extra && (
        <div className="tut-writing">
          <Loader2 size={15} className="spin" />
          <span>
            Your agent is writing a page for you: <b>{writing.about}</b>. It opens here when it is saved. <Slow since={writing.since} />
          </span>
          <div className="spacer" />
          <button className="btn small ghost" onClick={() => setWriting(track, step, null)}>
            Stop waiting
          </button>
        </div>
      )}

      {page && (
        <div className="tut-foot">
          <button className="btn" disabled={i === 0} onClick={() => go(list[i - 1]?.file)}>
            <ArrowLeft size={15} /> Back
          </button>
          <div className="tut-help">
            {!busy && !asking && (
              <>
                <button className="btn small ghost" onClick={() => wish("other")} title="Your agent adds a page that says it differently">
                  <Shuffle size={13} /> Explain it another way
                </button>
                <button className="btn small ghost" onClick={() => wish("example")}>
                  <Wand2 size={13} /> One more example
                </button>
                <button className="btn small ghost" onClick={() => setAsking(true)}>
                  <MessageCircleQuestion size={13} /> Ask about this page
                </button>
              </>
            )}
          </div>
          {last ? (
            busy && !writing.extra ? (
              <span className="tut-next-soon">
                <Loader2 size={14} className="spin" /> Writing the next page <Slow since={Math.max(writing.since, page.saved)} />
              </span>
            ) : complete ? (
              <span />
            ) : (
              !busy && (
                <button className="btn primary" onClick={goOn} title="The agent stopped before the last page">
                  <Bot size={15} /> Write the rest
                </button>
              )
            )
          ) : (
            <button className="btn primary" onClick={() => go(list[i + 1]?.file)}>
              Next <ArrowRight size={15} />
            </button>
          )}
        </div>
      )}
      {asking && (
        <form
          className="tut-ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (ask.trim()) wish({ ask });
          }}
        >
          <input autoFocus value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setAsking(false)} placeholder="What isn't clear on this page?" />
          <button className="btn small primary" type="submit" disabled={!ask.trim()}>
            <Send size={13} /> Ask
          </button>
        </form>
      )}

      {atEnd && (
        <div className="tut-end">
          <h3>That is the whole tutorial. Now see what stays.</h3>
          <Score tries={tries} />
          <div className="tut-end-row">
            <button className="btn primary" onClick={onQuiz}>
              <Bot size={15} /> Quick quiz
            </button>
            <button className="btn" onClick={onCards}>
              <Layers size={15} /> Make flashcards
            </button>
            <button className="btn" onClick={onExplain} title="Teach it to your agent from memory. It tells you what you left out">
              <Mic size={15} /> Explain it back
            </button>
            {step.status === "done" ? (
              <span className="saved">
                <CheckCheck size={14} /> This topic is done. It comes back as a short quiz.
              </span>
            ) : (
              <button className="btn" onClick={onDone}>
                <Check size={15} /> Mark as done
              </button>
            )}
          </div>
        </div>
      )}
      {note && <div className="error">{note}</div>}
    </div>
  );
}

function Score({ tries }: { tries: NonNullable<Progress["tries"]> }) {
  const marked = Object.values(tries).filter((t) => t.right !== undefined);
  if (!marked.length) return null;
  return (
    <p className="saved">
      You had {marked.filter((t) => t.right).length} of {marked.length} questions right along the way.
    </p>
  );
}

/** Before the first page. */
function Waiting({ writing, onStart, onAgain }: { writing?: ReturnType<typeof useWriting>; onStart: () => void; onAgain: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = writing ? Math.max(0, Math.round((now - writing.since) / 1000)) : 0;
  if (!writing)
    return (
      <div className="tut-wait">
        <h3>There is no tutorial here yet</h3>
        <p>Your agent writes it from your own books and notes, in short pages with pictures and live simulations.</p>
        <button className="btn primary" autoFocus onClick={onStart}>
          <Bot size={15} /> Start the tutorial
        </button>
      </div>
    );
  return (
    <div className="tut-wait">
      <Loader2 size={26} className="spin" />
      <h3>{writing.looking ? "Finding this topic in your books" : "Your agent is writing the first page"}</h3>
      <p>
        {writing.looking ? "Rhetoric looks through the contents of the books in this Track." : writing.from ? `It reads ${writing.from}. ` : "It didn't stand out in a table of contents, so your agent looks for it in your files. "}
        {!writing.looking && "You can start reading as soon as the first page is there."}
      </p>
      {!writing.looking && (
        <span className="saved">
          {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
        </span>
      )}
      {!writing.looking && s > 120 && (
        <p>
          This takes longer than usual. Look at the agent on the right: it may be waiting for your answer.{" "}
          <button className="linkish" onClick={onAgain}>
            Ask it again
          </button>
        </p>
      )}
    </div>
  );
}

/** Says something only when it takes long. */
function Slow({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  return now - since > 150_000 ? <span className="saved">Look at the agent: it may be waiting for your answer.</span> : null;
}

/* ---------- one page ---------- */

function Page({ page, tries, live, vaultPath, onAnswer, onAsk }: { page: TutorialPage; tries: NonNullable<Progress["tries"]>; live: boolean; vaultPath: string; onAnswer: (key: string, t: { guess: string; right?: boolean }) => void; onAsk: (p: string) => void }) {
  const parts = useMemo(() => partsOf(page.text), [page.text]);
  return (
    <>
      {parts.map((p, n) =>
        p.kind === "text" ? (
          <Prose key={n} text={p.text} />
        ) : p.kind === "sim" ? (
          <PageSim key={`sim${n}`} name={p.name} live={live} vaultPath={vaultPath} onAsk={onAsk} />
        ) : (
          <Guess key={`guess${p.key}`} part={p} was={tries[`${page.file}#${p.key}`]} onAnswer={(t) => onAnswer(p.key, t)}>
            {p.sims.map((name) => (
              <PageSim key={name} name={name} live={live} vaultPath={vaultPath} onAsk={onAsk} />
            ))}
          </Guess>
        ),
      )}
      {isLast(page.text) && !parts.length && <p>The end.</p>}
    </>
  );
}

/** Markdown with maths, diagrams and drawings. */
function Prose({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(ownLines(text)).html, [text]);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = html;
    decorateCallouts(ref.current);
    void drawDiagrams(ref.current);
  }, [html]);
  return <div className="prose tut-prose" ref={ref} />;
}

/** A question to think about. The answer stays hidden until there is a guess, or the reader gives up. */
function Guess({ part, was, onAnswer, children }: { part: Extract<Part, { kind: "guess" }>; children?: ReactNode; was?: { guess: string; right?: boolean }; onAnswer: (t: { guess: string; right?: boolean }) => void }) {
  const [guess, setGuess] = useState(was?.guess ?? "");
  const [open, setOpen] = useState(was !== undefined);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // the saved guesses can arrive after the page
    if (was) (setOpen(true), setGuess((g) => g || was.guess));
  }, [was]);
  const show = () => {
    setOpen(true);
    onAnswer({ guess: guess.trim(), right: was?.right });
  };
  return (
    <section className={`tut-guess ${open ? "open" : ""}`}>
      <Prose text={part.question} />
      {!open ? (
        <>
          <textarea ref={box} rows={2} value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="Your guess, in a few words. A wrong guess helps you remember too." onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && show()} />
          <button className={`btn small ${guess.trim() ? "primary" : ""}`} onClick={show}>
            <Eye size={13} /> {guess.trim() ? "Show the answer" : "Show the answer without a guess"}
          </button>
        </>
      ) : (
        <>
          {guess.trim() && (
            <p className="tut-mine">
              <b>Your guess:</b> {guess}
            </p>
          )}
          <Prose text={part.answer || "The agent left the answer out. Press “Ask about this page”."} />
          {children}
          <div className="tut-marks">
            <span className="saved">Did you have it?</span>
            <button className={`btn small ${was?.right === true ? "on" : ""}`} onClick={() => onAnswer({ guess: guess.trim(), right: true })}>
              <Check size={13} /> I had it
            </button>
            <button className={`btn small ${was?.right === false ? "on" : ""}`} onClick={() => onAnswer({ guess: guess.trim(), right: false })}>
              <RotateCcw size={13} /> Not quite
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** A simulation that plays in the page: one of Rhetoric's own, or one the agent built. */
function PageSim({ name, live, vaultPath, onAsk }: { name: string; live: boolean; vaultPath: string; onAsk: (p: string) => void }) {
  const ready = READY.find((r) => r.id === name);
  const [code, setCode] = useState<{ text: string; again: string } | null>(null);
  const [mine, setMine] = useState<SimFile | null>(null);
  const [news, setNews] = useState<SimNews | null>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    let alive = true;
    const look = async () => {
      if (ready) return alive && setCode({ text: await readyScript(ready.id), again: ready.id });
      const f = (await api.listSims().catch(() => [])).find((s) => s.file.toLowerCase() === `${name.toLowerCase()}.js`);
      if (!f || !alive) return;
      setMine((old) => (old?.saved === f.saved ? old : f));
    };
    void look();
    // the agent may still be building it, or putting it right
    const id = ready ? 0 : window.setInterval(() => void look(), live ? 1000 : 4000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [name, live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mine) return;
    let alive = true;
    setNews(null);
    void api.readText(`${SIM_DIR}/${mine.file}`).then((text) => alive && setCode({ text, again: `${mine.file}@${mine.saved}` }));
    return () => {
      alive = false;
    };
  }, [mine]);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setFull(false);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [full]);
  const failed = news && (news.type === "error" || news.type === "broken");
  if (!code)
    return (
      <div className="tut-sim none">
        {live ? <Loader2 size={15} className="spin" /> : <ListChecks size={15} />}
        <span>{live ? `Your agent is building the simulation "${name.replace(/^tut-/, "").replace(/-/g, " ")}".` : `The simulation "${name}" isn't there. Read on without it, or press "Explain it another way".`}</span>
      </div>
    );
  return (
    <figure className={`tut-sim ${full ? "full" : ""}`}>
      <SimFrame code={code.text} name={ready?.title ?? mine?.title ?? "Simulation"} again={code.again} onNews={(n) => n.type !== "picture" && setNews(n)} />
      <figcaption>
        <span>{ready?.title ?? mine?.title}. Drag to turn it, move the sliders.</span>
        <button className="btn small ghost" onClick={() => setFull(!full)}>
          {full ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {full ? "Back to the page" : "Larger"}
        </button>
        {failed && mine && !live && (
          <button className="btn small primary" onClick={() => onAsk(simPrompt(vaultPath, { topic: `it stopped with this error: ${news.line ? `line ${news.line}: ` : ""}${news.message}. Find the cause and put it right.`, change: mine }, mine.file))}>
            <Wand2 size={13} /> Ask the agent to fix it
          </button>
        )}
      </figcaption>
    </figure>
  );
}
