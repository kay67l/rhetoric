import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Bot, Check, CheckCheck, Eye, FileDown, Layers, ListChecks, Loader2, Maximize2, MessageCircleQuestion, Mic, Minimize2, Play, RefreshCw, RotateCcw, Send, Shuffle, Volume2, VolumeX, TrendingUp, Wand2 } from "lucide-react";
import { api, type SimFile, type Track, type TutorialPage } from "../api";
import { drawDiagrams } from "../diagrams";
import { decorateCallouts, ownLines, renderMarkdown } from "../markdown";
import { hush, narrate } from "../narrate";
import type { Step } from "../path";
import { READY, readyScript } from "../sim/ready";
import { SIM_DIR, simPrompt, type SimNews, wrongWords, type Wrong } from "../sims";
import { gapsOf, kindsOf, type Covered } from "../coverage";
import { FILMS, LIKE_THE_BEST, nameOfStyle } from "../teaching";
import { beginCheck, beginTutorial, coverOf, extraAfter, goOnPrompt, isComplete, isLast, pagePrompt, pageRel, partsOf, progressOf, readTutorial, saveAsNote, sceneOf, scenePrompt, saveProgress, setWriting, teachMore, titleOf, useWriting, type Part, type Progress, type Wish } from "../tutorial";
import { setViewing } from "../viewing";
import Coverage, { CoverButton, coverWanted } from "./Coverage";
import SimFrame from "./SimFrame";
import { openLink } from "./Skills";
import TeachingStyle, { Beyond, useTeaching } from "./TeachingStyle";

interface Props {
  track: Track;
  step: Step;
  steps: Step[];
  tracks: Track[];
  vaultPath: string;
  onAsk: (prompt: string) => void;
  onBack: () => void;
  onOpen: (rel: string) => void;
  /** A quiz on these kinds of question, or on the topic as a whole. */
  onQuiz: (kinds: string[]) => void;
  onCards: () => void;
  onExplain: () => void;
  onDone: () => void;
}

/** A tutorial on one topic of the path, one page at a time. The agent writes the
 *  pages in the terminal beside it, so the first is read while the rest is written. */
export default function Tutorial({ track, step, steps, tracks, vaultPath, onAsk, onBack, onOpen, onQuiz, onCards, onExplain, onDone }: Props) {
  const [pages, setPages] = useState<TutorialPage[] | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState("");
  const [voice, setVoice] = useState(() => localStorage.getItem(VOICE) === "on");
  const [again, setAgain] = useState<string | null>(null); // another style was chosen: teach this topic in it?
  const [over, setOver] = useState<string | null>(null); // the page whose film has ended
  const [wanted, setWanted] = useState<Record<string, number>>({}); // pages the agent makes a film for now
  const [cover, setCover] = useState<(Covered & { text: string }) | null>(null); // everything in the topic, and where it is taught
  const [sims, setSims] = useState<Set<string>>(new Set());
  useEffect(() => void api.listSims().then((l) => setSims(new Set(l.map((f) => f.file.toLowerCase()))), () => undefined), [at]);
  const [listOpen, setListOpen] = useState(() => coverWanted(step.id));
  const top = useRef<HTMLDivElement>(null);
  const writing = useWriting(track, step);
  const { styles, chosen } = useTeaching(track);
  useEffect(() => hush, []); // nobody talks on after the page is closed

  // the style is known once the agent has been asked
  useEffect(() => {
    if (!writing || writing.looking || writing.extra || writing.opens || writing.checks) return;
    let alive = true;
    void progressOf(track, step).then((p) => alive && setProgress((old) => ({ ...p, ...old, style: p.style })));
    return () => {
      alive = false;
    };
  }, [writing]); // eslint-disable-line react-hooks/exhaustive-deps

  // the page last read, and every new page as soon as it is saved
  useEffect(() => {
    let alive = true;
    void progressOf(track, step).then((p) => alive && (setProgress(p), setAt((a) => a ?? p.at ?? null)));
    const same = <T,>(l: T) => (old: T | null) => (JSON.stringify(old) === JSON.stringify(l) ? old : l);
    const look = () =>
      readTutorial(track, step).then(
        async (l) => {
          const c = await coverOf(track, step, l);
          if (alive) (setCover(same(c)), setPages(same(l)));
        },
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
  const coming = cover?.coming.length ?? 0;
  const complete = isComplete(list, coming);
  const gaps = cover ? gapsOf(cover) : [];
  const tries = progress?.tries ?? {};

  const go = useCallback(
    (file: string | undefined) => {
      if (!file) return;
      hush();
      setAt(file);
      setAsking(false);
      setProgress((p) => ({ ...p, at: file }));
      void saveProgress(track, step, (p) => ({ ...p, at: file }));
      window.setTimeout(() => top.current?.scrollIntoView({ block: "start" }), 0);
    },
    [track.id, step.id], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const opened = useRef("");
  // An extra page opens by itself: it was just asked for. The whole tutorial is finished when its last page is there.
  useEffect(() => {
    if (!writing || writing.looking) return;
    if (writing.extra) {
      if (list.some((p) => p.file === writing.extra)) (setWriting(track, step, null), go(writing.extra));
    } else if (writing.checks) {
      if (cover?.text.trim() && cover.text !== writing.checks.was) (setWriting(track, step, null), setListOpen(true));
    } else if (writing.opens) {
      const first = list.some((p) => p.file === writing.opens);
      if (first && opened.current !== writing.opens) {
        opened.current = writing.opens;
        setListOpen(false);
        go(writing.opens);
      }
      if (!first || !complete) return;
      setWriting(track, step, null);
    } else if (complete) setWriting(track, step, null);
  }, [writing, pages, cover, complete]); // eslint-disable-line react-hooks/exhaustive-deps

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
    setWriting(track, step, { since: Date.now(), extra, about: w === "other" ? "another explanation" : w === "example" ? "one more example" : w === "use" ? "how a question uses this" : w === "harder" ? "a harder question" : w.ask.trim() });
    setAsk("");
    setAsking(false);
    void pagePrompt(vaultPath, track, step, page.file, extra, w).then(onAsk);
  };
  const begin = (style?: string) => {
    setAgain(null);
    setSure(false);
    setAt(null);
    setPages([]);
    setCover(null);
    setListOpen(false);
    setProgress({ style: style ?? chosen });
    void beginTutorial(vaultPath, track, step, steps, onAsk, { style, tracks });
  };
  const film = (file: string) => {
    setWanted((w) => ({ ...w, [file]: Date.now() }));
    void scenePrompt(vaultPath, track, step, file).then(onAsk);
  };
  const talk = (on: boolean) => {
    setVoice(on);
    localStorage.setItem(VOICE, on ? "on" : "off");
    if (!on) hush();
  };
  const goOn = () => {
    // pages for what was left out stay just that
    setWriting(track, step, { ...(writing?.opens ? writing : {}), since: Date.now() });
    void goOnPrompt(vaultPath, track, step, steps, list).then(onAsk);
  };
  const teach = (items: { text: string; from: string }[]) => {
    opened.current = "";
    void teachMore(vaultPath, track, step, steps, list, items, onAsk);
  };
  const check = () => void beginCheck(vaultPath, track, step, steps, onAsk, tracks);
  const answer = (key: string, t: { guess: string; right?: boolean }) => {
    setProgress((p) => ({ ...p, tries: { ...p?.tries, [key]: t } }));
    void saveProgress(track, step, (p) => ({ ...p, tries: { ...p.tries, [key]: t } }));
  };

  const busy = !!writing;
  // new pages are on their way, not just a check or one extra page
  const adding = busy && !writing.extra && !writing.checks;
  const style = progress?.style;
  // this page could have a simulation, but has none
  const bare = !!page && style !== FILMS && !isLast(page.text) && !wanted[page.file] && !/simulation:/i.test(page.text) && !sims.has(`${sceneOf(track, step, page.file)}.js`.toLowerCase());
  // one from before there were teaching styles has no films: offer to teach it again
  const offer = !busy && list.length > 0 && progress && chosen ? (again ?? (style ? null : chosen)) : null;
  return (
    <div className="tutorial" ref={top}>
      <div className="tut-head">
        <button className="btn small" onClick={onBack}>
          <ArrowLeft size={14} /> Path
        </button>
        <b className="tut-title">{step.title}</b>
        <div className="spacer" />
        {list.length > 0 && !!styles.length && style && (
          <TeachingStyle track={track} current={again ?? style} words="Taught like" onOpen={onOpen} onAsk={onAsk} onPick={(id) => setAgain(id === style ? null : id)} />
        )}
        {list.length > 0 && (
          <button className={`icon-btn ${voice ? "on" : ""}`} aria-pressed={voice} title={voice ? "Stop reading aloud" : "Read the simulations aloud while they play"} onClick={() => talk(!voice)}>
            {voice ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
        )}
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
                begin(style);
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
          {adding && <i className="tut-coming" title="Your agent is writing the next page" />}
          <span className="saved">
            Page {i + 1} of {list.length}
            {adding ? " so far" : ""}
          </span>
          <div className="spacer" />
          {cover && <CoverButton cover={cover} busy={adding || !complete} open={listOpen} onClick={() => setListOpen(!listOpen)} />}
        </div>
      )}
      {listOpen && list.length > 0 && cover && (
        <Coverage
          cover={cover}
          pages={list}
          busy={busy || !complete}
          onGo={(f) => (setListOpen(false), go(f))}
          onTeach={teach}
          onCheck={check}
        />
      )}
      {writing && !writing.extra && (writing.checks || (writing.opens && !list.some((p) => p.file === writing.opens))) && (
        <div className="tut-writing">
          <Loader2 size={15} className="spin" />
          <span>
            {writing.looking
              ? "Rhetoric looks for this topic in your books and notes."
              : writing.checks
                ? "Your agent compares this tutorial with your files and other sources. Its list opens here when it is ready."
                : `Your agent is writing pages about ${writing.teaches?.length === 1 ? `“${inPlain(writing.teaches[0])}”` : `the ${writing.teaches?.length ?? ""} things that were left out`}. The first one opens here when it is saved.`}{" "}
            <Slow since={writing.since} />
          </span>
          <div className="spacer" />
          <button className="btn small ghost" onClick={() => setWriting(track, step, null)}>
            Stop waiting
          </button>
        </div>
      )}

      {offer && (
        <div className="tut-writing">
          <span>
            {again ? "Teach this topic again" : "These pages were written before tutorials had live simulations at every point. Teach the topic again"} like <b>{nameOfStyle(offer, styles)}</b>? The new pages replace these.
          </span>
          <div className="spacer" />
          <button className="btn small primary" onClick={() => begin(offer)}>
            <Bot size={13} /> Teach it again
          </button>
          <button
            className="btn small ghost"
            onClick={() => {
              setAgain(null);
              if (!style) void saveProgress(track, step, (p) => ({ ...p, style: LIKE_THE_BEST })).then(setProgress);
            }}
          >
            Keep these
          </button>
        </div>
      )}

      {pages && !list.length && (
        <Waiting
          writing={writing}
          picker={
            <div className="teach-with">
              <TeachingStyle track={track} onOpen={onOpen} onAsk={onAsk} />
              <Beyond />
            </div>
          }
          onStart={() => begin()}
          onAgain={goOn}
        />
      )}

      {page && (
        <article className="tut-page" key={page.file}>
          <Page
            page={page}
            tries={tries}
            live={busy || Date.now() - (wanted[page.file] ?? 0) < 8 * 60_000}
            vaultPath={vaultPath}
            scene={sceneOf(track, step, page.file)}
            dark={style === FILMS}
            quiet={style !== FILMS}
            voice={voice}
            onEnd={() => setOver(page.file)}
            onVoiceFailed={(m) => (talk(false), setNote(m))}
            onFilm={() => film(page.file)}
            onAnswer={(key, t) => answer(`${page.file}#${key}`, t)}
            onAsk={onAsk}
          />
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
                <button className="btn small ghost" onClick={() => wish("use")} title="Your agent adds a page: how to spot such a question, the first line, one worked out in full, and one for you">
                  <ListChecks size={13} /> How do questions use this?
                </button>
                <button className="btn small ghost" onClick={() => wish("other")} title="Your agent adds a page that says it differently">
                  <Shuffle size={13} /> Explain it another way
                </button>
                <button className="btn small ghost" onClick={() => wish("example")}>
                  <Wand2 size={13} /> One more example
                </button>
                <button className="btn small ghost" onClick={() => wish("harder")} title="Your agent looks up how hard the questions get in your past papers and books, works one out in full, and gives you one">
                  <TrendingUp size={13} /> A harder one
                </button>
                {bare && (
                  <button className="btn small ghost" onClick={() => film(page.file)} title="Your agent builds a simulation of what this page says">
                    <Play size={13} /> Show it in a simulation
                  </button>
                )}
                <button className="btn small ghost" onClick={() => setAsking(true)}>
                  <MessageCircleQuestion size={13} /> Ask about this page
                </button>
              </>
            )}
          </div>
          {last ? (
            adding ? (
              <span className="tut-next-soon">
                <Loader2 size={14} className="spin" /> Writing the next page <Slow since={Math.max(writing.since, page.saved)} onAgain={goOn} />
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
            <button className={`btn primary ${over === page.file ? "tut-ready" : ""}`} onClick={() => go(list[i + 1]?.file)}>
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
          {cover && (cover.taught.length > 0 || gaps.length > 0) && (
            <p className={gaps.length ? "tut-left" : "saved"}>
              {gaps.length ? (
                <>
                  {gaps.length} {gaps.length === 1 ? "thing about this topic isn't" : "things about this topic aren't"} in it yet.{" "}
                  <button className="linkish" onClick={() => (setListOpen(true), top.current?.scrollIntoView({ block: "start" }))}>
                    See {gaps.length === 1 ? "it" : "them"}, and have {gaps.length === 1 ? "it" : "them"} taught
                  </button>
                </>
              ) : (
                `All ${cover.taught.length} things on the list for this topic were taught.`
              )}
            </p>
          )}
          <div className="tut-end-row">
            <button className="btn primary" onClick={() => onQuiz(cover ? kindsOf(cover.taught) : [])} title="New questions like the ones in this tutorial, from easy to as hard as they get">
              <Bot size={15} /> Practise, easy to hard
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

/** A line without its maths marks. */
const inPlain = (t: string) => t.replace(/\\times\b/g, "×").replace(/\\(?:text|mathrm|operatorname)\{([^}]*)\}/g, "$1").replace(/\\([a-z]+)\b/gi, "$1").replace(/[*_`${}\\]/g, "").replace(/\s+/g, " ").trim();
const VOICE = "rhetoric.tutorialVoice";

/** Before the first page. */
function Waiting({ writing, picker, onStart, onAgain }: { writing?: ReturnType<typeof useWriting>; picker: ReactNode; onStart: () => void; onAgain: () => void }) {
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
        <p>Your agent makes it from your own books and notes and from outside: the idea with a live simulation, then how to solve every kind of question about it. That can be 15 to 30 short pages.</p>
        <button className="btn primary" autoFocus onClick={onStart}>
          <Bot size={15} /> Start the tutorial
        </button>
        {picker}
      </div>
    );
  return (
    <div className="tut-wait">
      <Loader2 size={26} className="spin" />
      <h3>{writing.looking ? "Finding this topic" : "Your agent is writing the first page"}</h3>
      <p>
        {writing.looking ? "Rhetoric looks through the contents of your books, and online for what they leave out." : writing.from ? `It reads ${writing.from}. ` : "It didn't stand out in a table of contents, so your agent looks for it in your files. "}
        {writing.outside && "Where your course is thin, it looks further. "}
        {!writing.looking && "It first makes a list of everything in the topic, then writes 15 to 30 short pages. You can start as soon as the first one is there."}
      </p>
      {writing.style && <span className="saved">Taught like {writing.style}</span>}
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

/** Says something only when it takes long, and lets the agent go on when it has stopped. */
function Slow({ since, onAgain }: { since: number; onAgain?: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  if (now - since < 150_000) return null;
  return (
    <span className="saved">
      Look at the agent: it may be waiting for your answer.{" "}
      {onAgain && now - since > 240_000 && (
        <button className="linkish" onClick={onAgain}>
          Ask it to go on
        </button>
      )}
    </span>
  );
}

/* ---------- one page ---------- */

interface Film {
  live: boolean;
  vaultPath: string;
  dark: boolean;
  /** Pages of working need no simulation: don't say that one is missing. */
  quiet: boolean;
  voice: boolean;
  onEnd: () => void;
  onVoiceFailed: (m: string) => void;
  onAsk: (p: string) => void;
}
type PageProps = Film & { page: TutorialPage; tries: NonNullable<Progress["tries"]>; scene: string; onFilm: () => void; onAnswer: (key: string, t: { guess: string; right?: boolean }) => void };

function Page({ page, tries, scene, onFilm, onAnswer, ...film }: PageProps) {
  const parts = useMemo(() => partsOf(page.text), [page.text]);
  const has = parts.some((p) => p.kind === "sim" || (p.kind === "guess" && p.sims.length > 0));
  // small models forget the line that names it: the simulation of this page is found by its name
  const title = !has && parts[0]?.kind === "text" ? /^(#{1,3}[^\n]*)\n*([\s\S]*)$/.exec(parts[0].text) : null;
  const shown = title ? parts.slice(1) : parts;
  return (
    <>
      {!has && (
        <>
          {title && <Prose text={title[1]} />}
          {!isLast(page.text) && <PageSim name={scene} missing={onFilm} {...film} />}
          {title?.[2].trim() && <Prose text={title[2]} />}
        </>
      )}
      {shown.map((p, n) =>
        p.kind === "text" ? (
          <Prose key={n} text={p.text} />
        ) : p.kind === "sim" ? (
          <PageSim key={`sim${n}`} name={p.name} missing={onFilm} named {...film} />
        ) : (
          <Guess key={`guess${p.key}`} part={p} was={tries[`${page.file}#${p.key}`]} onAnswer={(t) => onAnswer(p.key, t)}>
            {p.sims.map((name) => (
              <PageSim key={name} name={name} missing={onFilm} named {...film} />
            ))}
          </Guess>
        ),
      )}
      {isLast(page.text) && !parts.length && <p>The end.</p>}
    </>
  );
}

/** The colours of the simulations, for symbols in a formula: they read well on light and on dark paper. */
const INK: Record<string, string> = { blue: "#3f86f5", yellow: "#c79200", green: "#1fa35c", red: "#e04848", purple: "#8f63e8", orange: "#e0762a", teal: "#12a19b", cyan: "#12a19b", pink: "#d9568c", grey: "#808898" };
const inColour = (s: string) => s.replace(/\\(text)?color\s*\{\s*([a-z]+)\s*\}/gi, (all, t, c: string) => (INK[c.toLowerCase()] ? `\\${t ?? ""}color{${INK[c.toLowerCase()]}}` : all));
/** Markdown with maths, diagrams and drawings. */
function Prose({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(ownLines(inColour(text))).html, [text]);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = html;
    decorateCallouts(ref.current);
    void drawDiagrams(ref.current);
  }, [html]);
  const open = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a[href]");
    if (!a) return;
    e.preventDefault(); // never leave the app
    if (/^https?:/.test(a.getAttribute("href")!)) openLink(a.getAttribute("href")!);
  };
  return <div className="prose tut-prose" ref={ref} onClick={open} />;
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

/** A simulation that plays in the page: one of Rhetoric's own, or one the agent built.
 *  It starts by itself, says each step under the picture, and aloud when that is on. */
function PageSim({ name, named, live, vaultPath, dark, quiet, voice, missing, onEnd, onVoiceFailed, onAsk }: Film & { name: string; /** the page asks for it */ named?: boolean; missing: () => void }) {
  const send = useRef<(m: object) => void>(() => undefined);
  const now = useRef<{ i: number; text: string } | null>(null);
  const read = async () => {
    const s = now.current;
    if (!s) return;
    try {
      if (await narrate(s.text)) send.current({ type: "spoken", i: s.i });
    } catch (e) {
      onVoiceFailed(String((e as Error).message ?? e));
    }
  };
  useEffect(() => {
    if (voice) void read();
  }, [voice]); // eslint-disable-line react-hooks/exhaustive-deps
  const hear = (n: SimNews) => {
    if (n.type === "step") {
      now.current = { i: n.i ?? 0, text: n.text ?? "" };
      if (voice) void read();
    } else if (n.type === "end") (hush(), (now.current = null), onEnd());
    else if (n.type !== "picture") setNews(n);
  };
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
  // the agent has been asked to change it: until it saves the file, this one is the old one
  const [asked, setAsked] = useState(0);
  const [wrong, setWrong] = useState(false);
  const [said, setSaid] = useState("");
  const [flat, setFlat] = useState(true);
  useEffect(() => setAsked(0), [mine?.saved]);
  useEffect(() => {
    if (news?.type === "ready") setFlat(!!news.flat);
  }, [news]);
  const fix = (w: Wrong) => {
    if (!mine) return;
    onAsk(simPrompt(vaultPath, { topic: wrongWords(w, news, now.current), change: mine }, mine.file));
    setAsked(Date.now());
    setWrong(false);
    setSaid("");
  };
  const off = news?.type === "report" && mine ? (news.off ?? []) : [];
  if (!code && live)
    return named ? (
      <div className={`tut-sim building ${dark ? "dark" : ""}`}>
        <Loader2 size={20} className="spin" />
        <span>Your agent is building the simulation for this page. It starts here when it is ready.</span>
      </div>
    ) : null;
  if (!code && quiet && !named) return null;
  if (!code)
    return (
      <div className="tut-sim none">
        <ListChecks size={15} />
        <span>{named ? "The simulation of this page never came." : "This page has no simulation."}</span>
        <button className="btn small" onClick={missing}>
          <Wand2 size={13} /> Ask the agent to make it
        </button>
      </div>
    );
  return (
    <figure className={`tut-sim ${full ? "full" : ""}`}>
      <SimFrame code={code.text} name={ready?.title ?? mine?.title ?? "Simulation"} again={code.again} film={dark ? "dark" : "app"} voice={voice} hold={(f) => (send.current = f)} onNews={hear} />
      <figcaption>
        {asked ? (
          <span className="tut-asked">
            <Loader2 size={13} className="spin" /> Your agent is changing it. The new one starts here when it is saved.
          </span>
        ) : off.length ? (
          <span>
            In step{off.length > 1 ? "s" : ""} {off.length > 1 ? `${off.slice(0, -1).join(", ")} and ${off[off.length - 1]}` : off[0]} the picture may not do what the words say.
          </span>
        ) : (
          <span className="tut-hint">It is live: stop it, go back, drag things. The sliders come when it is over.</span>
        )}
        {!!off.length && !asked && !failed && !live && (
          <button className="btn small" onClick={() => fix("words")}>
            <Wand2 size={13} /> Ask the agent to fix it
          </button>
        )}
        {mine && !asked && !failed && !live && (
          <button className={`btn small ghost ${wrong ? "on" : ""}`} aria-expanded={wrong} onClick={() => setWrong(!wrong)} title="Have your agent change this simulation">
            Not right?
          </button>
        )}
        <button className="btn small ghost" onClick={() => setFull(!full)}>
          {full ? <Minimize2 size={13} /> : <Maximize2 size={13} />} {full ? "Back to the page" : "Larger"}
        </button>
        {failed && mine && !live && (
          <button className="btn small primary" onClick={() => onAsk(simPrompt(vaultPath, { topic: `it stopped with this error: ${news.line ? `line ${news.line}: ` : ""}${news.message}. Find the cause and put it right.`, change: mine }, mine.file))}>
            <Wand2 size={13} /> Ask the agent to fix it
          </button>
        )}
      </figcaption>
      {wrong && mine && (
        <div className="tut-wrong">
          <div className="chips">
            <button className="chip" onClick={() => fix("words")}>
              The picture doesn't do what it says
            </button>
            <button className="chip" onClick={() => fix(flat ? "space" : "flat")}>
              Make it {flat ? "3D" : "flat"}
            </button>
            <button className="chip" onClick={() => fix("see")}>
              It is hard to see
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (said.trim()) fix({ say: said });
            }}
          >
            <input autoFocus value={said} onChange={(e) => setSaid(e.target.value)} placeholder="Or say what should change" aria-label="What should change" />
            <button className="btn small primary" disabled={!said.trim()}>
              Ask the agent
            </button>
          </form>
        </div>
      )}
    </figure>
  );
}
