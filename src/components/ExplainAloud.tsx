import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { listen } from "@tauri-apps/api/event";
import { Bot, Download, Keyboard, Mic, Square, X } from "lucide-react";
import { api, type Track } from "../api";
import { saveExplanation, type Studied } from "../chapter";
import { pagesForAgent } from "./ChapterDone";
import { SPEAK_FILE } from "./VoiceBar";

type Stage = "start" | "opening" | "talking" | "writing" | "check";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Say everything you know about a topic without looking. The agent compares it
 *  with the book and says what was left out. */
export default function ExplainAloud({ studied, onAsk, onOpen, onClose }: { studied: Studied; onAsk: (prompt: string, track?: Track) => void; onOpen: (rel: string) => void; onClose: () => void }) {
  const [topic, setTopic] = useState(studied.title);
  const [stage, setStage] = useState<Stage>("start");
  const [said, setSaid] = useState("");
  const [level, setLevel] = useState(0);
  const [mic, setMic] = useState("");
  const [secs, setSecs] = useState(0);
  const [ready, setReady] = useState<boolean | null>(null);
  const [dl, setDl] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef(stage);
  live.current = stage;

  useEffect(() => {
    api.voiceStatus().then((s) => setReady(s.ready)).catch(() => setReady(false));
    const add = (t: string) => setSaid((s) => `${s}${s && !/\s$/.test(s) ? " " : ""}${t.trim()}`);
    const uns = [
      listen<number>("explain://level", (e) => setLevel(e.payload)),
      listen<string>("explain://mic", (e) => setMic(e.payload)),
      listen<string>("explain://state", (e) => setStage(e.payload === "listening" ? "talking" : "writing")),
      listen<string>("explain://part", (e) => add(e.payload)),
      listen("explain://text", () => setStage("check")), // the parts already have it all
      listen("explain://again", () => setNote("The listening program stopped and was started again. Your words so far are kept; the last sentence may be missing.")),
      listen<string>("explain://error", (e) => {
        setNote(e.payload);
        setStage((s) => (s === "start" ? s : "check"));
      }),
      listen<{ done?: number; total?: number; finished?: boolean; error?: string | null }>("voice://download", (e) => {
        if (e.payload.finished) {
          setDl(null);
          if (e.payload.error) setNote(e.payload.error);
          else setReady(true);
        } else if (e.payload.total) setDl(Math.round(((e.payload.done ?? 0) / e.payload.total) * 100));
      }),
    ];
    return () => {
      uns.forEach((u) => void u.then((f) => f()));
      if (["opening", "talking", "writing"].includes(live.current)) void api.voiceCancel().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (stage !== "talking") return;
    const id = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [stage]);
  useEffect(() => {
    box.current?.scrollTo(0, box.current.scrollHeight);
  }, [said]);

  const talk = async () => {
    setNote(null);
    setMic("");
    setLevel(0);
    setStage("opening");
    try {
      await api.voiceQuiet().catch(() => undefined);
      await api.voiceStart(true);
    } catch (e) {
      setNote(String(e));
      setStage(said ? "check" : "start");
    }
  };

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const s = { ...studied, title: topic.trim() };
      const { rel, prompt } = await saveExplanation(s, said, await pagesForAgent(s), SPEAK_FILE);
      onClose();
      onOpen(rel); // the agent's answer appears there
      onAsk(prompt, s.track);
    } catch (e) {
      setNote(String((e as Error).message ?? e));
      setBusy(false);
    }
  };

  const recording = stage === "opening" || stage === "talking" || stage === "writing";
  const words = said.trim() ? said.trim().split(/\s+/).length : 0;

  return createPortal(
    <div className="overlay">
      <div className="dialog explain-dialog" role="dialog" aria-label="Explain it aloud">
        <div className="history-head">
          <h2>{stage === "start" ? "Explain it aloud" : topic || "Explain it aloud"}</h2>
          <button className="icon-btn" onClick={onClose} title={words ? "Close and throw away what I said" : "Close"}>
            <X size={17} />
          </button>
        </div>

        {stage === "start" && (
          <>
            <p>Close the book. Say everything you know about the topic, as if to a friend who has never heard of it: what it is, why it works, and one example. Then your agent tells you what you left out.</p>
            <div className="field">
              <label htmlFor="explain-topic">Topic</label>
              <input id="explain-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="For example: Kirchhoff's laws" autoFocus={!topic} />
            </div>
            <div className="row-end">
              <button className="btn" disabled={!topic.trim()} onClick={() => setStage("check")}>
                <Keyboard size={15} /> Type it instead
              </button>
              {ready === false ? (
                <button
                  className="btn primary"
                  disabled={dl !== null}
                  title="Speech is turned into text on this computer. The model is downloaded once, about 140 MB."
                  onClick={() => {
                    setNote(null);
                    setDl(0);
                    api.voiceDownload().catch((e) => {
                      setDl(null);
                      setNote(String((e as Error).message ?? e));
                    });
                  }}
                >
                  <Download size={15} /> {dl === null ? "Turn on voice (140 MB, once)" : `Downloading… ${dl}%`}
                </button>
              ) : (
                <button className="btn primary" disabled={!topic.trim() || ready === null} onClick={() => void talk()}>
                  <Mic size={15} /> Start talking
                </button>
              )}
            </div>
          </>
        )}

        {recording && (
          <>
            <div className="explain-live">
              <span className={`explain-dot ${stage}`} style={{ ["--level" as string]: stage === "talking" ? level : 0 }}>
                <Mic size={22} />
              </span>
              <div>
                <b>{stage === "opening" ? (mic ? `Waking up ${mic}…` : "Opening the microphone…") : stage === "talking" ? "I'm listening" : "Writing down the last part…"}</b>
                <small>{stage === "talking" ? `${clock(secs)}${mic ? ` · ${mic}` : ""} · take your time, pauses are fine` : stage === "opening" ? "Wait a moment before you start" : "This takes a few seconds"}</small>
              </div>
            </div>
            <div className="explain-said" ref={box}>
              {said || <span className="saved">Your words appear here a few seconds after you say them.</span>}
            </div>
            <div className="row-end">
              <button className="btn primary" disabled={stage !== "talking"} onClick={() => { setStage("writing"); void api.voiceStop(); }}>
                <Square size={13} /> I'm done
              </button>
            </div>
          </>
        )}

        {stage === "check" && (
          <>
            <p>{words ? "Read it once. Fix a word that was heard wrong, but don't add what you forgot." : "Write everything you know about it, without looking it up."}</p>
            <textarea className="explain-text" rows={12} value={said} onChange={(e) => setSaid(e.target.value)} aria-label="What I said" autoFocus={!words} />
            <div className="row-end">
              <small className="history-note">
                {words} {words === 1 ? "word" : "words"}
              </small>
              {ready && (
                <button className="btn" disabled={busy} onClick={() => void talk()}>
                  <Mic size={15} /> {words ? "Go on talking" : "Say it instead"}
                </button>
              )}
              <button className="btn primary" disabled={busy || words < 5} onClick={() => void send()}>
                <Bot size={15} /> {busy ? "Getting the pages…" : "What did I leave out?"}
              </button>
            </div>
          </>
        )}
        {note && <div className="error">{note}</div>}
      </div>
    </div>,
    document.body,
  );
}
