import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, ChevronDown, GraduationCap, PenLine, Plus, X } from "lucide-react";
import type { Track } from "../api";
import { safeName } from "../github";
import { goesOutside } from "../outside";
import { chooseStyle, chosenStyle, editable, nameOfStyle, onStyle, pickStyle, setOutside, stylesFor, type Style } from "../teaching";
import { AddOwn, installFiles } from "./Skills";

/** The styles tutorials can be taught in, and the one that is chosen. */
export function useTeaching(track?: Track, refreshKey = 0) {
  const [styles, setStyles] = useState<Style[]>([]);
  const [chosen, setChosen] = useState("");
  const load = useCallback(() => stylesFor(track).then((l) => (setStyles(l), l)), [track?.rel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true;
    void load();
    void chosenStyle().then((id) => alive && setChosen(id));
    const off = onStyle((id) => (setChosen(id), void load()));
    return () => {
      alive = false;
      off();
    };
  }, [load, refreshKey]);
  return { styles, chosen: styles.length ? pickStyle(chosen, styles).id : "", load };
}

interface Props {
  track?: Track;
  onOpen: (rel: string) => void;
  onAsk: (prompt: string) => void;
  /** The style on the button, when it isn't the usual one: a tutorial that was written in another. */
  current?: string;
  /** After a choice. */
  onPick?: (id: string) => void;
  /** What the button says before the name. */
  words?: string;
}

/** "Teach me like: 3Blue1Brown", which opens the choice. */
export default function TeachingStyle({ track, onOpen, onAsk, current, onPick, words = "Teach me like" }: Props) {
  const { styles, chosen, load } = useTeaching(track);
  const [open, setOpen] = useState(false);
  const now = current ?? chosen;
  return (
    <>
      <button className="btn small ghost teach-button" onClick={() => setOpen(true)} title="Choose how tutorials teach you, or add a teaching skill of your own">
        <GraduationCap size={14} />
        <span>
          {words} <b>{nameOfStyle(now, styles)}</b>
        </span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <StyleDialog
          styles={styles}
          chosen={now}
          load={load}
          onOpen={onOpen}
          onAsk={onAsk}
          onClose={() => setOpen(false)}
          onPick={(id) => {
            void chooseStyle(id);
            setOpen(false);
            onPick?.(id);
          }}
        />
      )}
    </>
  );
}

/** Course first, and further when it is thin; or only the reader's own files. */
export function Beyond() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => void goesOutside().then(setOn), []);
  return (
    <label className="teach-beyond" title="Your own books and notes always come first. With this on, your agent also looks in your other Tracks, good free textbooks and past papers online, so that nothing about the topic is left out. Every page says where it comes from. With this off, a tutorial only teaches what is in your own files.">
      <input
        type="checkbox"
        checked={on ?? true}
        onChange={(e) => {
          setOn(e.target.checked);
          void setOutside(e.target.checked);
        }}
      />
      Look beyond my own files too
    </label>
  );
}

function StyleDialog({ styles, chosen, load, onOpen, onAsk, onPick, onClose }: { styles: Style[]; chosen: string; load: () => Promise<Style[]>; onOpen: (rel: string) => void; onAsk: (p: string) => void; onPick: (id: string) => void; onClose: () => void }) {
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    void load();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const own = styles.filter((s) => s.own);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog teach-dialog" role="dialog" aria-label="How should tutorials teach you?">
        <div className="row-between" style={{ margin: 0 }}>
          <h2>{adding ? "Add a teaching skill" : "How should tutorials teach you?"}</h2>
          <button className="icon-btn" title="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {adding ? (
          <>
            <p className="saved">A teaching skill is a text that says how to teach you. Your agent follows it on every page of a tutorial. Any skill works: from GitHub, a file, or in your own words.</p>
            <AddOwn
              teaching
              scopeUi={null}
              onAsk={(p) => {
                onClose();
                onAsk(p);
              }}
              save={async (folder, files) => {
                const rel = await installFiles(".claude/skills", folder, files);
                await chooseStyle(safeName(folder));
                await load();
                setFresh(safeName(folder));
                setAdding(false);
                return rel;
              }}
            />
            <div className="row-end">
              <button className="btn" onClick={() => setAdding(false)}>
                <ArrowLeft size={14} /> Back
              </button>
            </div>
          </>
        ) : (
          <>
            {fresh && (
              <div className="ok-line">
                Added. Your next tutorial is taught like <b>{nameOfStyle(fresh, styles)}</b>.
              </div>
            )}
            <div className="teach-list" role="radiogroup">
              {styles.map((s, i) => {
                const on = s.id === (fresh ?? chosen);
                return (
                  <div key={s.id}>
                    {i > 0 && s === own[0] && <div className="section-title">Skills in your library</div>}
                    <div className={`teach-row ${on ? "on" : ""}`}>
                      <button role="radio" aria-checked={on} onClick={() => onPick(s.id)}>
                        <i>{on && <Check size={13} />}</i>
                        <span>
                          <b>{s.name}</b>
                          <small>{s.about || "No description"}</small>
                        </span>
                      </button>
                      <button
                        className="icon-btn"
                        title={`Read or change the skill "${s.name}"`}
                        onClick={() => void editable(s).then((rel) => (onClose(), onOpen(rel)))}
                      >
                        <PenLine size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button className="btn teach-add" onClick={() => setAdding(true)}>
              <Plus size={15} /> Add a teaching skill
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
