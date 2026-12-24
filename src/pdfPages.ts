import * as pdfjs from "pdfjs-dist";
import type { Place } from "./place";

/** The pages of one PDF in a scrolling area. Only pages near the screen are
 *  drawn. Zooming resizes the pages in place and then sharpens them, so the
 *  spot being read (or the one under the mouse) stays where it is. */
export interface PdfPages {
  /** Zoom to a chosen size, or by a factor of what shows now. */
  zoom: (to: { size?: number; by?: number }, at?: { x: number; y: number }) => void;
  /** Bring a page to the top. */
  go: (page: number) => void;
  close: () => void;
}

interface Page {
  n: number;
  el: HTMLDivElement;
  near: boolean;
  zoom: number; // zoom it was last drawn at, 0 = not drawn
  drawing: { cancel: () => void } | null;
}

const MIN = 0.2;
const MAX = 5;
const SIDES = 24; // the margin left and right of a page, see .pdf-pages
const MAX_PIXELS = 16_000_000; // per page; more is slow and some systems refuse it

export async function showPdf(o: {
  doc: pdfjs.PDFDocumentProxy;
  host: HTMLElement;
  scroller: HTMLElement;
  bar: HTMLElement;
  zoom: number;
  start?: Place;
  onPage: (n: number) => void;
  /** The size shown now, and the size the reader chose (they differ in a narrow pane). */
  onZoom: (shown: number, chosen: number) => void;
  onPlace: (p: Place) => void;
}): Promise<PdfPages> {
  const { doc, host, scroller, bar } = o;
  let chosen = o.zoom; // what the reader picked in a roomy window
  let zoom = o.zoom; // what shows
  let alive = true;
  let sharpen: number | undefined;
  let frame = 0;

  const size = (el: HTMLElement, v: { width: number; height: number }) => {
    el.style.width = `calc(${v.width}px * var(--zoom))`;
    el.style.height = `calc(${v.height}px * var(--zoom))`;
    el.dataset.size = `${v.width}x${v.height}`;
  };
  const setZoomVar = () => ["--zoom", "--scale-factor", "--total-scale-factor"].forEach((k) => host.style.setProperty(k, String(zoom)));

  // Until a page has been seen it is given the size of the first one.
  const first = (await doc.getPage(1)).getViewport({ scale: 1 });
  const room = () => (scroller.clientWidth - SIDES) / first.width;
  zoom = Math.min(chosen, Math.max(MIN, room()));
  setZoomVar();
  const pages: Page[] = Array.from({ length: doc.numPages }, (_, i) => {
    const el = document.createElement("div");
    el.className = "pdf-page";
    el.dataset.page = String(i + 1);
    size(el, first);
    return { n: i + 1, el, near: false, zoom: 0, drawing: null };
  });
  host.replaceChildren(...pages.map((p) => p.el));

  /** The page at a height on screen, and how far into it that is. */
  const spot = (y: number, x: number) => {
    let lo = 0;
    for (let hi = pages.length; hi - lo > 1; ) {
      const mid = (lo + hi) >> 1;
      if (pages[mid].el.getBoundingClientRect().top <= y) lo = mid;
      else hi = mid;
    }
    const r = pages[lo].el.getBoundingClientRect();
    return { page: lo + 1, y: (y - r.top) / r.height, x: (x - r.left) / r.width };
  };
  const bring = (p: { page?: number; y?: number; x?: number }, y: number, x: number) => {
    const el = pages[Math.min(pages.length, Math.max(1, p.page ?? 1)) - 1].el;
    let r = el.getBoundingClientRect();
    // Whole pixels: WebKit drops the fraction, which would creep upwards at every visit.
    scroller.scrollTop = Math.round(scroller.scrollTop + r.top + (p.y ?? 0) * r.height - y);
    r = el.getBoundingClientRect();
    scroller.scrollLeft = Math.round(scroller.scrollLeft + r.left + (p.x ?? 0) * r.width - x);
  };
  const edges = () => {
    const r = scroller.getBoundingClientRect();
    return { top: r.top + bar.offsetHeight, left: r.left, midY: r.top + r.height / 2, midX: r.left + scroller.clientWidth / 2 };
  };
  const holding = (change: () => void) => {
    const e = edges();
    const p = spot(e.top, e.midX);
    change();
    bring(p, e.top, e.midX);
  };

  const clear = (p: Page) => {
    p.drawing?.cancel();
    p.drawing = null;
    p.zoom = 0;
    p.el.replaceChildren();
  };
  const draw = async (p: Page) => {
    if (!alive || !p.near || p.zoom === zoom) return;
    p.drawing?.cancel();
    const at = (p.zoom = zoom);
    const current = () => alive && p.near && p.zoom === at;
    const page = await doc.getPage(p.n);
    if (!current()) return;
    const v1 = page.getViewport({ scale: 1 });
    if (p.el.dataset.size !== `${v1.width}x${v1.height}`) holding(() => size(p.el, v1));
    const vp = page.getViewport({ scale: at });
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (vp.width * vp.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(vp.width * dpr);
    canvas.height = Math.floor(vp.height * dpr);
    const job = page.render({ canvas, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
    p.drawing = job;
    const ok = await job.promise.then(
      () => true,
      () => false,
    );
    if (!ok || !current()) return;
    p.drawing = null;
    const old = p.el.querySelector("canvas"); // the previous zoom's picture shows until now
    if (old) old.replaceWith(canvas);
    else p.el.prepend(canvas);
    if (p.el.querySelector(".textLayer")) return; // it scales by itself
    const text = document.createElement("div");
    text.className = "textLayer";
    p.el.appendChild(text);
    await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: vp }).render().catch(() => undefined);
  };

  const report = () => {
    frame = 0;
    if (!alive || !host.isConnected) return;
    const e = edges();
    o.onPage(spot(e.top + (scroller.clientHeight - bar.offsetHeight) / 3, e.midX).page);
    o.onPlace(scroller.scrollTop < 4 ? { page: 1, y: 0, x: 0.5 } : spot(e.top, e.midX));
  };
  const onScroll = () => {
    if (!frame) frame = requestAnimationFrame(report);
  };

  const rezoom = (to: number, x: number, y: number) => {
    to = Math.min(MAX, Math.max(MIN, to));
    if (Math.abs(to - zoom) < 0.001) return;
    const p = spot(y, x);
    zoom = to;
    setZoomVar();
    bring(p, y, x);
    o.onZoom(zoom, chosen);
    window.clearTimeout(sharpen);
    sharpen = window.setTimeout(() => pages.forEach((p) => p.near && void draw(p)), 160);
  };

  // When the pane gets narrow (the board or the side panel opens) the page
  // shrinks to fit; when there is room again, the chosen size comes back.
  let width = scroller.clientWidth;
  const seen = () => scroller.style.setProperty("--seen", `${scroller.clientWidth}px`);
  const ro = new ResizeObserver(() => {
    if (!alive || scroller.clientWidth === width || !scroller.clientWidth) return;
    width = scroller.clientWidth;
    seen(); // the bar is as wide as the pane, even beside a wider page
    const e = edges();
    rezoom(Math.min(chosen, room()), e.midX, e.top);
  });
  ro.observe(scroller);
  seen();
  o.onZoom(zoom, chosen);

  const e = edges();
  if (o.start?.page && (o.start.page > 1 || (o.start.y ?? 0) > 0)) bring({ x: 0.5, ...o.start }, e.top, e.midX);
  else {
    scroller.scrollTop = 0;
    scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
  }
  report();
  scroller.addEventListener("scroll", onScroll, { passive: true });

  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        const p = pages[Number((en.target as HTMLElement).dataset.page) - 1];
        p.near = en.isIntersecting;
        if (p.near) void draw(p);
        else if (p.zoom) clear(p);
      }
    },
    { root: scroller, rootMargin: "900px 400px" },
  );
  pages.forEach((p) => io.observe(p.el));

  return {
    zoom: (to, at) => {
      const e = edges();
      const size = Math.min(MAX, Math.max(MIN, to.size ?? zoom * (to.by ?? 1)));
      // In a pane too narrow for the chosen size, zooming is only for now.
      if (chosen <= room() || size > chosen) chosen = size;
      rezoom(size, at?.x ?? e.midX, at?.y ?? e.midY);
      o.onZoom(zoom, chosen);
    },
    go: (page) => {
      const e = edges();
      bring({ page, y: 0, x: 0.5 }, e.top, e.midX);
    },
    close: () => {
      alive = false;
      window.clearTimeout(sharpen);
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      scroller.style.removeProperty("--seen");
      pages.forEach((p) => p.drawing?.cancel());
      pages.forEach((p) => p.el.remove());
    },
  };
}
