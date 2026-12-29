import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, Check, FileText, Layers2, Pencil, Trash2, Wrench, X } from "lucide-react";
import type { Card, Track } from "../api";
import { MOST, askMeAbout, deleteCard, upgradeByAgent, upgradeByHand, type Repair } from "../cardCare";
import Md from "./Md";

const fileName = (rel: string) => rel.split("/").pop()!.replace(/\.md$/i, "").replace(/[-_]+/g, " ");
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Cards known by heart become one question about how they hang together. */
export function HarderQuestion({ groups, trackOf, onAsk, onClose, onDone }: { groups: Card[][]; trackOf: (c: Card) => Track | undefined; onAsk: (prompt: string, track?: Track) => void; onClose: () => void; onDone: (byAgent: boolean) => void }) {
  const [g, setG] = useState(0);
  const cards = groups[g];
  const [picked, setPicked] = useState<string[]>(() => cards.slice(0, 4).map((c) => c.id));
  const [mine, setMine] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = cards.filter((c) => picked.includes(c.id));
  const enough = chosen.length >= 2 && chosen.length <= MOST;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  const run = async (f: () => Promise<void>, byAgent: boolean) => {
    setBusy(true);
    setError("");
    try {
      await f();
      onDone(byAgent);
    } catch (e) {
      setError(String((e as Error).message ?? e));
      setBusy(false);
    }
  };

  return createPortal(
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog harder"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!enough || busy) return;
          if (mine) question.trim() && answer.trim() && void run(() => upgradeByHand(trackOf(chosen[0]), chosen, question, answer), false);
          else void run(async () => onAsk(await upgradeByAgent(trackOf(chosen[0]), chosen), trackOf(chosen[0])), true);
        }}
      >
        <div className="history-head">
          <h2>One harder question</h2>
          <button type="button" className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>
        <p>You know these by heart, so they teach you little now. Choose the ones that belong together: one question about how they affect each other takes their place. If you miss it, they come back.</p>
        {groups.length > 1 && (
          <label className="harder-from">
            From
            <select
              value={g}
              onChange={(e) => {
                setG(Number(e.target.value));
                setPicked(groups[Number(e.target.value)].slice(0, 4).map((c) => c.id));
              }}
            >
              {groups.map((x, i) => (
                <option key={x[0].rel} value={i}>
                  {fileName(x[0].rel)} ({x.length})
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="harder-cards">
          {cards.map((c) => {
            const on = picked.includes(c.id);
            return (
              <label key={c.id} className="chapter-pick">
                <input type="checkbox" checked={on} disabled={!on && chosen.length >= MOST} onChange={() => setPicked(on ? picked.filter((x) => x !== c.id) : [...picked, c.id])} />
                <Md text={c.question} />
              </label>
            );
          })}
        </div>
        {mine && (
          <>
            <div className="field">
              <label htmlFor="harder-q">Your question</label>
              <textarea id="harder-q" rows={2} autoFocus value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What happens to … when … changes? Why does … need …? When would you use … and not …?" />
            </div>
            <div className="field">
              <label htmlFor="harder-a">The answer, with every fact from the cards above</label>
              <textarea id="harder-a" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} />
            </div>
          </>
        )}
        {error && <div className="error">{error}</div>}
        <div className="row-end">
          {!enough && <span className="saved harder-few">Choose two to {MOST === 5 ? "five" : MOST}.</span>}
          <button type="button" className="btn" onClick={() => setMine(!mine)}>
            {mine ? <Bot size={15} /> : <Pencil size={14} />} {mine ? "Let my agent write it" : "Write it myself"}
          </button>
          <button className="btn primary" key={String(mine)} autoFocus={!mine} disabled={!enough || busy || (mine && (!question.trim() || !answer.trim()))}>
            {mine ? <Check size={15} /> : <Bot size={15} />} {mine ? "Keep it" : "Ask my agent"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/** What was worked out about a card, shown with its answer. */
export function MyLink({ r }: { r?: Repair }) {
  if (!r || !(r.like || r.links || r.own)) return null;
  return (
    <div className="my-link">
      <span className="fc-label">What you worked out</span>
      {r.like && (
        <div>
          <b>Like</b> <Md text={r.like} />
        </div>
      )}
      {r.links && (
        <div>
          <b>Belongs with</b> <Md text={r.links} />
        </div>
      )}
      {r.own && (
        <div>
          <b>In short</b> <Md text={r.own} />
        </div>
      )}
    </div>
  );
}

/** Missed three times in a row: another turn won't help, some minutes with the idea do. */
export function RepairCard({ card, before, track, onAsk, onOpen, onKeep, onLater, onGone }: { card: Card; before?: Repair; track?: Track; onAsk: (prompt: string, track?: Track) => void; onOpen: (rel: string) => void; onKeep: (r: Omit<Repair, "day" | "times">) => void; onLater: () => void; onGone: () => void }) {
  const again = !!before?.times;
  const [like, setLike] = useState(before?.like ?? "");
  const [links, setLinks] = useState(before?.links ?? "");
  const [own, setOwn] = useState(before?.own ?? "");
  const [drop, setDrop] = useState(false);
  const [error, setError] = useState("");
  const [gone, setGone] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const t = window.setInterval(() => setGone(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, []);
  const parts: [string, string, string, (s: string) => void][] = [
    ["What is it like?", "Something you know well that works the same way. And where is it different?", like, setLike],
    ["What does it belong with?", "What comes before it, what follows from it, what would go wrong without it?", links, setLinks],
    ["Say it in your own words", "As you would to a friend who missed the class", own, setOwn],
  ];
  return (
    <div className="repair">
      <div className="repair-head">
        <Wrench size={18} />
        <div>
          <h2>{again ? "This one still doesn't stick" : "Stop and repair this card"}</h2>
          <p>{again ? "You worked on it before, so the gap may lie underneath it. Go back to the pages it comes from, or let your agent find what is missing, and then try the three lines again." : "You missed it three times in a row, and a fourth turn won't change that. Give the idea five to ten minutes instead: tie it to things you already know."}</p>
        </div>
        <span className="repair-clock" title="Five to ten minutes is enough">
          {clock(gone)}
        </span>
      </div>
      <div className="repair-card">
        <Md text={card.question} />
        <div className="fc-sep" />
        <Md text={card.answer} />
      </div>
      <div className="repair-help">
        <button className={`btn small ${again ? "primary" : ""}`} onClick={() => onAsk(askMeAbout(card, again), track)} title={again ? "It looks for what lies underneath, and teaches you that" : "It asks you questions that lead to the link. It doesn't explain it for you"}>
          <Bot size={14} /> {again ? "Find what is missing underneath" : "Let my agent ask me about it"}
        </button>
        <button className="btn small ghost" onClick={() => onOpen(card.rel)}>
          <FileText size={14} /> See where it comes from
        </button>
      </div>
      {parts.map(([label, hint, value, set], i) => (
        <div className="field" key={label}>
          <label htmlFor={`repair-${i}`}>{label}</label>
          <textarea id={`repair-${i}`} rows={2} autoFocus={i === 0} value={value} placeholder={hint} onChange={(e) => set(e.target.value)} />
        </div>
      ))}
      {error && <div className="error">{error}</div>}
      <div className="repair-end">
        {drop ? (
          <>
            <span className="saved">It is taken out of {card.rel.split("/").pop()}. The file's history can bring it back.</span>
            <button
              className="btn small danger"
              onClick={() =>
                void deleteCard(card).then(
                  (ok) => (ok ? onGone() : setError("The card isn't on that line any more. Open the file to take it out.")),
                  (e) => setError(String(e)),
                )
              }
            >
              <Trash2 size={13} /> Delete it
            </button>
            <button className="btn small ghost" onClick={() => setDrop(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button className="btn small ghost" onClick={() => setDrop(true)}>
            I don't need this card
          </button>
        )}
        <span className="spacer" />
        <button className="btn" onClick={onLater}>
          Later
        </button>
        <button className="btn primary" disabled={!like.trim() && !links.trim() && !own.trim()} onClick={() => onKeep({ like, links, own })} title="You see it with the answer from now on, and the card comes back tomorrow">
          <Check size={15} /> Keep it with the card
        </button>
      </div>
    </div>
  );
}

/** What the pack needs, above the list of cards: one line for each. */
export function CareRows({ stuck, easy, writing, onRepair, onHarder }: { stuck: Card[]; easy: number; writing: number; onRepair: () => void; onHarder: () => void }) {
  if (!stuck.length && !easy && !writing) return null;
  return (
    <div className="care-rows">
      {stuck.length > 0 && (
        <div className="care-row">
          <Wrench size={17} />
          <span>
            <b>{stuck.length === 1 ? "1 card doesn't stick" : `${stuck.length} cards don't stick`}</b>
            <small>Missed three times in a row. Five minutes on the idea helps more than another turn.</small>
          </span>
          <button className="btn small primary" onClick={onRepair}>
            Repair {stuck.length > 1 ? "them" : "it"}
          </button>
        </div>
      )}
      {(easy > 0 || writing > 0) && (
        <div className="care-row">
          <Layers2 size={17} />
          <span>
            <b>{writing ? "Your agent is writing a harder question" : `${easy} cards are easy for you now`}</b>
            <small>{writing ? "The cards it stands for rest as soon as it is there." : "Right three times in a row. Put a few together into one harder question."}</small>
          </span>
          {easy > 0 && (
            <button className={`btn small ${stuck.length || writing ? "" : "primary"}`} onClick={onHarder}>
              Make it harder
            </button>
          )}
        </div>
      )}
    </div>
  );
}
