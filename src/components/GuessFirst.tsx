import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Bot, BookOpen, Check, ChevronDown, CircleHelp, X } from "lucide-react";
import type { Track } from "../api";
import { offerCheck, type Studied } from "../chapter";
import { beginGuess, checkGuess, endGuess, guessOnScreen, patchGuess, saveGuess, type Guess } from "../guess";
import { pagesForAgent } from "./ChapterDone";
import Md from "./Md";

/** Before a chapter: how many questions, about which pages. */
export function GuessDialog({ studied, onAsk, onClose }: { studied: Studied; onAsk: (prompt: string, track?: Track) => void; onClose: () => void }) {
  const [title, setTitle] = useState(studied.title);
  const [from, setFrom] = useState(studied.from ?? 1);
  const [to, setTo] = useState(studied.to ?? 1);
  const [n, setN] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pages = studied.pages ?? 0;
  const good = !!title.trim() && from >= 1 && to >= from && to <= pages;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const s: Studied = { ...studied, title: title.trim(), from, to };
      onAsk(await beginGuess(s, n, await pagesForAgent(s)), s.track);
      onClose();
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setBusy(false);
    }
  };

  return createPortal(
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog chapter-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (good) void make();
        }}
      >
        <div className="history-head">
          <h2>Guess first</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>
        <p>Your agent asks a few questions about pages you haven't read yet. You guess, then look for the answers while you read. Wrong guesses help you remember too.</p>
        <div className="field">
          <label htmlFor="guess-title">Chapter or topic</label>
          <input id="guess-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Limits" autoFocus={!title} />
        </div>
        <div className="chapter-pages">
          Pages
          <input type="number" aria-label="First page" min={1} max={pages} value={from} onChange={(e) => setFrom(Number(e.target.value))} />
          to
          <input type="number" aria-label="Last page" min={1} max={pages} value={to} onChange={(e) => setTo(Number(e.target.value))} />
          <span className="saved">of {pages}</span>
        </div>
        <div className="chapter-pages">
          Questions
          <div className="segmented">
            {[3, 4, 5].map((x) => (
              <button type="button" key={x} className={n === x ? "on" : ""} onClick={() => setN(x)}>
                {x}
              </button>
            ))}
          </div>
        </div>
        <div className="row-end">
          <button className="btn primary" autoFocus={!!title} disabled={!good || busy}>
            <Bot size={15} /> {busy ? "Reading the pages…" : "Write the questions"}
          </button>
        </div>
        {error && <div className="error">{error}</div>}
      </form>
    </div>,
    document.body,
  );
}

/** Beside the book: guess before reading, then note each answer where it stands. */
export default function GuessPanel({ g, page, track, onAsk, onOpen, onGo }: { g: Guess; page: number; track?: Track; onAsk: (prompt: string, track?: Track) => void; onOpen: (rel: string) => void; onGo: (page: number) => void }) {
  const [now, setNow] = useState(Date.now());
  const [text, setText] = useState("");
  const [changing, setChanging] = useState(false);
  const [ending, setEnding] = useState(false);
  const waiting = g.stage === "writing";
  useEffect(() => {
    guessOnScreen(g.book);
    return () => guessOnScreen("");
  }, [g.book]);
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [waiting]);
  const at = Math.min(g.at, Math.max(0, g.asked.length - 1));
  const q = g.asked[at];
  const reading = g.stage === "reading";
  const found = q ? g.found[q.name] : undefined;
  useEffect(() => {
    setText(found?.text ?? "");
    setChanging(false);
  }, [q?.name, g.stage]); // eslint-disable-line react-hooks/exhaustive-deps
  const patch = (p: Partial<Guess>) => patchGuess(g.book, p);
  const count = g.asked.filter((x) => g.found[x.name]).length;
  const guessed = g.asked.filter((x) => g.guesses[x.name]?.trim()).length;
  const isLast = at >= g.asked.length - 1;

  if (g.folded && !waiting)
    return (
      <button className="guess-pill" onClick={() => patch({ folded: false })} title="Show the questions">
        <CircleHelp size={15} /> {reading ? `${count} of ${g.asked.length} answers found` : "Guess first"}
      </button>
    );

  const head = (
    <div className="guess-head">
      <b>{waiting || !reading ? "Guess first" : ending ? "Done reading?" : "Look for the answers"}</b>
      <span className="saved">{g.title}</span>
      {!waiting && (
        <button className="icon-btn" onClick={() => patch({ folded: true })} title="Fold away">
          <ChevronDown size={16} />
        </button>
      )}
    </div>
  );

  if (waiting) {
    const s = Math.max(0, Math.floor((now - g.since) / 1000));
    return (
      <div className="guess-card">
        {head}
        <p className="saved">
          Your agent is writing {g.want} questions. Don't read ahead yet. {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
        </p>
        {s > 60 && (
          <p className="saved">
            Taking a while? Look at the agent: it may be asking to save the file.{" "}
            <button className="linkish" onClick={() => (patch({ since: Date.now() }), onAsk(g.prompt, track))}>
              Ask again
            </button>
          </p>
        )}
        <div className="row-end">
          <button className="btn small ghost" onClick={() => endGuess(g.book)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  if (!q) return null;

  const dots = (
    <div className="quiz-dots">
      {g.asked.map((x, i) => (
        <button key={x.name} className={`${(reading ? g.found[x.name] : g.guesses[x.name]?.trim()) ? "full" : ""} ${i === at && !ending ? "on" : ""}`} onClick={() => (setEnding(false), patch({ at: i }))} title={`Question ${i + 1}`} />
      ))}
    </div>
  );
  const nav = (
    <>
      <button className="icon-btn" disabled={at === 0} onClick={() => patch({ at: at - 1 })} title="Previous question">
        <ArrowLeft size={15} />
      </button>
      <button className="icon-btn" disabled={isLast} onClick={() => patch({ at: at + 1 })} title="Next question">
        <ArrowRight size={15} />
      </button>
    </>
  );

  if (!reading)
    return (
      <div className="guess-card">
        {head}
        {dots}
        <div key={q.name} className="guess-q">
          <Md text={q.question} />
          <textarea
            autoFocus
            rows={3}
            value={g.guesses[q.name] ?? ""}
            onChange={(e) => patch({ guesses: { ...g.guesses, [q.name]: e.target.value } })}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || (!e.ctrlKey && !e.metaKey) || isLast) return;
              e.preventDefault();
              patch({ at: at + 1 });
            }}
            placeholder="Your best guess, even if you have no idea"
          />
        </div>
        <div className="guess-row">
          {nav}
          <span className="spacer" />
          <button
            className={`btn small ${guessed === g.asked.length || isLast ? "primary" : ""}`}
            onClick={() => {
              patch({ stage: "reading", at: 0, folded: true });
              void saveGuess(g.book);
              onGo(g.from);
            }}
          >
            <BookOpen size={13} /> Start reading
          </button>
        </div>
      </div>
    );

  if (ending)
    return (
      <div className="guess-card">
        {head}
        {dots}
        <p>
          You found {count} of {g.asked.length} answers{count < g.asked.length ? ". Go back for the rest, or let your agent show you where they are." : "."}
        </p>
        <div className="guess-row wraps">
          <button
            className="btn small primary"
            onClick={async () => {
              await saveGuess(g.book);
              const prompt = await checkGuess(g);
              endGuess(g.book);
              onAsk(prompt, track);
              onOpen(g.rel);
            }}
          >
            <Bot size={13} /> Check my answers
          </button>
          <button
            className="btn small"
            onClick={() => {
              void saveGuess(g.book);
              endGuess(g.book);
              offerCheck({ title: g.title, rel: g.book, from: g.from, to: g.to, pages: g.pages, track });
            }}
          >
            Quiz me on these pages
          </button>
          <button className="btn small ghost" onClick={() => (void saveGuess(g.book), endGuess(g.book))}>
            Just finish
          </button>
        </div>
      </div>
    );

  const keep = () => {
    const next = { ...g.found, [q.name]: { text: text.trim(), page: changing && found ? found.page : page } };
    const open = g.asked.findIndex((x) => !next[x.name]);
    patch({ found: next, at: open >= 0 ? open : at });
    setChanging(false);
    void saveGuess(g.book);
    if (open < 0) setEnding(true);
  };
  return (
    <div className="guess-card">
      {head}
      {dots}
      <div key={q.name} className="guess-q">
        <Md text={q.question} />
        <div className="guess-mine">
          <span className="fc-label">You guessed</span>
          {g.guesses[q.name]?.trim() ? <Md text={g.guesses[q.name]} /> : <span className="saved">Nothing yet</span>}
        </div>
        {found && !changing ? (
          <div className="guess-mine">
            <span className="fc-label">
              Found on page{" "}
              <button className="linkish" onClick={() => onGo(found.page)}>
                {found.page}
              </button>
            </span>
            {found.text && <Md text={found.text} />}
          </div>
        ) : (
          <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="The answer, in your own words" />
        )}
      </div>
      <div className="guess-row">
        {nav}
        <span className="spacer" />
        <button className="btn small ghost" onClick={() => setEnding(true)}>
          Finish
        </button>
        {found && !changing ? (
          <button className="btn small" onClick={() => setChanging(true)}>
            Change
          </button>
        ) : (
          <button className="btn small primary" onClick={keep}>
            <Check size={13} /> {changing ? "Save" : `Found on page ${page}`}
          </button>
        )}
      </div>
    </div>
  );
}
