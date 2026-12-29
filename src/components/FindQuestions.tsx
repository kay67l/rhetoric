import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, X } from "lucide-react";
import type { Track } from "../api";
import { loadBanks } from "../banks";
import { buddySay } from "../buddy";
import { findPrompt, topicsOnPath } from "../questions";
import { topicOf } from "../shuffle";

/** Ask the agent for questions from outside the course, for the question bank. */
export default function FindQuestions({ track, vaultPath, topic: about, onAsk, onClose }: { track: Track; vaultPath: string; topic?: string | null; onAsk: (p: string, t?: Track) => void; onClose: () => void }) {
  const [topic, setTopic] = useState(about ?? "");
  const [n, setN] = useState(15);
  const [hard, setHard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => {
    let alive = true;
    void Promise.all([topicsOnPath(track), loadBanks(track)]).then(([p, b]) => alive && setKnown([...new Set([...p, ...b.filter((x) => !/\/more-[^/]*$/.test(x.rel)).map(topicOf)])]));
    return () => {
      alive = false;
    };
  }, [track]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);
  const near = useMemo(() => known.filter((k) => !topic.trim() || k.toLowerCase().includes(topic.trim().toLowerCase())).slice(0, 6), [known, topic]);
  const go = async () => {
    setBusy(true);
    onAsk(await findPrompt(vaultPath, track, { topic: topic.trim(), n, hard }), track);
    buddySay("Your agent is looking for questions. They turn up in your question banks.", "think", 9000);
    onClose();
  };
  return createPortal(
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog chapter-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (topic.trim() && !busy) void go();
        }}
      >
        <div className="history-head">
          <h2>Find more questions</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>
        <p>
          Your agent looks on the internet, in free textbooks and in past papers for {track.name}. It starts with the kinds of question you have never been asked, and adds them to your question banks without the answers.
        </p>
        <div className="field">
          <label htmlFor="find-topic">Topic</label>
          <input id="find-topic" autoFocus value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="For example: mathematical induction" />
          {near.length > 0 && !known.includes(topic) && (
            <div className="chips">
              {near.map((k) => (
                <button type="button" key={k} className="chip topic-chip" onClick={() => setTopic(k)}>
                  {k}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="field">
          <span className="fc-label">How hard</span>
          <div className="segmented">
            <button type="button" className={hard ? "" : "on"} onClick={() => setHard(false)}>
              Easy to hard
            </button>
            <button type="button" className={hard ? "on" : ""} onClick={() => setHard(true)}>
              Only hard ones
            </button>
          </div>
        </div>
        <div className="field">
          <span className="fc-label">How many</span>
          <div className="segmented">
            {[10, 15, 25].map((x) => (
              <button type="button" key={x} className={n === x ? "on" : ""} onClick={() => setN(x)}>
                {x}
              </button>
            ))}
          </div>
        </div>
        <div className="row-end">
          <button className="btn primary" disabled={!topic.trim() || busy}>
            <Bot size={15} /> Find them
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
