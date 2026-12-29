import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookMarked, Bot, Check, ChevronDown, Layers, ListOrdered, Lightbulb, Plus, Scale, Shapes, Waypoints, X, type LucideIcon } from "lucide-react";
import type { Track } from "../api";
import { buddySay } from "../buddy";
import { addCard } from "../cardCare";
import { offerCheck, sourceOf, type Studied } from "../chapter";
import { addToMap } from "../maps";
import { startQuiz } from "../quizRun";
import { KINDS, KIND_IDS, MORE, PASSES, beginReading, checkSorting, endReading, ideasOf, patchReading, studiedOf, type Item, type Kind, type Reading } from "../reading";
import { pagesForAgent } from "./ChapterDone";

const ICON: Record<Kind, LucideIcon> = { do: ListOrdered, like: Scale, idea: Lightbulb, proof: BookMarked, detail: Layers };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Before the first pass: which pages, and what is coming. */
export function StartPasses({ studied, onClose, onGo }: { studied: Studied; onClose: () => void; onGo: (page: number) => void }) {
  const [title, setTitle] = useState(studied.title);
  const [from, setFrom] = useState(studied.from ?? 1);
  const [to, setTo] = useState(studied.to ?? 1);
  const pages = studied.pages ?? to;
  const good = !!title.trim() && from >= 1 && to >= from && to <= pages;
  return (
    <form
      className="guess-card reading"
      onSubmit={(e) => {
        e.preventDefault();
        if (!good) return;
        void beginReading({ ...studied, title: title.trim(), from, to }, 0).then(() => {
          onClose();
          onGo(from);
        });
      }}
    >
      <div className="guess-head">
        <b>Read in passes</b>
        <span className="saved" />
        <button type="button" className="icon-btn" onClick={onClose} title="Close">
          <X size={16} />
        </button>
      </div>
      <p>Four easy rounds in place of one long one. Each makes the next easier, and you can stop after any of them.</p>
      <ol className="pass-list">
        {PASSES.map((p) => (
          <li key={p.name}>
            <b>{p.name}</b>
            <small>about {p.minutes} minutes</small>
          </li>
        ))}
      </ol>
      <div className="field">
        <label htmlFor="pass-title">Chapter or topic</label>
        <input id="pass-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Limits" autoFocus={!title} />
      </div>
      <div className="chapter-pages">
        Pages
        <input type="number" aria-label="First page" min={1} max={pages} value={from} onChange={(e) => setFrom(Number(e.target.value))} />
        to
        <input type="number" aria-label="Last page" min={1} max={pages} value={to} onChange={(e) => setTo(Number(e.target.value))} />
        <span className="saved">of {pages}</span>
      </div>
      <div className="row-end">
        <button className="btn primary" disabled={!good} autoFocus={!!title}>
          Just skim it <ArrowRight size={15} />
        </button>
      </div>
    </form>
  );
}

/** One thing that was met, and what to do with it. */
function Row({ i, r, track, onChange, onAgain, onGo }: { i: Item; r: Reading; track?: Track; onChange: (p: Partial<Item>) => void; onAgain: () => void; onGo: (page: number) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [a, setA] = useState(i.text);
  const Icon = ICON[i.kind];
  const studied = studiedOf(r, track);
  const act: Record<Kind, [string, string, () => void]> = {
    do: [
      "Practise it",
      "Your agent writes three short problems where you have to do it",
      () => {
        onChange({ done: true });
        startQuiz({ track, n: 3, topic: i.text, from: `on how to do this: "${i.text}", as ${sourceOf(studied)} shows it (page ${i.page}). Every question is a problem to work out, an easy one first and then harder. Don't ask for definitions` });
      },
    ],
    like: ["Test it", "Three lines: the same, different, and where it stops working", () => setOpen(!open)],
    idea: [
      "Onto my map",
      `Your map of ${r.title}. You decide where it goes and what it joins`,
      () => {
        onChange({ done: true });
        void addToMap(studied, [i.text]).then(() => buddySay(`It is on your map of ${r.title}. Join it to the others when you are done reading.`, "happy"));
      },
    ],
    proof: ["Make a card", "It comes back on the right days", () => setOpen(!open)],
    detail: ["Make a card", "It comes back on the right days", () => setOpen(!open)],
  };
  const [label, help, run] = act[i.kind];
  return (
    <li className={i.done ? "done" : ""}>
      <button className={`kind k-${i.kind}`} onClick={onAgain} title={`${KINDS[i.kind].name}. Click to sort it again`}>
        <Icon size={14} />
      </button>
      <div className="sorted-text">
        {i.text}{" "}
        <button className="linkish" onClick={() => onGo(i.page)}>
          p. {i.page}
        </button>
        {!open && i.more?.some(Boolean) && <small>{MORE.map((m, n) => i.more?.[n] && `${m}: ${i.more[n]}`).filter(Boolean).join(". ")}</small>}
        {open && i.kind === "like" && (
          <form
            className="sorted-more"
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              onChange({ done: !!i.more?.every((x) => x.trim()) });
            }}
          >
            {MORE.map((m, n) => (
              <input key={m} autoFocus={n === 0} placeholder={n === 0 ? "How are they the same?" : n === 1 ? "How are they different?" : "Where does it stop working?"} aria-label={m} value={i.more?.[n] ?? ""} onChange={(e) => onChange({ more: MORE.map((_, k) => (k === n ? e.target.value : (i.more?.[k] ?? ""))) })} />
            ))}
            <button className="btn small primary">
              <Check size={13} /> Keep
            </button>
          </form>
        )}
        {open && i.kind !== "like" && (
          <form
            className="sorted-more"
            onSubmit={(e) => {
              e.preventDefault();
              if (!q.trim() || !a.trim()) return;
              void addCard(track, r.title, q, `${a.trim()} (page ${i.page})`).then(() => {
                setOpen(false);
                onChange({ done: true });
              });
            }}
          >
            <input autoFocus placeholder="The question on the card" value={q} onChange={(e) => setQ(e.target.value)} />
            <input placeholder="The answer" value={a} onChange={(e) => setA(e.target.value)} />
            <button className="btn small primary" disabled={!q.trim() || !a.trim()}>
              <Plus size={13} /> Add the card
            </button>
          </form>
        )}
      </div>
      {i.done ? (
        <button className="icon-btn" title="Done. Click to open it again" onClick={() => onChange({ done: false })}>
          <Check size={15} color="var(--good)" />
        </button>
      ) : (
        <button className="btn small" title={help} onClick={run}>
          {label}
        </button>
      )}
    </li>
  );
}

/** What did you just read, and what do you do with it? */
function Sorter({ r, page, track, onGo }: { r: Reading; page: number; track?: Track; onGo: (page: number) => void }) {
  const [text, setText] = useState("");
  const [over, setOver] = useState<Kind | null>(null);
  const typed = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const set = (items: Item[]) => patchReading(r.book, { items }, track);

  // Words marked in the book come into the line, unless something is being typed there.
  useEffect(() => {
    let t = 0;
    const f = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const s = window.getSelection();
        const at = s?.anchorNode instanceof Element ? s.anchorNode : s?.anchorNode?.parentElement;
        if (!s || s.isCollapsed || typed.current || !at?.closest(".pdf-pages")) return;
        const words = s.toString().replace(/\s+/g, " ").trim();
        if (words) setText(words.length > 160 ? `${words.slice(0, 157).trimEnd()}…` : words);
      }, 250);
    };
    document.addEventListener("selectionchange", f);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("selectionchange", f);
    };
  }, []);

  const add = (kind: Kind) => {
    if (!text.trim()) return input.current?.focus();
    set([{ id: Math.random().toString(36).slice(2), kind, text: text.trim(), page }, ...r.items]);
    setText("");
    typed.current = false;
    setOver(null);
    window.getSelection()?.removeAllRanges();
    input.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="sorter">
        <input
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            typed.current = !!e.target.value;
          }}
          placeholder="A few words, or mark them in the book"
          aria-label="What did you just read?"
        />
        <div className="kinds">
          {KIND_IDS.map((k) => {
            const Icon = ICON[k];
            return (
              <button key={k} className={`kind k-${k}`} onClick={() => add(k)} onMouseEnter={() => setOver(k)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(k)} onBlur={() => setOver(null)}>
                <Icon size={14} /> {KINDS[k].name}
              </button>
            );
          })}
        </div>
        <p className="saved kind-hint">{over ? KINDS[over].hint : text.trim() ? "What is it? Choose, and you see what to do with it." : "Choosing what it is makes you think about it. That is the point."}</p>
      </div>
      {r.items.length > 0 && (
        <ul className="sorted">
          {r.items.map((i) => (
            <Row
              key={i.id}
              i={i}
              r={r}
              track={track}
              onGo={onGo}
              onChange={(p) => set(r.items.map((x) => (x.id === i.id ? { ...x, ...p } : x)))}
              onAgain={() => {
                set(r.items.filter((x) => x.id !== i.id));
                setText(i.text);
                typed.current = true;
                input.current?.focus();
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** Beside the book: the pass you are in, and what you sort on the way. */
export default function ReadingPanel({ r, page, track, onAsk, onOpen, onGo }: { r: Reading; page: number; track?: Track; onAsk: (prompt: string, track?: Track) => void; onOpen: (rel: string) => void; onGo: (page: number) => void }) {
  const patch = (p: Partial<Reading>) => patchReading(r.book, p, track);
  const [error, setError] = useState("");
  const passes = r.pass !== null;
  const last = r.pass === PASSES.length - 1;
  const pass = passes ? PASSES[r.pass!] : null;

  // The time goes on only while the book is really in front of the reader.
  const now = useRef(r);
  now.current = r;
  const [spent, setSpent] = useState(r.spent);
  useEffect(() => setSpent(now.current.spent), [r.pass, r.book]);
  useEffect(() => {
    if (!passes) return;
    let n = now.current.spent;
    const t = window.setInterval(() => {
      if (!document.hasFocus()) return;
      setSpent(++n);
      if (n % 10 === 0) patchReading(r.book, { spent: n });
    }, 1000);
    return () => window.clearInterval(t);
  }, [passes, r.pass, r.book]);

  const began = useRef(0);
  const go = (n: number) => {
    if (Date.now() - began.current < 500) return; // a double click would skip a pass
    began.current = Date.now();
    patch({ pass: n, spent: 0, folded: false });
    setError("");
    if (n < 3) onGo(r.from);
  };
  const finish = (check: boolean) => {
    endReading(r.book, track);
    if (check) offerCheck({ title: r.title, rel: r.book, from: r.from, to: r.to, pages: r.pages, track });
  };
  const open = r.items.filter((i) => !i.done).length;

  if (r.folded)
    return (
      <button className="guess-pill" onClick={() => patch({ folded: false })} title={passes ? "Go on with this pass" : "Show what you sorted"}>
        {passes ? <ListOrdered size={15} /> : <Shapes size={15} />} {passes ? `Pass ${r.pass! + 1} of 4: ${pass!.name}` : `${r.items.length} sorted`}
      </button>
    );

  const check = r.items.length >= 3 && (
    <button
      className="btn small"
      title="It says which ones it would sort differently, as questions. It doesn't sort for you"
      onClick={() => {
        setError("");
        void pagesForAgent(studiedOf(r, track))
          .then((p) => checkSorting(r, p))
          .then((p) => onAsk(p, track), (e) => setError(String((e as Error).message ?? e)));
      }}
    >
      <Bot size={13} /> Check my sorting
    </button>
  );

  return (
    <div className="guess-card reading">
      <div className="guess-head">
        <b>{pass ? pass.name : "Sort what you read"}</b>
        <span className="saved">{r.title}</span>
        {pass && (
          <span className={`pass-time ${spent > pass.minutes * 60 ? "over" : ""}`} title={`About ${pass.minutes} minutes are enough`}>
            {clock(spent)}
            <i> / {pass.minutes} min</i>
          </span>
        )}
        <button className="icon-btn" onClick={() => patch({ folded: true, spent: passes ? spent : r.spent })} title="Fold away">
          <ChevronDown size={16} />
        </button>
      </div>
      {passes && (
        <div className="quiz-dots">
          {PASSES.map((p, i) => (
            <button key={p.name} className={`${i < r.pass! ? "full" : ""} ${i === r.pass ? "on" : ""}`} onClick={() => i !== r.pass && go(i)} title={`${i + 1}. ${p.name}`} />
          ))}
        </div>
      )}
      {pass && <p>{pass.what}</p>}
      {r.pass === 0 && (
        <label className="pass-ask">
          What is it about? One line is enough.
          <textarea rows={2} value={r.about} onChange={(e) => patch({ about: e.target.value })} />
        </label>
      )}
      {r.pass === 1 && (
        <>
          <label className="pass-ask">
            Which three to five ideas hold it together? One on each line.
            <textarea rows={4} value={r.ideas} onChange={(e) => patch({ ideas: e.target.value })} />
          </label>
          {ideasOf(r).length > 1 && (
            <button
              className="btn small"
              style={{ alignSelf: "flex-start" }}
              title="They are put on a map. You decide where they go, and draw the arrows"
              onClick={() => void addToMap(studiedOf(r, track), ideasOf(r)).then((rel) => (patch({ folded: true }), onOpen(rel)))}
            >
              <Waypoints size={13} /> Draw how they hang together
            </button>
          )}
        </>
      )}
      {(!passes || r.pass === 2) && <Sorter r={r} page={page} track={track} onGo={onGo} />}
      {r.pass === 3 && (
        <>
          <label className="pass-ask">
            What couldn't you say? One on each line.
            <textarea rows={3} value={r.open} onChange={(e) => patch({ open: e.target.value })} />
          </label>
          {open > 0 && (
            <p className="saved">
              {open} {open === 1 ? "thing" : "things"} you sorted {open === 1 ? "still waits" : "still wait"} to be practised, mapped or made into a card.{" "}
              <button className="linkish" onClick={() => go(2)}>
                Show {open === 1 ? "it" : "them"}
              </button>
            </p>
          )}
        </>
      )}
      {error && <div className="error">{error}</div>}
      <div className="guess-row wraps">
        {passes ? (
          last ? (
            <>
              {check}
              <span className="spacer" />
              <button className="btn small ghost" onClick={() => finish(false)}>
                Finish
              </button>
              <button className="btn small primary" onClick={() => finish(true)}>
                Quiz me on it
              </button>
            </>
          ) : (
            <>
              {r.pass === 2 && check}
              <span className="spacer" />
              <button className="btn small ghost" onClick={() => patch({ pass: r.pass! + 1, spent: 0, folded: true })} title="The next pass waits for you here">
                Stop for now
              </button>
              <button key={r.pass} className="btn small primary" onClick={() => go(r.pass! + 1)}>
                Next: {PASSES[r.pass! + 1].name.toLowerCase()} <ArrowRight size={13} />
              </button>
            </>
          )
        ) : (
          <>
            {check}
            <span className="spacer" />
            <button className="btn small ghost" onClick={() => finish(false)} title={r.items.length ? `Kept in ${r.rel}` : undefined}>
              Finish
            </button>
          </>
        )}
      </div>
    </div>
  );
}
