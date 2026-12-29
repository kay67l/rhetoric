import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import DOMPurify from "dompurify";
import { CheckCheck, CircleHelp, ExternalLink, ListOrdered, LockKeyhole, Minus, Plus, Shapes, X } from "lucide-react";
import { setViewing } from "../viewing";
import { pdfProblem, usePdf, type Locked } from "../pdfDocs";
import { showPdf, type PdfPages } from "../pdfPages";
import { followDocument, keepPlace, placeIn } from "../place";
import { chapterAhead, chapterAt, nameOf, chaptersOf, justBegun, justFinished, markAsked, markGuessed, markSeen, offerCheck, readIn, type Chapter } from "../chapter";
import { offerGuess, useGuess } from "../guess";
import GuessPanel from "./GuessFirst";
import { beginReading, patchReading, useReading } from "../reading";
import ReadingPanel, { StartPasses } from "./ReadingPanel";
import { api, extOf, isCode, isImage, isMedia, isOffice, isPdf, type Track } from "../api";

const savedZoom = () => Number(localStorage.getItem("rhetoric.pdfzoom")) || 1.25;

interface Props {
  rel: string;
  track?: Track;
  onAsk: (prompt: string, track?: Track) => void;
  onOpen: (rel: string) => void;
}

/** A PDF with selectable text. It opens at the page it was left on, and zooms around what is being read. */
function PdfView({ doc, rel, name, track, onAsk, onOpen }: { doc: PDFDocumentProxy; name: string } & Props) {
  const host = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const view = useRef<PdfPages | null>(null);
  const [zoom, setZoom] = useState(savedZoom);
  const [page, setPage] = useState(placeIn(rel)?.page ?? 1);
  const [error, setError] = useState("");
  const pages = doc.numPages;

  // Chapters: when one was read to its end, offer to check what stayed.
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [ended, setEnded] = useState<Chapter | null>(null);
  const [begins, setBegins] = useState<Chapter | null>(null);
  const guess = useGuess(rel);
  const reading = useReading(rel);
  const [passes, setPasses] = useState<Chapter | null>(null); // about to begin
  const goTo = (n: number) => view.current?.go(n);
  useEffect(() => {
    let alive = true;
    chaptersOf(doc, rel).then((c) => alive && setChapters(c), () => undefined);
    return () => {
      alive = false;
    };
  }, [doc, rel]);
  useEffect(() => {
    setBegins(null);
    const t = window.setTimeout(() => {
      const r = readIn(rel);
      if (!justFinished(chapters, page, r)) setBegins(justBegun(chapters, page, r)); // one offer at a time
    }, 1200);
    return () => window.clearTimeout(t);
  }, [chapters, page, rel]);
  const askFirst = (c: Chapter) => {
    markGuessed(rel, c);
    setBegins(null);
    offerGuess({ title: c.title, rel, from: c.from, to: c.to, pages });
  };
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!document.hasFocus()) return;
      markSeen(rel, page); // long enough on screen to have been read
      setEnded(justFinished(chapters, page, readIn(rel)));
    }, 5000);
    return () => window.clearTimeout(t);
  }, [chapters, page, rel]);
  // A panel beside the book: move the pages over as far as there is room, so that it covers no words.
  const beside = guess ? !guess.folded : !!passes || (!!reading && !reading.folded);
  useLayoutEffect(() => {
    const el = host.current!;
    if (!beside) return;
    const scroller = el.closest<HTMLElement>(".content")!;
    const fit = () => {
      const free = scroller.clientWidth - (el.querySelector<HTMLElement>(".pdf-page")?.offsetWidth ?? Infinity) - 24;
      el.style.paddingRight = free > 24 ? `${Math.min(448, free)}px` : "";
    };
    fit();
    const look = new ResizeObserver(fit);
    look.observe(scroller);
    look.observe(el);
    return () => {
      look.disconnect();
      el.style.paddingRight = "";
    };
  }, [beside, zoom]);

  const readInPasses = (c: Chapter) => {
    setBegins(null);
    if (reading?.pass != null) patchReading(rel, { folded: false });
    else setPasses(c);
  };
  const sort = () => {
    if (reading) return patchReading(rel, { folded: false, ...(reading.pass === null ? {} : { pass: 2 }) });
    const c = chapterAt(chapters, page, rel);
    void beginReading({ track, title: c.title || nameOf(rel), rel, from: c.from, to: c.to, pages }, null);
  };
  const check = (c: Chapter) => {
    setEnded(null);
    offerCheck({ title: c.title, rel, from: c.from, to: c.to, pages });
  };

  useLayoutEffect(() => {
    let alive = true;
    const scroller = host.current!.closest<HTMLElement>(".content")!;
    showPdf({
      doc,
      host: host.current!,
      bar: bar.current!,
      scroller,
      zoom: savedZoom(),
      start: placeIn(rel),
      onPage: (n) => alive && setPage(n),
      onPlace: (p) => alive && keepPlace(rel, p),
      onZoom: (shown, chosen) => {
        if (!alive) return;
        setZoom(shown);
        localStorage.setItem("rhetoric.pdfzoom", chosen.toFixed(3));
      },
    }).then(
      (v) => (alive ? (view.current = v) : v.close()),
      (e) => alive && setError(String((e as Error)?.message ?? e)),
    );
    // Ctrl + mouse wheel zooms at the pointer; Ctrl and +, - or 0 also work.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      view.current?.zoom({ by: Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.003) }, { x: e.clientX, y: e.clientY });
    };
    const onKey = (e: KeyboardEvent) => {
      if ((!e.ctrlKey && !e.metaKey) || (e.target as HTMLElement).closest?.(".agent, .agent-board, input, textarea")) return;
      const to = { "+": { by: 1.12 }, "=": { by: 1.12 }, "-": { by: 1 / 1.12 }, "0": { size: 1 } }[e.key];
      if (!to) return;
      e.preventDefault();
      view.current?.zoom(to);
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      scroller.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      view.current?.close();
      view.current = null;
    };
  }, [doc, rel]);

  // Share the page on screen (and its text) with the agent.
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(async () => {
      try {
        const tc = await (await doc.getPage(page)).getTextContent();
        const text = tc.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join("").replace(/[ \t]+/g, " ").trim();
        if (alive) setViewing({ pdfPage: page, pdfPages: pages, pageText: text });
      } catch {
        /* ignore */
      }
    }, 700);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [doc, page, pages]);

  return (
    <div className="doc-view">
      <div className="doc-bar" ref={bar}>
        <b>{name}</b>
        <span className="spacer" />
        <span className="saved">
          Page {page} of {pages}
        </span>
        {!guess && (
          <button className="btn small ghost chapter-btn" onClick={() => readInPasses(chapterAhead(chapters, page, pages))} title="Read in passes: skim it first, then the main ideas, then properly, then only the gaps">
            <ListOrdered size={14} /> <span>Read in passes</span>
          </button>
        )}
        {!guess && (
          <button className="btn small ghost chapter-btn" onClick={sort} title="Sort what you read: is it something to do, to compare, to connect, or only to look up? You see what to do with each">
            <Shapes size={14} /> <span>Sort</span>
          </button>
        )}
        {!guess && (
          <button className="btn small ghost chapter-btn" onClick={() => askFirst(chapterAhead(chapters, page, pages))} title="Before you read a chapter: guess the answers to a few questions, then look for them while you read">
            <CircleHelp size={14} /> <span>Guess first</span>
          </button>
        )}
        <button className="btn small ghost chapter-btn" onClick={() => check(chapterAt(chapters, page, rel))} title="Finished a chapter? Make flashcards or a short quiz about it, or explain it aloud">
          <CheckCheck size={14} /> <span>Finished a chapter</span>
        </button>
        <button className="icon-btn" onClick={() => view.current?.zoom({ by: 1 / 1.12 })} title="Zoom out (Ctrl and -, or Ctrl and the mouse wheel)">
          <Minus size={15} />
        </button>
        <span className="saved" style={{ minWidth: 40, textAlign: "center" }}>
          {Math.round(zoom * 100)}%
        </span>
        <button className="icon-btn" onClick={() => view.current?.zoom({ by: 1.12 })} title="Zoom in (Ctrl and +, or Ctrl and the mouse wheel)">
          <Plus size={15} />
        </button>
      </div>
      {error && <div className="error" style={{ padding: 16 }}>{error}</div>}
      <div className="pdf-pages" ref={host} />
      <div className="doc-dock">
        {guess && <GuessPanel g={guess} page={page} track={track} onAsk={onAsk} onOpen={onOpen} onGo={(n) => view.current?.go(n)} />}
        {passes && !guess && <StartPasses studied={{ track, title: passes.title, rel, from: passes.from, to: passes.to, pages }} onClose={() => setPasses(null)} onGo={goTo} />}
        {reading && !guess && !passes && <ReadingPanel key={reading.rel} r={reading} page={page} track={track} onAsk={onAsk} onOpen={onOpen} onGo={goTo} />}
        {ended && !guess && !passes && (!reading || reading.folded) && (
          <div className="chapter-offer" role="status">
            <span>
              You reached the end of <b>{ended.title}</b>.
            </span>
            <button className="btn small primary" onClick={() => check(ended)}>
              Check what I kept
            </button>
            <button
              className="icon-btn"
              title="Not now"
              onClick={() => {
                markAsked(rel, ended);
                setEnded(null);
                setBegins(justBegun(chapters, page, readIn(rel)));
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}
        {begins && !ended && !guess && !passes && !reading && (
          <div className="chapter-offer" role="status">
            <span>
              <b>{begins.title}</b> starts here. Guess a few answers before you read it, or just skim it first?
            </span>
            <button className="btn small primary" onClick={() => askFirst(begins)}>
              Guess first
            </button>
            <button className="btn small" onClick={() => (markGuessed(rel, begins), readInPasses(begins))}>
              Skim it
            </button>
            <button
              className="icon-btn"
              title="Not now"
              onClick={() => {
                markGuessed(rel, begins);
                setBegins(null);
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Some PDFs open only with a password. It is used once and not kept. */
function PdfLock({ name, locked }: { name: string; locked: Locked }) {
  const [password, setPassword] = useState("");
  return (
    <form
      className="pdf-lock"
      onSubmit={(e) => {
        e.preventDefault();
        if (password) locked.give(password);
      }}
    >
      <LockKeyhole size={22} />
      <b>{name} needs a password</b>
      <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Password" />
      {locked.wrong && <span className="error">That password didn't work. Try again.</span>}
      <button className="btn primary" disabled={!password}>
        Open
      </button>
    </form>
  );
}

/** Word without LibreOffice: mammoth turns .docx into HTML. */
async function docxHtml(data: ArrayBuffer) {
  const mammoth = await import("mammoth");
  const r = await mammoth.convertToHtml({ arrayBuffer: data });
  return DOMPurify.sanitize(r.value);
}

/** PowerPoint without LibreOffice: the text of each slide. */
async function pptxHtml(data: ArrayBuffer) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);
  const slides = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(/(\d+)\.xml/.exec(a)![1]) - Number(/(\d+)\.xml/.exec(b)![1]));
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const parts = await Promise.all(
    slides.map(async (f, i) => {
      const xml = new DOMParser().parseFromString(await zip.file(f)!.async("text"), "application/xml");
      const paras = [...xml.getElementsByTagName("a:p")].map((p) => [...p.getElementsByTagName("a:t")].map((t) => t.textContent).join("")).filter((t) => t.trim());
      const [title, ...rest] = paras;
      return `<section class="slide"><small>Slide ${i + 1}</small><h3>${esc(title ?? "")}</h3>${rest.map((t) => `<p>${esc(t)}</p>`).join("")}</section>`;
    }),
  );
  return parts.join("");
}

export default function FileView({ rel, track, onAsk, onOpen }: Props) {
  const name = rel.split("/").pop() ?? rel;
  const ext = extOf(rel);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [locked, setLocked] = useState<Locked | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    let release: (() => void) | undefined;
    const openPdf = async (load: () => Promise<ArrayBuffer>) => {
      const p = usePdf(rel, load, (l) => alive && setLocked(l));
      release = p.release;
      const doc = await p.doc;
      if (!alive) return;
      setLocked(null);
      setPdf(doc);
    };
    setPdf(null);
    setLocked(null);
    setHtml(null);
    setText(null);
    setSrc(null);
    setNote("");
    setLoading(true);
    (async () => {
      try {
        if (isPdf(rel)) {
          await openPdf(() => api.readBytes(rel)).catch((e) => {
            throw pdfProblem(e);
          });
        } else if (isOffice(rel)) {
          try {
            await openPdf(async () => api.readBytes(await api.convertOffice(rel)));
          } catch (e) {
            // No LibreOffice: show what we can read ourselves.
            const b = await api.readBytes(rel);
            const fallback = ext === "docx" ? await docxHtml(b) : ext === "pptx" ? await pptxHtml(b) : null;
            if (!alive) return;
            if (fallback !== null) setHtml(fallback);
            setNote(`${String(e)}${fallback !== null ? " Showing the text only." : ""}`);
          }
        } else if (isImage(rel) || isMedia(rel)) {
          const abs = await api.absPath(rel);
          if (alive) setSrc(convertFileSrc(abs));
        } else if (isCode(rel) || ext === "") {
          const t = await api.readText(rel);
          if (alive) setText(t);
        } else {
          setNote("Rhetoric can't show this kind of file yet.");
        }
      } catch (e) {
        if (alive) setNote(String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
      release?.();
    };
  }, [rel, ext]);

  // The area is shared with the rest of the app: a new file starts at the top.
  useLayoutEffect(() => {
    root.current?.closest(".content")?.scrollTo(0, 0);
  }, [rel]);

  // Word, slides as text and code: back to where it was left.
  const flows = html !== null || text !== null;
  useLayoutEffect(() => {
    const el = root.current?.closest<HTMLElement>(".content");
    if (flows && el) return followDocument(el, rel);
  }, [flows, rel]);
  const resume = {
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const t = placeIn(rel)?.time;
      if (t && t < e.currentTarget.duration - 5) e.currentTarget.currentTime = t;
    },
    onError: () => setNote(`This computer can't play this ${ext} file inside Rhetoric. Press "Open in its own app" above.`),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => keepPlace(rel, { time: e.currentTarget.currentTime }),
  };

  const askBar = (
    <div className="doc-actions">
      <button className="btn small" onClick={() => onAsk(`Read ${rel} and give me a short summary of what it covers, then list the key terms I should know.`)}>
        Summarise with the agent
      </button>
      <button className="btn small ghost" onClick={() => void api.openExternal(rel)}>
        <ExternalLink size={14} /> Open in its own app
      </button>
    </div>
  );

  return (
    <div className="file-view" ref={root}>
      {askBar}
      {note && <div className="saved" style={{ padding: "8px 16px" }}>{note}</div>}
      {/* gone in the same step as the file appears, or it would push the page down under the reader */}
      {locked && <PdfLock key={rel} name={name} locked={locked} />}
      {loading && !locked && !note && !pdf && !flows && !src && <div className="empty">Opening {name}…</div>}
      {pdf && <PdfView key={rel} doc={pdf} rel={rel} name={name} track={track} onAsk={onAsk} onOpen={onOpen} />}
      {html !== null && <div className="prose office" dangerouslySetInnerHTML={{ __html: html }} />}
      {text !== null && <pre className="code-view">{text}</pre>}
      {src && isImage(rel) && (
        <div className="page-wrap">
          <img src={src} alt={name} style={{ maxWidth: "100%", borderRadius: 10 }} />
        </div>
      )}
      {src && isMedia(rel) && !note &&
        (["mp3", "wav", "ogg", "m4a", "flac"].includes(ext) ? (
          <div className="page-wrap">
            <h3>{name}</h3>
            <audio src={src} {...resume} controls style={{ width: "100%" }} />
          </div>
        ) : (
          <video className="video" src={src} {...resume} controls />
        ))}
    </div>
  );
}
