import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Play } from "lucide-react";
import type { Track } from "../api";
import { byTopic, handful, quizFromBank, syncBank, type Topic } from "../bankStore";
import { countStatuses, levelOf, loadBanks, STATUS_COLOUR, type Bank, type BankQuestion, type Status } from "../banks";
import { buddySay } from "../buddy";
import { choicesOf, currentQuiz, openQuiz } from "../quizRun";
import { keyOf } from "../shuffle";
import Md from "./Md";
import QuestionSession, { STATUS_WORD } from "./QuestionSession";
import QuizMe, { type CourseTopics } from "./QuizMe";
import { StatusBar } from "./StatusBar";

export interface Launch {
  match: (q: BankQuestion) => boolean;
  n: number; // bump to start again
  /** Answer it on its own, not as a quiz. */
  one?: boolean;
  /** What the quiz is called. */
  title?: string;
}
interface Props {
  /** One course; without it, the questions of all these courses together. */
  track?: Track;
  tracks: Track[];
  vaultPath: string;
  refreshKey: number;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string, track?: Track) => void;
  /** Go to a course's own page. */
  onTrack?: (id: string) => void;
  /** Start on these questions straight away (from Mistakes, Review or an exam). */
  launch?: Launch | null;
  /** Show this topic or bank file first. */
  focus?: string | null;
}

type Show = "all" | "open" | "unsolved" | "solved" | "mastered";
const SHOW: Record<Show, { label: string; has: Status[] }> = {
  all: { label: "All", has: ["unsolved", "attempted", "review", "solved", "mastered"] },
  open: { label: "To try again", has: ["review", "attempted"] },
  unsolved: { label: "Not tried", has: ["unsolved"] },
  solved: { label: "Solved", has: ["solved"] },
  mastered: { label: "Mastered", has: ["mastered"] },
};
const ORDER = ["easy", "medium", "hard", "stretch"];
const firstBit = (q: BankQuestion) => {
  const text = (choicesOf(q.parts.Question)?.stem ?? q.parts.Question).trim().split(/\n\s*\n/)[0];
  return text.length > 420 && !text.includes("$") ? `${text.slice(0, 400)}…` : text;
};

/** The store of every question of a course, or of several: by topic, with how each one stands.
 *  Quizzes take their questions from here, and put new ones and the marks back. */
export default function QuestionBank({ track: only, tracks, vaultPath, refreshKey, onOpen, onAsk, onTrack, launch, focus }: Props) {
  const [banks, setBanks] = useState<Record<string, Bank[]> | null>(null);
  const [session, setSession] = useState<{ keys: string[]; i: number } | null>(null);
  const [show, setShow] = useState<Show>("all");
  const [openTopics, setOpenTopics] = useState<string[]>([]);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const reload = useCallback(async () => {
    const all = await Promise.all(tracks.map(async (t) => [t.id, await loadBanks(t)] as const));
    if (alive.current) setBanks(Object.fromEntries(all));
  }, [tracks]);
  useEffect(() => {
    void (async () => {
      await reload();
      // Questions from quizzes that aren't in the bank yet, such as those from before 0.17.0.
      const run = currentQuiz();
      const done = await Promise.all(tracks.map((t) => syncBank(t, { skip: run?.stage === "writing" ? run.rel : undefined }).catch(() => ({ added: 0, updated: 0 }))));
      const added = done.reduce((n, d) => n + d.added, 0);
      if (added || done.some((d) => d.updated)) await reload();
      if (added && alive.current) buddySay(`${added === 1 ? "One question" : `${added} questions`} from your quizzes ${added === 1 ? "is" : "are"} in your question bank now.`, "happy", 8000);
    })();
  }, [reload, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const courses: CourseTopics[] = useMemo(() => tracks.map((t) => ({ t, topics: byTopic(banks?.[t.id] ?? []) })), [tracks, banks]);
  const all = useMemo(() => courses.flatMap((c) => c.topics.flatMap((x) => x.questions)), [courses]);
  const placeOf = (q: BankQuestion) => {
    const c = courses.find((x) => x.topics.some((p) => p.questions.includes(q))) ?? courses[0];
    return { t: c.t, topic: c.topics.find((p) => p.questions.includes(q))?.name ?? "" };
  };

  /** A quiz with questions that are here already: nothing to wait for. */
  const quiz = async (from: CourseTopics[], n: number, title?: string) => {
    const qs = handful(from.flatMap((c) => c.topics), n);
    if (!qs.length) return;
    // From several courses: it is kept in the one that most of the questions are from.
    const count = (c: CourseTopics) => qs.filter((q) => c.topics.some((x) => x.questions.includes(q))).length;
    const home = [...from].sort((a, b) => count(b) - count(a))[0];
    const names = [...new Set(qs.map((q) => placeOf(q).topic))];
    const many = from.filter(count).length > 1;
    const name = title ?? (many ? "Mixed, from all courses" : names.length === 1 ? names[0] : "Mixed");
    openQuiz(await quizFromBank(home.t, name, qs, (q) => placeOf(q).topic), home.t.id);
  };

  useEffect(() => {
    if (!launch || !banks) return;
    const hits = all.filter(launch.match);
    if (!hits.length) return;
    if (launch.one) setSession({ keys: hits.map(keyOf), i: 0 });
    else void quiz(courses.map((c) => ({ ...c, topics: c.topics.map((x) => ({ ...x, questions: x.questions.filter(launch.match) })).filter((x) => x.questions.length) })), 10, launch.title);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch?.n, banks === null]);

  const shows = (id: string, x: Topic) => `${id}/${x.name}`;
  const wanted = focus?.toLowerCase().replace(/\.md$/, "");
  const focused = useMemo(() => {
    if (!wanted) return null;
    const plain = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
    const hits = courses.flatMap((c) => c.topics.map((x) => ({ c, x })));
    return hits.find(({ x }) => plain(x.name) === plain(wanted) || x.banks.some((b) => b.rel.toLowerCase().replace(/\.md$/, "").endsWith(wanted))) ?? hits.find(({ x }) => plain(x.name).includes(plain(wanted)) || plain(wanted).includes(plain(x.name))) ?? null;
  }, [courses, wanted]);
  useEffect(() => {
    if (focused) setOpenTopics((o) => [...new Set([...o, shows(focused.c.t.id, focused.x)])]);
  }, [focused?.x.name, focused?.c.t.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!banks) return null;

  const current = session && all.find((q) => keyOf(q) === session.keys[session.i]);
  if (session && current) {
    const { t, topic } = placeOf(current);
    return <QuestionSession q={current} at={session.i} of={session.keys.length} title={topic} track={t} course={!only} onGo={(i) => setSession({ ...session, i })} onClose={() => setSession(null)} onOpen={onOpen} onAsk={onAsk} onSaved={reload} />;
  }

  const c = countStatuses(all);
  const count: Record<Show, number> = { all: all.length, open: c.review + c.attempted, unsolved: c.unsolved, solved: c.solved, mastered: c.mastered };
  const visible = (x: Topic) => x.questions.filter((q) => SHOW[show].has.includes(q.status)).sort((a, b) => ORDER.indexOf(levelOf(a) ?? "medium") - ORDER.indexOf(levelOf(b) ?? "medium"));
  const toggle = (key: string) => setOpenTopics((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));

  const topicRow = (t: Track, x: Topic) => {
    const key = shows(t.id, x);
    const qs = visible(x);
    if (!qs.length) return null;
    const open = openTopics.includes(key) || show !== "all";
    const mastered = x.questions.filter((q) => q.status === "mastered").length;
    return (
      <div key={key} className={`bank-topic ${open ? "open" : ""}`}>
        <div className="bank-head">
          <button className="bank-name" aria-expanded={open} onClick={() => toggle(key)} title={open ? "Close" : "See the questions"}>
            <ChevronRight size={15} />
            {x.block !== null && <span className="block-num">{x.block}</span>}
            <b>{x.name}</b>
            <small>{x.questions.length}</small>
          </button>
          <StatusBar qs={x.questions} />
          <span className="meta">
            {mastered} of {x.questions.length} mastered
          </span>
          <button className="btn small" onClick={() => void quiz([{ t, topics: [x] }], 5)} title="A quiz with questions on this topic. It starts at once">
            <Play size={12} /> Quiz me
          </button>
        </div>
        {open && (
          <div className="bank-qs">
            {qs.map((q, i) => (
              <button key={keyOf(q)} className="bank-q" onClick={() => setSession({ keys: qs.map(keyOf), i })}>
                <i className="dot" style={{ background: STATUS_COLOUR[q.status] }} />
                <Md text={firstBit(q)} />
                <span className="bank-side">
                  {levelOf(q) && <span className={`chip level ${levelOf(q)}`}>{levelOf(q)}</span>}
                  <span className="saved">{STATUS_WORD[q.status]}</span>
                  <span className="btn small">{q.status === "unsolved" ? "Answer" : q.status === "attempted" ? "Go on" : "Try again"}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bank">
      <QuizMe key={only?.id ?? "all"} track={only} courses={courses} topic={focused?.x.name ?? null} vaultPath={vaultPath} onAsk={onAsk} onStart={(from, n) => void quiz(from, n)} />
      <div className="skills-head bank-title">
        <h3>Your questions</h3>
        <div className="chips" role="group" aria-label="Show">
          {(Object.keys(SHOW) as Show[])
            .filter((k) => k === "all" || count[k])
            .map((k) => (
              <button key={k} className={`chip topic-chip ${show === k ? "on" : ""}`} aria-pressed={show === k} onClick={() => setShow(k)}>
                {SHOW[k].label} {count[k]}
              </button>
            ))}
        </div>
      </div>
      {all.length === 0 ? (
        <div className="empty bank-empty">
          <b>No questions yet.</b> Press Start above: your agent writes new ones, and every question you meet in a quiz is kept here, by topic, with how you did.
        </div>
      ) : (
        <>
          <div className="list bank-list">
            {courses.map(({ t, topics }) => {
              const rows = topics.map((x) => topicRow(t, x)).filter(Boolean);
              if (!rows.length) return null;
              if (only || courses.length === 1) return rows;
              return (
                <section key={t.id} className="bank-course">
                  <div className="bank-course-head">
                    <span className="dot" style={{ background: t.colour }} />
                    <button className="link-btn" onClick={() => onTrack?.(t.id)} title="Go to this course">
                      {t.name}
                    </button>
                  </div>
                  {rows}
                </section>
              );
            })}
          </div>
          <p className="saved">Right once is solved. Right again on a later day is mastered. Everything is saved in the course's questions folder, so Obsidian and your agent see it too.</p>
        </>
      )}
    </div>
  );
}
