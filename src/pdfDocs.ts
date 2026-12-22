import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** The last few PDFs stay loaded, so going back to a book is instant. */
const KEEP = 3;
interface Open {
  rel: string;
  doc: Promise<pdfjs.PDFDocumentProxy>;
  shown: number;
  old: boolean; // the file changed on disk
}
let open: Open[] = []; // newest last

const close = (o: Open) => void o.doc.then((d) => d.loadingTask.destroy()).catch(() => undefined);

function tidy() {
  const extra = open.filter((o) => !o.shown).slice(0, Math.max(0, open.length - KEEP));
  const gone = open.filter((o) => !o.shown && (o.old || extra.includes(o)));
  gone.forEach(close);
  open = open.filter((o) => !gone.includes(o));
}

/** Loads a PDF, or gives back the one already loaded. Call `release` when it leaves the screen. */
export function usePdf(rel: string, load: () => Promise<ArrayBuffer>): { doc: Promise<pdfjs.PDFDocumentProxy>; release: () => void } {
  let o = open.find((x) => x.rel === rel && !x.old);
  if (o) open = [...open.filter((x) => x !== o), o];
  else {
    o = { rel, shown: 0, old: false, doc: load().then((data) => pdfjs.getDocument({ data }).promise) };
    open.push(o);
    const mine = o;
    o.doc.catch(() => (mine.old = true)); // try again next time
  }
  const it = o;
  it.shown++;
  tidy();
  let released = false;
  return {
    doc: it.doc,
    release: () => {
      if (released) return;
      released = true;
      it.shown--;
      tidy();
    },
  };
}

/** These files changed on disk: load them afresh next time. */
export function pdfsChanged(rels: string[]) {
  open.forEach((o) => {
    if (rels.includes(o.rel)) o.old = true;
  });
  tidy();
}
