import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Download, Mic, MicOff, PhoneCall, PhoneOff, Square, Volume2 } from "lucide-react";
import { api } from "../api";

/** Talk to the agent: speech becomes text on this computer (whisper.cpp, no API
 *  keys), and the agent's short spoken reply (.rhetoric/speak.md) is read aloud. */
export const SPEAK_FILE = ".rhetoric/speak.md";
type State = "idle" | "opening" | "listening" | "thinking" | "waiting" | "speaking";

const plain = (md: string) =>
  md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$([^$]+)\$/g, "$1")
    .replace(/[#*_`>|[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();

function browserVoice() {
  const s = window.speechSynthesis;
  return s && s.getVoices().length ? s : null;
}

export default function VoiceBar({ vaultPath, onSay }: { vaultPath: string; onSay: (text: string) => Promise<unknown> | void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [dl, setDl] = useState<number | null>(null);
  const [state, setState] = useState<State>("idle");
  const [level, setLevel] = useState(0);
  const [call, setCall] = useState(false);
  const [heard, setHeard] = useState("");
  const [mic, setMic] = useState(""); // the microphone in use, as the system calls it
  const [err, setErr] = useState<string | null>(null);
  const callRef = useRef(call);
  callRef.current = call;
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastSpeak = useRef<string | null>(null);

  useEffect(() => {
    api.voiceStatus().then((s) => setReady(s.ready)).catch(() => setReady(false));
    // remember what's in the reply file now, so an old reply isn't read out
    api.readText(SPEAK_FILE).then((t) => (lastSpeak.current = t)).catch(() => (lastSpeak.current = ""));
  }, []);

  const listenNow = async () => {
    setErr(null);
    setHeard("");
    setMic("");
    setLevel(0);
    setState("opening"); // "listening" arrives as an event once sound really comes in
    try {
      await api.voiceQuiet().catch(() => undefined);
      window.speechSynthesis?.cancel();
      await api.voiceStart();
    } catch (e) {
      setErr(String(e));
      setCall(false);
      setState("idle");
    }
  };

  useEffect(() => {
    const uns = [
      listen<number>("voice://level", (e) => setLevel(e.payload)),
      listen<string>("voice://state", (e) => setState(e.payload as State)),
      listen<string>("voice://mic", (e) => setMic(e.payload)),
      listen("voice://again", () => {
        setState("opening");
        setErr("The listening program stopped and was started again. Please say that once more.");
      }),
      listen<string>("voice://error", (e) => {
        setState("idle");
        if (callRef.current && /didn't hear/.test(e.payload)) void listenNow();
        else {
          setCall(false);
          setErr(e.payload);
        }
      }),
      listen<string>("voice://text", async (e) => {
        const text = e.payload.trim();
        setLevel(0);
        if (!text) {
          setState("idle");
          if (callRef.current) void listenNow();
          else setErr("I didn't catch that. Press Talk and say it again.");
          return;
        }
        setErr(null);
        setHeard(text);
        setState("waiting");
        const abs = `${vaultPath.replace(/[\\/]$/, "")}/${SPEAK_FILE}`;
        await onSay(
          `${text} [Spoken question. After answering, write what you would say out loud to ${abs}: 1 to 4 short plain sentences, no symbols, LaTeX or code. Put any working or drawing on the board, and mention it.]`,
        );
      }),
      listen<{ done?: number; total?: number; finished?: boolean; error?: string | null }>("voice://download", (e) => {
        if (e.payload.finished) {
          setDl(null);
          if (e.payload.error) setErr(e.payload.error);
          else setReady(true);
        } else if (e.payload.total) setDl(Math.round(((e.payload.done ?? 0) / e.payload.total) * 100));
      }),
    ];
    return () => uns.forEach((u) => void u.then((f) => f()));
  }, [vaultPath]); // eslint-disable-line react-hooks/exhaustive-deps

  // Read the agent's spoken reply aloud when it appears.
  useEffect(() => {
    const id = window.setInterval(async () => {
      const t = await api.readText(SPEAK_FILE).catch(() => null);
      if (t === null || lastSpeak.current === null || t === lastSpeak.current) return;
      lastSpeak.current = t;
      const say = plain(t);
      if (!say) return;
      setState("speaking");
      const done = () => {
        if (stateRef.current !== "speaking") return;
        setState("idle");
        if (callRef.current) void listenNow();
      };
      const bv = browserVoice();
      if (bv) {
        bv.cancel();
        const u = new SpeechSynthesisUtterance(say);
        u.rate = 1.02;
        u.onend = done;
        bv.speak(u);
      } else {
        try {
          await api.voiceSpeak(say);
          const poll = window.setInterval(async () => {
            if (!(await api.voiceSpeaking().catch(() => false))) {
              window.clearInterval(poll);
              done();
            }
          }, 400);
        } catch (e) {
          setErr(String(e));
          done();
        }
      }
    }, 700);
    return () => window.clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stopAll = () => {
    setCall(false);
    void api.voiceCancel().catch(() => undefined);
    void api.voiceQuiet().catch(() => undefined);
    window.speechSynthesis?.cancel();
    setState("idle");
    setLevel(0);
  };

  if (ready === false)
    return (
      <div className="voice-bar">
        <button
          className="btn small"
          disabled={dl !== null}
          onClick={() => {
            setErr(null);
            setDl(0);
            api.voiceDownload().catch((e) => {
              setDl(null);
              setErr(String(e));
            });
          }}
          title="Speech is turned into text on this computer. The model is downloaded once, about 140 MB."
        >
          <Download size={13} /> {dl === null ? "Turn on voice (140 MB download, once)" : `Downloading… ${dl}%`}
        </button>
        {err && <span className="voice-err">{err}</span>}
      </div>
    );

  const busy = state !== "idle";
  const label = { idle: "", opening: mic ? `Waking up ${mic}…` : "Opening the microphone…", listening: "Listening… pause to send", thinking: "Writing down what you said…", waiting: "Agent is answering…", speaking: "Speaking…" }[state];
  return (
    <div className={`voice-bar ${state}`}>
      {state === "listening" ? (
        <button className="btn small primary" onClick={() => void api.voiceStop()} title="Send now">
          <MicOff size={13} /> Done
        </button>
      ) : (
        <button className="btn small" onClick={() => void listenNow()} disabled={!ready || state === "opening" || state === "thinking"} title="Talk to the agent (it stops when you pause)">
          <Mic size={13} /> Talk
        </button>
      )}
      <button
        className={`btn small ${call ? "primary" : ""}`}
        onClick={() => {
          if (call) stopAll();
          else {
            setCall(true);
            if (!busy) void listenNow();
          }
        }}
        title="Hands-free: after the agent answers out loud, it listens again"
      >
        {call ? <PhoneOff size={13} /> : <PhoneCall size={13} />} {call ? "End call" : "Call"}
      </button>
      {busy && (
        <>
          {state === "listening" && (
            <span className="voice-level">
              <i style={{ transform: `scaleX(${Math.max(0.05, level)})` }} />
            </span>
          )}
          {state === "speaking" && <Volume2 size={14} className="voice-speak-icon" />}
          <span className="voice-state">{label}</span>
          {state === "listening" && mic && (
            <span className="voice-mic" title={`Using ${mic}. To use another microphone, choose it in your system's sound settings.`}>
              <Mic size={11} /> {mic}
            </span>
          )}
          {state !== "listening" && (
            <button className="icon-btn" onClick={stopAll} title="Stop">
              <Square size={12} />
            </button>
          )}
        </>
      )}
      {!busy && heard && <span className="voice-heard" title={heard}>“{heard}”</span>}
      {err && <span className="voice-err">{err}</span>}
    </div>
  );
}
