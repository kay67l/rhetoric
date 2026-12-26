import { useCallback, useEffect, useRef, useState } from "react";
import { Box, ChevronDown, Clapperboard, Code2, Loader2, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, Play, Share2, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { api, readJson, writeJson, type SimFile, type Track } from "../api";
import { READY, readyScript } from "../sim/ready";
import { lookNow, simPage } from "../sim/page";
import { fileNameFor } from "../share";
import { SIM_DIR, freeName, startSim, topicsFor, writeResult, type SimNews, type SimPick } from "../sims";
import { PICTURES, ReadyCard, SimCards } from "./SimCards";
import SimFrame from "./SimFrame";
import StageTabs from "./StageTabs";

export interface Building {
  topic: string;
  file: string;
  since: number;
  change: boolean;
}

interface Props {
  sims: SimFile[];
  pick: SimPick;
  building: Building | null;
  track?: Track;
  pageOpen: boolean;
  agentOpen: boolean;
  noPage: boolean;
  onNoPage: (on: boolean) => void;
  onPick: (p: SimPick) => void;
  onGiveUp: () => void;
  onAgent: () => void;
  onBoard: () => void;
  onVideo: (topic: string) => void;
  onClose: () => void;
  onToast: (m: string) => void;
}

/** The window where the agent's simulations play. */
export default function SimStage({ sims, pick, building, track, pageOpen, agentOpen, noPage, onNoPage, onPick, onGiveUp, onAgent, onBoard, onVideo, onClose, onToast }: Props) {
  const mine = sims.find((s) => s.file === pick.file);
  const ready = READY.find((r) => r.id === pick.ready);
  const [code, setCode] = useState<{ id: string; text: string } | null>(null);
  const [news, setNews] = useState<SimNews | null>(null);
  const [list, setList] = useState(false);
  const [full, setFull] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [ask, setAsk] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);

  const id = mine ? `${mine.file}@${mine.saved}` : ready ? `ready:${ready.id}` : "";
  useEffect(() => {
    let alive = true;
    setNews(null);
    setEditing(null);
    if (!id) return setCode(null);
    (mine ? api.readText(`${SIM_DIR}/${mine.file}`) : readyScript(ready!.id)).then(
      (text) => alive && setCode({ id, text }),
      (e) => alive && onToast(String((e as Error).message ?? e)),
    );
    return () => {
      alive = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const showing = useRef({ mine, id });
  showing.current = { mine, id };
  const hear = useCallback((n: SimNews) => {
    const { mine } = showing.current;
    if (n.type === "picture") {
      if (mine && n.url) void readJson<Record<string, string>>(PICTURES, {}).then((p) => writeJson(PICTURES, { ...p, [mine.file]: n.url })).then(() => window.dispatchEvent(new Event("rhetoric-sim-picture")));
      return;
    }
    setNews(n);
    if (mine && n.type !== "ready") void writeResult(mine.file, n);
  }, []);

  useEffect(() => {
    if (!full && !list) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (list) setList(false);
      else setFull(false);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [full, list]);

  const title = mine?.title ?? ready?.title ?? "";
  const build = (topic: string, page = false) => {
    if (!topic.trim()) return input.current?.focus();
    startSim({ topic, track, page });
    setAsk("");
  };
  const change = async (what: string) => {
    if (!what.trim()) return input.current?.focus();
    let file = mine;
    if (!file && ready && code) {
      // a ready-made one stays as it is: the agent changes a copy
      const name = freeName(`my-${ready.id}`, sims);
      await api.writeText(`${SIM_DIR}/${name}`, code.text);
      file = { file: name, title: ready.title, saved: Date.now() };
    }
    if (file) startSim({ topic: what, track, change: file });
    setAsk("");
  };
  const fix = () => mine && news && startSim({ topic: `it stopped with this error: ${news.line ? `line ${news.line}: ` : ""}${news.message}. Find the cause and put it right.`, track, change: mine });

  const share = async () => {
    if (!code) return;
    try {
      const where = await api.saveShared(fileNameFor(title || "Simulation"), simPage(code.text, lookNow(), title || "Simulation"));
      if (where) onToast(`Saved ${where.split(/[\\/]/).pop()}. It opens in any browser, with no internet.`);
    } catch (e) {
      onToast(String((e as Error).message ?? e));
    }
  };

  const failed = news && (news.type === "error" || news.type === "broken");
  const waiting = building && (
    <div className="sim-building">
      <Loader2 size={15} className="spin" />
      <span>
        Your agent is {building.change ? "changing" : "building"}: <b>{building.topic}</b>. It {building.change ? "runs again" : "opens here"} as soon as it is saved. <Elapsed since={building.since} />
      </span>
      <div className="spacer" />
      {!agentOpen && (
        <button className="btn small" onClick={onAgent}>
          See the agent
        </button>
      )}
      <button className="icon-btn" title="Stop waiting (the agent carries on)" onClick={onGiveUp}>
        <X size={14} />
      </button>
    </div>
  );

  return (
    <section className={`agent-board sim-stage ${full ? "full" : ""}`}>
      <div className="board-head">
        <StageTabs on="sim" onBoard={onBoard} />
        <button className={`btn small sim-list-btn ${list ? "on" : ""}`} onClick={() => setList(!list)} title="All simulations">
          <Box size={14} /> <span>{title || "All simulations"}</span> <ChevronDown size={13} />
        </button>
        <div className="spacer" />
        {code && (
          <>
            <button className={`icon-btn ${editing !== null ? "on" : ""}`} title="See the code behind it" onClick={() => setEditing(editing === null ? code.text : null)}>
              <Code2 size={15} />
            </button>
            <button className="icon-btn" title="Save it as one file that opens in any browser" onClick={() => void share()}>
              <Share2 size={15} />
            </button>
            <button className="icon-btn" title="Ask the agent for a Manim video of this" onClick={() => onVideo(title)}>
              <Clapperboard size={15} />
            </button>
          </>
        )}
        {!full && (
          <button className="icon-btn" title={noPage ? "Show my page again" : "Hide my page to make room"} onClick={() => onNoPage(!noPage)}>
            {noPage ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        )}
        <button className="icon-btn" title={full ? "Back beside the agent (Esc)" : "Whole window"} onClick={() => setFull(!full)}>
          {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button className="icon-btn" title="Close" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      {waiting}
      <div className="sim-body">
        {code && code.id === id ? (
          <SimFrame code={code.text} name={title || "Simulation"} again={code.id} onNews={hear} />
        ) : (
          !id && <Start track={track} pageOpen={pageOpen} building={!!building} onBuild={build} onReady={(r) => onPick({ ready: r })} sims={sims} onMine={(file) => onPick({ file })} />
        )}
        {editing !== null && code && (
          <CodeBox
            text={editing}
            own={!!mine}
            onClose={() => setEditing(null)}
            onRun={async (text) => {
              const file = mine?.file ?? freeName(`my-${ready!.id}`, sims);
              await api.writeText(`${SIM_DIR}/${file}`, text);
              onToast(mine ? "Saved. It runs again in a moment." : "Saved as your own copy.");
            }}
          />
        )}
        {list && (
          <div className="sim-list" onMouseLeave={() => setSure(null)}>
            <button className="cp-item" onClick={() => (onPick({}), setList(false))}>
              <Sparkles size={14} /> <span>Something new…</span>
            </button>
            {sims.length > 0 && <div className="cp-topic">Made by your agent</div>}
            {sims.map((s) => (
              <div key={s.file} className={`cp-item ${s.file === pick.file ? "on" : ""}`} onClick={() => (onPick({ file: s.file }), setList(false))}>
                <Box size={13} /> <span>{s.title}</span>
                <small>{new Date(s.saved).toLocaleDateString()}</small>
                <button
                  className={`icon-btn ${sure === s.file ? "danger-icon" : ""}`}
                  title={sure === s.file ? "Click again to delete" : "Delete"}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (sure !== s.file) return setSure(s.file);
                    void api.deleteSim(s.file);
                    if (s.file === pick.file) onPick({});
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {[...new Set(READY.map((r) => r.subject))].map((sub) => (
              <div key={sub}>
                <div className="cp-topic">Ready to play: {sub.toLowerCase().replace("ai", "AI")}</div>
                {READY.filter((r) => r.subject === sub).map((r) => (
                  <button key={r.id} className={`cp-item ${r.id === pick.ready ? "on" : ""}`} onClick={() => (onPick({ ready: r.id }), setList(false))}>
                    <Play size={13} /> <span>{r.title}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {failed && mine && !building && (
        <div className="sim-wrong">
          <span>{news.type === "broken" ? news.message : "Your agent can read what went wrong and put it right."}</span>
          {news.type === "error" && (
            <button className="btn small primary" onClick={fix}>
              <Wand2 size={13} /> Ask the agent to fix it
            </button>
          )}
        </div>
      )}
      {id && (
        <form
          className="sim-ask"
          onSubmit={(e) => {
            e.preventDefault();
            void change(ask);
          }}
        >
          <textarea
            ref={input}
            rows={1}
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void change(ask);
              }
            }}
            placeholder='Change it ("add air drag") or ask for another topic'
          />
          <button className="btn small primary" type="submit" title="The agent changes this simulation">
            <Wand2 size={13} /> Change this one
          </button>
          <button className="btn small" type="button" onClick={() => build(ask)} title="The agent builds a new simulation">
            <Sparkles size={13} /> New one
          </button>
        </form>
      )}
    </section>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const s = Math.max(0, Math.round((now - since) / 1000));
  return (
    <span className="saved">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
      {s > 180 ? " Look at the agent: it may be waiting for your answer." : ""}
    </span>
  );
}

/** Nothing is playing yet. */
function Start({ track, pageOpen, building, sims, onBuild, onReady, onMine }: { track?: Track; pageOpen: boolean; building: boolean; sims: SimFile[]; onBuild: (topic: string, page?: boolean) => void; onReady: (id: string) => void; onMine: (file: string) => void }) {
  const [topic, setTopic] = useState("");
  return (
    <div className="sim-start">
      {!building && (
        <>
          <h2>What do you want to see happen?</h2>
          <p>Name any topic. Your agent builds it as a live 3D simulation with sliders, numbers and steps that say why. If the topic is flat, it is drawn in 2D.</p>
          <form
            className="sim-ask big"
            onSubmit={(e) => {
              e.preventDefault();
              onBuild(topic);
            }}
          >
            <input autoFocus value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="A matrix times a vector" />
            <button className="btn primary" type="submit" disabled={!topic.trim()}>
              <Sparkles size={15} /> Build it
            </button>
          </form>
          <div className="chips">
            {pageOpen && (
              <button className="fchip on" onClick={() => onBuild("the main idea on the page I have open", true)}>
                What I'm reading now
              </button>
            )}
            {topicsFor(track).map((t) => (
              <button key={t} className="fchip" onClick={() => onBuild(t)}>
                {t}
              </button>
            ))}
          </div>
        </>
      )}
      {building && <p>While you wait, play with one of these.</p>}
      {sims.length > 0 && (
        <>
          <h3>Made by your agent</h3>
          <SimCards sims={sims.slice(0, 6)} onMine={onMine} />
        </>
      )}
      <h3>Ready to play</h3>
      <div className="sim-cards">
        {READY.map((r) => (
          <ReadyCard key={r.id} id={r.id} onOpen={() => onReady(r.id)} />
        ))}
      </div>
    </div>
  );
}

function CodeBox({ text, own, onRun, onClose }: { text: string; own: boolean; onRun: (text: string) => Promise<void>; onClose: () => void }) {
  const [t, setT] = useState(text);
  return (
    <div className="sim-code">
      <textarea spellCheck={false} value={t} onChange={(e) => setT(e.target.value)} />
      <div className="row-end">
        <span className="saved">{own ? "Change anything and run it." : "Change anything: it is saved as your own copy."}</span>
        <div className="spacer" />
        <button className="btn small" onClick={onClose}>
          Close
        </button>
        <button className="btn small primary" disabled={t === text} onClick={() => void onRun(t)}>
          <Play size={13} /> Run it
        </button>
      </div>
    </div>
  );
}
