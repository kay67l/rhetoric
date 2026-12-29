import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, Mic, Waypoints, X } from "lucide-react";
import { offerMap } from "../maps";
import { api, isOffice } from "../api";
import { cardsRequest, markAsked, markFinished, offerExplain, savePages, sourceOf, type Studied } from "../chapter";
import { usePdf } from "../pdfDocs";
import { startQuiz } from "../quizRun";
import type { Track } from "../api";

/** Give the pages of a book to the agent, whatever it can read. */
export async function pagesForAgent(s: Studied): Promise<string> {
  const source = sourceOf(s);
  if (!s.rel || !s.from || !s.to) return `${source}.`;
  const p = usePdf(s.rel, async () => api.readBytes(isOffice(s.rel!) ? await api.convertOffice(s.rel!) : s.rel!), () => undefined);
  try {
    return `${source}. ${await savePages(await p.doc, s.rel, s.from, s.to)}`;
  } finally {
    p.release();
  }
}

/** Offered when a chapter is finished: cards, a short quiz, or explaining it aloud. */
export default function ChapterDone({ studied, onAsk, onClose }: { studied: Studied; onAsk: (prompt: string, track?: Track) => void; onClose: () => void }) {
  const [title, setTitle] = useState(studied.title);
  const [from, setFrom] = useState(studied.from ?? 1);
  const [to, setTo] = useState(studied.to ?? 1);
  const [cards, setCards] = useState(true);
  const [quiz, setQuiz] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pages = studied.pages ?? 0;
  const book = !!studied.rel && pages > 0;
  const good = !!title.trim() && (!book || (from >= 1 && to >= from && to <= pages));

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const now = (): Studied => ({ ...studied, title: title.trim(), from: book ? from : undefined, to: book ? to : undefined });
  const finished = () => {
    if (!book) return;
    markFinished(studied.rel!, to);
    markAsked(studied.rel!, { title, from: studied.from ?? from, to });
  };

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = now();
      const source = await pagesForAgent(s);
      finished();
      if (quiz) startQuiz({ track: s.track, n: 5, topic: s.title, from: `on "${s.title}", made only from ${source} Go from easy to hard, give each question a different form, and make one or two of them multiple choice`, also: cards ? cardsRequest(s, "", " from the same pages") : undefined });
      else onAsk(cardsRequest(s, source.replace(/\.\s*$/, "")), s.track);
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
          if (good && (cards || quiz)) void make();
        }}
      >
        <div className="history-head">
          <h2>What did you keep?</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>
        <p>Checking yourself right after a chapter is when it helps most.</p>
        <div className="field">
          <label htmlFor="chapter-title">Chapter or topic</label>
          <input id="chapter-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Limits" autoFocus={!title} />
        </div>
        {book && (
          <div className="chapter-pages">
            Pages
            <input type="number" aria-label="First page" min={1} max={pages} value={from} onChange={(e) => setFrom(Number(e.target.value))} />
            to
            <input type="number" aria-label="Last page" min={1} max={pages} value={to} onChange={(e) => setTo(Number(e.target.value))} />
            <span className="saved">of {pages}</span>
          </div>
        )}
        <label className="chapter-pick">
          <input type="checkbox" checked={quiz} onChange={(e) => setQuiz(e.target.checked)} />
          <span>
            <b>A short quiz</b>
            <small>5 questions, answered on screen</small>
          </span>
        </label>
        <label className="chapter-pick">
          <input type="checkbox" checked={cards} onChange={(e) => setCards(e.target.checked)} />
          <span>
            <b>Flashcards</b>
            <small>6 to 10 cards that come back on the right days</small>
          </span>
        </label>
        <div className="row-end">
          <button
            type="button"
            className="btn"
            disabled={!good || busy}
            onClick={() => {
              finished();
              offerExplain(now());
              onClose();
            }}
          >
            <Mic size={15} /> Explain it aloud
          </button>
          <button
            type="button"
            className="btn"
            title="From memory: the ideas of this chapter, and arrows between them"
            disabled={!good || busy}
            onClick={() => {
              finished();
              offerMap(now());
              onClose();
            }}
          >
            <Waypoints size={15} /> Draw a map
          </button>
          <button className="btn primary" autoFocus={!!title} disabled={!good || busy || (!cards && !quiz)}>
            <Bot size={15} /> {busy ? "Reading the pages…" : "Make them"}
          </button>
        </div>
        {error && <div className="error">{error}</div>}
      </form>
    </div>,
    document.body,
  );
}
