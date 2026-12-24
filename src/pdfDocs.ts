import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** The files pdf.js needs for scanned pages and missing fonts, see vite.pdf.ts. */
const part = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href;

/** A PDF that wants a password before it opens. */
export interface Locked {
  wrong: boolean; // a password was tried and refused
  give: (password: string) => void;
}

/** The last few PDFs stay loaded, so going back to a book is instant. */
const KEEP = 3;
interface Open {
  rel: string;
  doc: Promise<pdfjs.PDFDocumentProxy>;
  task?: pdfjs.PDFDocumentLoadingTask;
  locked?: Locked;
  onLocked?: (l: Locked) => void;
  shown: number;
  old: boolean; // the file changed on disk
  closed?: boolean;
}
let open: Open[] = []; // newest last

const close = (o: Open) => {
  o.closed = true;
  void o.task?.destroy().catch(() => undefined);
};

function tidy() {
  const extra = open.filter((o) => !o.shown).slice(0, Math.max(0, open.length - KEEP));
  const gone = open.filter((o) => !o.shown && (o.old || extra.includes(o)));
  gone.forEach(close);
  open = open.filter((o) => !gone.includes(o));
}

async function read(o: Open, load: () => Promise<ArrayBuffer>) {
  const data = await load();
  if (o.closed) throw new Error("closed");
  const task = pdfjs.getDocument({
    data,
    wasmUrl: part("wasm"),
    standardFontDataUrl: part("standard_fonts"),
    cMapUrl: part("cmaps"),
    useWorkerFetch: false, // workers can't always reach the app's own files
  });
  o.task = task;
  task.onPassword = (give: (password: string) => void, reason: number) => {
    o.locked = { wrong: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD, give };
    o.onLocked?.(o.locked);
  };
  return task.promise;
}

/** Loads a PDF, or gives back the one already loaded. Call `release` when it leaves the screen. */
export function usePdf(rel: string, load: () => Promise<ArrayBuffer>, onLocked: (l: Locked) => void): { doc: Promise<pdfjs.PDFDocumentProxy>; release: () => void } {
  let o = open.find((x) => x.rel === rel && !x.old);
  if (o) open = [...open.filter((x) => x !== o), o];
  else {
    const mine = { rel, shown: 0, old: false } as Open;
    mine.doc = read(mine, load);
    mine.doc.then(
      () => (mine.locked = undefined),
      () => (mine.old = true), // try again next time
    );
    open.push((o = mine));
  }
  const it = o;
  it.shown++;
  it.onLocked = onLocked;
  if (it.locked) onLocked(it.locked);
  tidy();
  let released = false;
  return {
    doc: it.doc,
    release: () => {
      if (released) return;
      released = true;
      it.shown--;
      if (it.onLocked === onLocked) it.onLocked = undefined;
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

/** Why a PDF didn't open, in plain words. */
export function pdfProblem(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === "InvalidPDFException") return "This file is damaged or isn't a PDF, so Rhetoric can't show it.";
  return String((e as Error)?.message ?? e);
}
