import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, FolderOpen } from "lucide-react";
import { api, inTauri } from "../api";
import { loadSettings } from "../settings";
import { buildPage, fileNameFor, packNote, type Paper, type SharedNote } from "../share";

interface Props {
  /** The note's file, or null for the board. */
  rel: string | null;
  read: () => Promise<string>;
  paper: Paper;
  hand?: boolean;
  onClose: () => void;
}

const BY = "rhetoric.shareBy";

/** Turn a note or the board into one file a friend can open. */
export default function ShareDialog({ rel, read, paper, hand, onClose }: Props) {
  const [note, setNote] = useState<(SharedNote & { missing: number }) | null>(null);
  const [by, setBy] = useState(() => localStorage.getItem(BY) ?? loadSettings().name ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    read()
      .then((t) => packNote(rel, t, "", "Board"))
      .then((n) => alive && setNote(n))
      .catch((e) => alive && setError(String((e as Error).message ?? e)));
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    return () => {
      alive = false;
      window.removeEventListener("keydown", esc, true);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      localStorage.setItem(BY, by.trim());
      // Read again: the note may have been saved a moment ago.
      const now = await packNote(rel, await read(), by, "Board");
      const where = await api.saveShared(fileNameFor(now.title), await buildPage(now, paper, hand));
      if (where) setSaved(where);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
    setBusy(false);
  };

  const pictures = note ? Object.keys(note.pictures).length : 0;
  const parts = saved?.split(/[\\/]/) ?? [];

  return createPortal(
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog share-dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (saved) onClose();
          else void save();
        }}
      >
        <h2>{saved ? "Ready to send" : `Share “${note?.title ?? "…"}”`}</h2>
        {saved ? (
          <>
            <div className="share-file">
              <Check size={18} />
              <span>
                <b>{parts[parts.length - 1]}</b>
                {parts.length > 1 && <small>saved in {parts[parts.length - 2]}</small>}
              </span>
            </div>
            <p>Send it like any other file, on WhatsApp, by email or on a USB stick. It opens in any browser, on a phone too. A friend who has Rhetoric can add it to their own notes.</p>
            <div className="row-end">
              {inTauri() && (
                <button type="button" className="btn" onClick={() => void import("@tauri-apps/plugin-opener").then((o) => o.revealItemInDir(saved)).catch(() => setError(`It is here: ${saved}`))}>
                  <FolderOpen size={15} /> Show the file
                </button>
              )}
              <button type="submit" className="btn primary" autoFocus>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Makes one file you can send to anyone. It has {paper === "note" ? "this note" : "this board"}
              {pictures ? ` and its ${pictures === 1 ? "picture" : `${pictures} pictures`}` : ""}, and nothing else from your folder.
            </p>
            {!!note?.missing && (
              <p className="share-warn">
                {note.missing === 1 ? "One picture" : `${note.missing} pictures`} in it can't be found, so {note.missing === 1 ? "it is" : "they are"} left out.
              </p>
            )}
            <div className="field">
              <label htmlFor="share-by">From (your friend sees this; leave it empty to send it without a name)</label>
              <input id="share-by" value={by} onChange={(e) => setBy(e.target.value)} maxLength={60} placeholder="No name" />
            </div>
            <div className="row-end">
              <button
                type="button"
                className="btn"
                disabled={!note}
                title="Only the words, to paste into a chat"
                onClick={() =>
                  void navigator.clipboard.writeText(note!.text.replace(/!\[[^\]]*\]\(picture-\d+\.\w+\)\n?/g, "")).then(
                    () => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1800);
                    },
                    () => setError("The text could not be copied."),
                  )
                }
              >
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy the text"}
              </button>
              <button type="submit" className="btn primary" disabled={!note || busy}>
                <Download size={15} /> {busy ? "Making the file…" : "Save the file"}
              </button>
            </div>
          </>
        )}
        {error && <div className="error">{error}</div>}
      </form>
    </div>,
    document.body,
  );
}
