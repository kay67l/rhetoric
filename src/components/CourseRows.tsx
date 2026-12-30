import { useEffect, useState } from "react";
import { api, type Track } from "../api";
import { loadBanks, realQuestions, type BankQuestion } from "../banks";
import { loadMissedCards, loadMistakeReviews, loadMistakes, loadQuizzes, mistakeNext } from "../mistakes";
import { cardsDue, isNew, loadReviews } from "../study";
import { StatusBar } from "./StatusBar";

interface Row {
  t: Track;
  due: number; // seen before and due again
  fresh: number;
  known: number;
  qs: BankQuestion[];
  quizzes: number;
  right: number | null; // share of the quiz answers that were right
  mistakes: number;
}

async function rowOf(t: Track, all: Track[]): Promise<Row> {
  const [cards, reviews, banks, quizzes, missed, wrong, later] = await Promise.all([
    api.cards([t.rel]).catch(() => []),
    loadReviews(),
    loadBanks(t),
    loadQuizzes(t).catch(() => []),
    loadMissedCards([t]),
    loadMistakes([t], all),
    loadMistakeReviews(),
  ]);
  const marks = quizzes.flatMap((q) => q.questions).flatMap((q) => (q.verdict ? [q.verdict === "right" ? 1 : q.verdict === "partly" ? 0.5 : 0] : []));
  return {
    t,
    due: cardsDue(cards, reviews).again,
    fresh: cardsDue(cards, reviews).fresh,
    known: cards.filter((c) => !isNew(c, reviews)).length,
    qs: banks.flatMap(realQuestions),
    quizzes: quizzes.filter((q) => q.questions.some((x) => x.verdict)).length,
    right: marks.length ? marks.reduce<number>((a, b) => a + b, 0) / marks.length : null,
    mistakes: missed.length + wrong.filter((m) => mistakeNext(m, later)).length,
  };
}

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** What was done in each course so far. The same cards, questions and marks as on the course's own page. */
export default function CourseRows({ tracks, all, refreshKey, picked, onPick, onOpen }: { tracks: Track[]; all: Track[]; refreshKey: number; picked: string[]; onPick: (id: string) => void; onOpen?: (id: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all(tracks.map((t) => rowOf(t, all))).then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, [tracks, all, refreshKey]);
  if (!rows?.length) return null;
  return (
    <>
      <div className="section-title">Your courses</div>
      <div className="list">
        {rows.map((r) => {
          const mastered = r.qs.filter((q) => q.status === "mastered").length;
          const facts = [
            r.due ? `${many(r.due, "flashcard")} due again` : r.known ? "flashcards up to date" : "",
            r.fresh ? many(r.fresh, "new flashcard") : "",
            r.qs.length ? `${mastered} of ${many(r.qs.length, "question")} mastered` : "",
            r.quizzes ? `${many(r.quizzes, "quiz", "quizzes")}${r.right === null ? "" : `, ${Math.round(r.right * 100)}% right`}` : "",
            r.mistakes ? `${many(r.mistakes, "mistake")} to fix` : "",
          ].filter(Boolean);
          return (
            <div key={r.t.id} className="list-row course-row" style={{ cursor: "default" }}>
              <span className="dot" style={{ background: r.t.colour }} />
              <div className="cr-body">
                <button className="link-btn" onClick={() => onOpen?.(r.t.id)} title="Go to this course">
                  {r.t.name}
                </button>
                <span className="saved">{facts.join(" · ") || "Nothing practised yet"}</span>
              </div>
              {r.qs.length > 0 && <StatusBar qs={r.qs} />}
              <button className={`btn small ${picked.includes(r.t.id) ? "primary" : ""}`} onClick={() => onPick(r.t.id)} title="Practise only this course here">
                {picked.includes(r.t.id) ? "Picked" : "Only this one"}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
