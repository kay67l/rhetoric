import { useState } from "react";
import { Bot, CheckCheck, ChevronDown, ListChecks, Search } from "lucide-react";
import type { TutorialPage } from "../api";
import { gapsOf, type Covered, type Item } from "../coverage";
import { titleOf } from "../tutorial";
import Md from "./Md";

/** The step whose list should be open when its tutorial opens. */
let wanted = "";
export const openCover = (id: string) => (wanted = id);
export const coverWanted = (id: string) => {
  const yes = wanted === id;
  wanted = "";
  return yes;
};

interface Props {
  cover: Covered;
  pages: TutorialPage[];
  /** The agent is still writing the tutorial. */
  busy: boolean;
  onGo: (file: string) => void;
  onTeach: (items: { text: string; from: string }[]) => void;
  onCheck: () => void;
}

/** Everything there is to know about the topic: what this tutorial teaches, on which page, and what it leaves out. */
export default function Coverage({ cover, pages, busy, onGo, onTeach, onCheck }: Props) {
  const gaps = busy ? [] : gapsOf(cover);
  const all = [...cover.taught, ...(busy ? cover.coming : [])];
  const kinds = all.filter((i) => i.question && !i.level);
  const levels = all.filter((i) => i.level);
  const ideas = all.filter((i) => !i.question);
  if (!all.length && !gaps.length)
    return (
      <section className="tut-cover">
        <p>
          {busy ? "Your agent hasn't written its list yet." : "There is no list for this tutorial yet. Your agent can compare it with your notes, your books and other textbooks, and show you what it leaves out."}
        </p>
        {!busy && (
          <button className="btn small primary" onClick={onCheck}>
            <Search size={13} /> Check what is left out
          </button>
        )}
      </section>
    );
  const page = (i: Item) => pages.find((p) => p.file === i.page);
  const row = (i: Item, n: number) => {
    const p = page(i);
    return (
      <li key={`${i.text}${n}`}>
        {p ? (
          <button onClick={() => onGo(p.file)} title={`Open the page “${titleOf(p.text)}”`}>
            <Md text={i.text} />
            <small>{i.from}</small>
          </button>
        ) : (
          <span className="coming">
            <Md text={i.text} />
            <small>still to come</small>
          </span>
        )}
      </li>
    );
  };
  return (
    <section className="tut-cover">
      {gaps.length > 0 ? (
        <div className="cover-gaps">
          <div className="cover-head">
            <b>
              Not in this tutorial ({gaps.length})
            </b>
            <div className="spacer" />
            {gaps.length > 1 && (
              <button className="btn small primary" onClick={() => onTeach(gaps)}>
                <Bot size={13} /> Teach me all of these
              </button>
            )}
          </div>
          <ul>
            {gaps.map((g, n) => (
              <li key={`${g.text}${n}`}>
                <div>
                  <Md text={g.text} />
                  <small>{[g.from, g.why].filter(Boolean).join(": ")}</small>
                </div>
                <button className="btn small" onClick={() => onTeach([g])}>
                  Teach me this
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        !busy && (
          <p className="cover-all">
            <CheckCheck size={15} /> Everything on the list is taught in this tutorial.
          </p>
        )
      )}
      {ideas.length > 0 && (
        <>
          <b>Ideas, rules and methods ({ideas.length})</b>
          <ul>{ideas.map(row)}</ul>
        </>
      )}
      {kinds.length > 0 && (
        <>
          <b>Kinds of question, worked out in full ({kinds.length})</b>
          <ul>{kinds.map(row)}</ul>
        </>
      )}
      {levels.length > 0 && (
        <>
          <b>How hard it gets</b>
          <ul>{levels.map(row)}</ul>
        </>
      )}
      {!busy && (
        <p className="cover-foot">
          <span>
            {levels.length || cover.left.some((i) => i.level) ? "Your agent made this list from your files and other sources, and it can miss things too." : "This list doesn't say if the tutorial goes as far as the hardest questions of your course. Check it once more to find out."}
          </span>
          <button className="btn small ghost" onClick={onCheck} title="Your agent reads the tutorial and the sources once more, and only changes this list">
            <Search size={13} /> Check it once more
          </button>
        </p>
      )}
    </section>
  );
}

/** "Covered: 14 of 16", which opens the list. */
export function CoverButton({ cover, busy, open, onClick }: { cover: Covered; busy: boolean; open: boolean; onClick: () => void }) {
  const [seen, setSeen] = useState(false);
  const gaps = busy ? 0 : gapsOf(cover).length;
  const all = cover.taught.length + (busy ? cover.coming.length + cover.left.length : gaps);
  return (
    <button className={`btn small ghost cover-button ${gaps && !seen ? "gaps" : ""}`} aria-expanded={open} onClick={() => (setSeen(true), onClick())} title="Everything there is to know about this topic, and where this tutorial teaches it">
      <ListChecks size={14} />
      <span>{all ? `Covered: ${cover.taught.length} of ${all}` : "What's covered"}</span>
      <ChevronDown size={13} />
    </button>
  );
}
