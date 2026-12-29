import { useEffect, useState } from "react";
import { Bot, Globe, NotebookText, Search, Sparkles, Timer } from "lucide-react";
import type { Track } from "../api";
import { quizGoesWide, setQuizWide } from "../questions";
import { startQuiz } from "../quizRun";
import FindQuestions from "./FindQuestions";
import { offerMock } from "./MockExam";

/** A quiz from the agent. With more than one course to choose from, the quiz is saved in the one that is picked. */
export default function QuickQuiz({ track, tracks, topic, vaultPath, onAsk }: { track?: Track; tracks: Track[]; topic?: string | null; vaultPath: string; onAsk: (p: string, t?: Track) => void }) {
  const [id, setId] = useState(tracks[0]?.id);
  const [wide, setWide] = useState<boolean | null>(null);
  const [find, setFind] = useState(false);
  useEffect(() => void quizGoesWide().then(setWide), []);
  const t = track ?? tracks.find((x) => x.id === id) ?? tracks[0];
  if (!t) return null;
  const choose = (w: boolean) => {
    setWide(w);
    setQuizWide(w);
  };
  return (
    <div className="card static add-box quick-quiz">
      <h3>
        <Sparkles size={16} /> Quick quiz from the agent
      </h3>
      <p>
        The agent writes a quiz{topic ? ` on ${topic}` : ""} that goes from easy to hard. You answer it here, one question at a time, and the agent marks every answer. What you get wrong goes to Mistakes.
      </p>
      <div className="qq-row">
        {!track && tracks.length > 1 && (
          <select className="agent-pick" value={t.id} onChange={(e) => setId(e.target.value)} title="The quiz is saved in this course" aria-label="Course">
            {tracks.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        <div className="segmented" title="Every quiz button uses this choice, also at the end of a tutorial">
          <button className={wide === false ? "on" : ""} onClick={() => choose(false)}>
            <NotebookText size={13} /> My sources
          </button>
          <button className={wide ? "on" : ""} onClick={() => choose(true)}>
            <Globe size={13} /> The internet too
          </button>
        </div>
        {[5, 10].map((n) => (
          <button key={n} className="btn small primary" onClick={() => startQuiz({ track: t, n, topic })}>
            <Bot size={13} /> {n} questions
          </button>
        ))}
        <button className="btn small" onClick={() => offerMock({ track: t })} title="A paper made from your past papers, against the clock, with your notes and the agent closed">
          <Timer size={13} /> Mock exam
        </button>
      </div>
      <p className="saved qq-note">
        {wide
          ? "The agent uses the find-questions skill: it also looks on the internet, in free textbooks and in past papers, for harder questions and for kinds you haven't seen. That takes a few minutes longer."
          : "Only what is in your course. Choose \"The internet too\" for harder questions and kinds you haven't seen."}{" "}
        <button className="linkish" onClick={() => setFind(true)}>
          <Search size={12} /> Find questions for my question banks
        </button>
      </p>
      {find && <FindQuestions track={t} vaultPath={vaultPath} topic={topic} onAsk={onAsk} onClose={() => setFind(false)} />}
    </div>
  );
}
