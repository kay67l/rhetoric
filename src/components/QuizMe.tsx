import { useEffect, useState } from "react";
import { BookMarked, Bot, Globe, Library, ListChecks, Play, Search, Timer } from "lucide-react";
import type { Track } from "../api";
import type { Topic } from "../bankStore";
import { quizGoesWide, setQuizWide, topicsOnPath } from "../questions";
import { closeQuiz, hasAnswer, startQuiz, useQuizRun } from "../quizRun";
import FindQuestions from "./FindQuestions";
import { offerMock } from "./MockExam";

export interface CourseTopics {
  t: Track;
  topics: Topic[];
}
interface Props {
  /** One course; without it, all of these courses. */
  track?: Track;
  courses: CourseTopics[];
  topic?: string | null;
  vaultPath: string;
  onAsk: (p: string, t?: Track) => void;
  /** Start a quiz with questions from the bank. */
  onStart: (from: CourseTopics[], n: number) => void;
}

/** One place to start a quiz: questions from the bank at once, or new ones from the agent. */
export default function QuizMe({ track, courses, topic, vaultPath, onAsk, onStart }: Props) {
  const [source, setSource] = useState<"bank" | "new" | null>(null); // null = not chosen yet
  const [course, setCourse] = useState("");
  const [about, setAbout] = useState(topic ?? "");
  const [n, setN] = useState(5);
  const [wide, setWide] = useState(false);
  const [path, setPath] = useState<string[]>([]);
  const [finding, setFinding] = useState(false);
  const [sure, setSure] = useState(false);
  const run = useQuizRun();
  useEffect(() => void quizGoesWide().then(setWide), []);
  useEffect(() => setAbout(topic ?? ""), [topic]);

  const inBank = courses.reduce((s, c) => s + c.topics.reduce((x, t) => x + t.questions.length, 0), 0);
  const from = source ?? (inBank ? "bank" : "new");
  const one = track ?? courses.find((c) => c.t.id === course)?.t ?? (courses.length === 1 ? courses[0].t : undefined);
  const t = one ?? (from === "new" ? courses[0]?.t : undefined);
  useEffect(() => {
    let alive = true;
    setPath([]);
    if (t) void topicsOnPath(t).then((p) => alive && setPath(p));
    return () => {
      alive = false;
    };
  }, [t?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = courses.filter((c) => !t || c.t.id === t.id);
  const topics = here.flatMap((c) => c.topics);
  const names = from === "bank" ? topics.map((x) => x.name) : [...new Set([...topics.map((x) => x.name), ...path])];
  const known = names.find((x) => x.toLowerCase() === about.toLowerCase());
  const chosen = here.map((c) => ({ ...c, topics: known ? c.topics.filter((x) => x.name === known) : c.topics })).filter((c) => c.topics.length);
  const there = chosen.reduce((s, c) => s + c.topics.reduce((x, y) => x + y.questions.length, 0), 0);
  const size = from === "bank" ? Math.min(n, there) : n;
  const choose = (w: boolean) => (setWide(w), setQuizWide(w));
  const open = !!run && run.stage === "answering" && !run.mock && run.asked.some((q) => hasAnswer(run, q.name));

  const go = () => {
    if (open && !sure) return setSure(true);
    setSure(false);
    if (open) closeQuiz(); // its answers go into its file
    if (from === "bank") onStart(chosen, n);
    else startQuiz({ track: t, n, topic: known ?? (about || null) });
  };
  if (!courses.length) return null;
  return (
    <div className="card static add-box quiz-me">
      <h3>
        <ListChecks size={16} /> Quiz me
      </h3>
      <div className="qq-row">
        <div className="segmented" role="group" aria-label="Which questions">
          <button className={from === "bank" ? "on" : ""} disabled={!inBank} onClick={() => setSource("bank")} title={inBank ? "Questions that are here already. The quiz starts at once" : "There is nothing in your question bank yet"}>
            <Library size={13} /> From my bank
          </button>
          <button className={from === "new" ? "on" : ""} onClick={() => setSource("new")} title="Your agent writes new questions. They go into your bank too">
            <Bot size={13} /> New questions
          </button>
        </div>
        {!track && courses.length > 1 && (
          <select className="agent-pick" aria-label="Course" value={t?.id ?? ""} onChange={(e) => (setCourse(e.target.value), setAbout(""))}>
            {from === "bank" && <option value="">All courses</option>}
            {courses.map((c) => (
              <option key={c.t.id} value={c.t.id} disabled={from === "bank" && !c.topics.length}>
                {c.t.name}
              </option>
            ))}
          </select>
        )}
        {(t || from === "bank") && names.length > 1 && (track || t) && (
          <select className="agent-pick" aria-label="Topic" value={known ?? ""} onChange={(e) => setAbout(e.target.value)}>
            <option value="">All topics</option>
            {names.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        )}
        <div className="segmented" role="group" aria-label="How many questions">
          {[5, 10, 20].map((x) => (
            <button key={x} className={n === x ? "on" : ""} onClick={() => setN(x)}>
              {x}
            </button>
          ))}
        </div>
        <button className="btn small primary" disabled={!size} onClick={go}>
          <Play size={13} /> Start{size && size < n ? ` with ${size}` : ""}
        </button>
        <span className="spacer" />
        <button className="btn small ghost" onClick={() => offerMock({ track: t ?? courses[0].t })} title="A paper made from your past papers, against the clock, with your notes and the agent closed">
          <Timer size={13} /> Mock exam
        </button>
      </div>
      {from === "new" && (
        <div className="qq-row">
          <div className="segmented" role="group" aria-label="Where new questions come from">
            <button className={wide ? "" : "on"} onClick={() => choose(false)} title="Only my notes, books and past papers in this course">
              <BookMarked size={13} /> My sources
            </button>
            <button className={wide ? "on" : ""} onClick={() => choose(true)} title="Also free textbooks, past papers and pages on the internet">
              <Globe size={13} /> The internet too
            </button>
          </div>
        </div>
      )}
      {sure && (
        <p className="qq-sure">
          You have a quiz open with answers in it. Press Start again to begin this one: your answers stay in the old quiz, and you can finish it later from Past quizzes.
        </p>
      )}
      <p className="saved qq-note">
        {from === "bank"
          ? "Starts at once, with what needs work first, from easy to hard. Your agent marks it. What you miss goes back into the bank to try again."
          : wide
            ? "Your agent uses the find-questions skill: it also looks on the internet, in free textbooks and in past papers, for harder questions and for kinds you haven't seen. That takes a few minutes. The questions stay in your bank."
            : "Your agent writes them from your notes, books and past papers, from easy to hard. The questions stay in your bank."}
        {t && (
          <>
            {" "}
            <button className="linkish" onClick={() => setFinding(true)} title="No quiz: your agent collects questions that you practise whenever you like">
              <Search size={12} /> Add questions without a quiz
            </button>
          </>
        )}
      </p>
      {finding && t && <FindQuestions track={t} vaultPath={vaultPath} topic={known ?? topic} onAsk={onAsk} onClose={() => setFinding(false)} />}
    </div>
  );
}
