import { useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import DOMPurify from "dompurify";
import { ExternalLink, Minus, Plus } from "lucide-react";
import { setViewing } from "../viewing";
import { api, extOf, isCode, isImage, isMedia, isOffice, isPdf } from "../api";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Renders a PDF with selectable text, one page at a time as it scrolls into view. */
export function PdfView({ data, name }: { data: ArrayBuffer; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(() => Number(localStorage.getItem("rhetoric.pdfzoom")) || 1.25);
  const [page, setPage] = useState(1);
  const docRef = useRef<pdfjs.PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    localStorage.setItem("rhetoric.pdfzoom", String(zoom));
    const el = host.current!;
    el.replaceChildren();
    let alive = true;
    const task = pdfjs.getDocument({ data: data.slice(0) });
    const tasks: { cancel: () => void }[] = [];
    let io: IntersectionObserver | undefined;
    task.promise
      .then(async (doc) => {
        if (!alive) return;
        setPages(doc.numPages);
        docRef.current = doc;
        const first = await doc.getPage(1);
        const base = first.getViewport({ scale: zoom });
        const slots: HTMLDivElement[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const slot = document.createElement("div");
          slot.className = "pdf-page";
          slot.dataset.page = String(i);
          slot.style.width = `${base.width}px`;
          slot.style.height = `${base.height}px`;
          el.appendChild(slot);
          slots.push(slot);
        }
        const draw = async (slot: HTMLDivElement) => {
          if (slot.dataset.done) return;
          slot.dataset.done = "1";
          const p = await doc.getPage(Number(slot.dataset.page));
          const vp = p.getViewport({ scale: zoom });
          slot.style.width = `${vp.width}px`;
          slot.style.height = `${vp.height}px`;
          const canvas = document.createElement("canvas");
          const dpr = window.devicePixelRatio || 1;
          canvas.width = Math.floor(vp.width * dpr);
          canvas.height = Math.floor(vp.height * dpr);
          canvas.style.width = `${vp.width}px`;
          canvas.style.height = `${vp.height}px`;
          slot.appendChild(canvas);
          const r = p.render({ canvas, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
          tasks.push(r);
          await r.promise.catch(() => undefined);
          const text = document.createElement("div");
          text.className = "textLayer";
          text.style.setProperty("--scale-factor", String(vp.scale));
          text.style.setProperty("--total-scale-factor", String(vp.scale));
          slot.appendChild(text);
          await new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: text, viewport: vp }).render().catch(() => undefined);
        };
        io = new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (e.isIntersecting) {
                void draw(e.target as HTMLDivElement);
                setPage(Number((e.target as HTMLElement).dataset.page));
              }
            }
          },
          { root: el.closest(".content"), rootMargin: "600px 0px" },
        );
        slots.forEach((s) => io!.observe(s));
      })
      .catch((e) => setError(String(e?.message ?? e)));
    return () => {
      alive = false;
      io?.disconnect();
      tasks.forEach((t) => t.cancel());
      void task.destroy();
    };
  }, [data, zoom]);

  // Share the page on screen (and its text) with the agent.
  useEffect(() => {
    if (!pages) return;
    let alive = true;
    const t = window.setTimeout(async () => {
      try {
        const doc = docRef.current;
        if (!doc) return setViewing({ pdfPage: page, pdfPages: pages });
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
  }, [page, pages]);

  return (
    <div className="doc-view">
      <div className="doc-bar">
        <b>{name}</b>
        <span className="spacer" />
        {pages > 0 && (
          <span className="saved">
            Page {page} of {pages}
          </span>
        )}
        <button className="icon-btn" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))} title="Zoom out">
          <Minus size={15} />
        </button>
        <span className="saved" style={{ minWidth: 40, textAlign: "center" }}>
          {Math.round(zoom * 100)}%
        </span>
        <button className="icon-btn" onClick={() => setZoom((z) => Math.min(4, +(z + 0.15).toFixed(2)))} title="Zoom in">
          <Plus size={15} />
        </button>
      </div>
      {error && <div className="error" style={{ padding: 16 }}>{error}</div>}
      <div className="pdf-pages" ref={host} />
    </div>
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

export default function FileView({ rel, onAsk }: { rel: string; onAsk: (p: string) => void }) {
  const name = rel.split("/").pop() ?? rel;
  const ext = extOf(rel);
  const [pdf, setPdf] = useState<ArrayBuffer | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setPdf(null);
    setHtml(null);
    setText(null);
    setSrc(null);
    setNote("");
    setLoading(true);
    (async () => {
      try {
        if (isPdf(rel)) {
          const b = await api.readBytes(rel);
          if (alive) setPdf(b);
        } else if (isOffice(rel)) {
          try {
            const out = await api.convertOffice(rel);
            const b = await api.readBytes(out);
            if (alive) setPdf(b);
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
    };
  }, [rel, ext]);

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
    <div className="file-view">
      {askBar}
      {note && <div className="saved" style={{ padding: "8px 16px" }}>{note}</div>}
      {loading && !note && <div className="empty">Opening {name}…</div>}
      {pdf && <PdfView data={pdf} name={name} />}
      {html !== null && <div className="prose office" dangerouslySetInnerHTML={{ __html: html }} />}
      {text !== null && <pre className="code-view">{text}</pre>}
      {src && isImage(rel) && (
        <div className="page-wrap">
          <img src={src} alt={name} style={{ maxWidth: "100%", borderRadius: 10 }} />
        </div>
      )}
      {src && isMedia(rel) &&
        (["mp3", "wav", "ogg", "m4a", "flac"].includes(ext) ? (
          <div className="page-wrap">
            <h3>{name}</h3>
            <audio src={src} controls style={{ width: "100%" }} />
          </div>
        ) : (
          <video className="video" src={src} controls />
        ))}
    </div>
  );
}
