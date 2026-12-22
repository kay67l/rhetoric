import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import QRCode from "qrcode";
import { Bot, Eraser, FilePlus2, Highlighter, Pen, Redo2, Smartphone, Trash2, Undo2, X } from "lucide-react";
import { api, type Entry, type Track } from "../api";
import { buddySay } from "../buddy";
import { isWindows } from "../platform";

/** Handwriting pages. Works with a pen tablet (pressure), touch or mouse, and
 *  with a phone used as a writing pad over Wi-Fi. Pages are saved as SVG in the
 *  Track's ink/ folder (they open in Obsidian too); "Send to agent" also saves
 *  a PNG the agent can look at. */

type Pt = [number, number, number]; // x, y in page units (page is 1000 wide), pressure
interface Stroke {
  id: string;
  color: string;
  width: number;
  tool: "pen" | "hl";
  pts: Pt[];
  from?: "phone";
}
type Bg = "lines" | "grid" | "blank";

const COLOURS = ["#1d1d1f", "#2459d6", "#d63b3b", "#1f9d55", "#c58a1c", "#8a4fd6", "#0aa5b8", "#e05aa0"];
const META = /<metadata id="rhetoric-ink"><!\[CDATA\[([\s\S]*?)\]\]><\/metadata>/;

const inkDir = (t?: Track) => (t?.rel ? `${t.rel}/ink` : "ink");
const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};

function strokeWidth(s: Stroke, p: number) {
  return s.tool === "hl" ? s.width * 6 : s.width * (0.5 + p);
}

function paint(ctx: CanvasRenderingContext2D, s: Stroke, scale: number, offY: number) {
  const p = s.pts;
  if (!p.length) return;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = s.tool === "hl" ? 0.3 : 1;
  if (p.length === 1) {
    ctx.beginPath();
    ctx.arc(p[0][0] * scale, (p[0][1] - offY) * scale, (strokeWidth(s, p[0][2]) * scale) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    ctx.lineWidth = strokeWidth(s, b[2]) * scale;
    ctx.beginPath();
    if (i > 1) {
      // smooth through midpoints
      const z = p[i - 2];
      ctx.moveTo(((z[0] + a[0]) / 2) * scale, ((z[1] + a[1]) / 2 - offY) * scale);
      ctx.quadraticCurveTo(a[0] * scale, (a[1] - offY) * scale, ((a[0] + b[0]) / 2) * scale, ((a[1] + b[1]) / 2 - offY) * scale);
    } else {
      ctx.moveTo(a[0] * scale, (a[1] - offY) * scale);
      ctx.lineTo(((a[0] + b[0]) / 2) * scale, ((a[1] + b[1]) / 2 - offY) * scale);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function toSvg(strokes: Stroke[], bg: Bg) {
  const h = Math.max(1400, ...strokes.flatMap((s) => s.pts.map((p) => p[1] + 60)));
  const lines =
    bg === "blank"
      ? ""
      : Array.from({ length: Math.floor(h / 40) }, (_, i) => `<line x1="0" x2="1000" y1="${(i + 1) * 40}" y2="${(i + 1) * 40}" stroke="#e6ebf2" stroke-width="1"/>`).join("") +
        (bg === "grid" ? Array.from({ length: 25 }, (_, i) => `<line y1="0" y2="${h}" x1="${(i + 1) * 40}" x2="${(i + 1) * 40}" stroke="#e6ebf2" stroke-width="1"/>`).join("") : "");
  const paths = strokes
    .map((s) => {
      const d = s.pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
      const avg = s.pts.reduce((n, p) => n + p[2], 0) / Math.max(1, s.pts.length);
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${strokeWidth(s, avg).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${s.tool === "hl" ? ' opacity="0.3"' : ""}/>`;
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${Math.ceil(h)}" width="1000" height="${Math.ceil(h)}">
<metadata id="rhetoric-ink"><![CDATA[${JSON.stringify({ v: 1, bg, strokes })}]]></metadata>
<rect width="1000" height="${Math.ceil(h)}" fill="#fdfdfb"/>
${lines}
${paths}
</svg>
`;
}

interface InkProps {
  track?: Track;
  refreshKey: number;
  onAsk: (p: string, t?: Track) => void;
  /** Work on this one page only (e.g. the working for one question); hides the page list. */
  page?: string;
  /** Called with the saved PNG (path relative to the Track) instead of the default "check my work" prompt. */
  onPng?: (pngLocal: string) => void | Promise<void>;
  sendLabel?: string;
}

export default function Ink({ track, refreshKey, onAsk, page, onPng, sendLabel }: InkProps) {
  const dir = inkDir(track);
  const [pages, setPages] = useState<string[]>([]);
  const [rel, setRel] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [tool, setTool] = useState<"pen" | "hl" | "eraser">("pen");
  const [colour, setColour] = useState(COLOURS[0]);
  const [width, setWidth] = useState(2.2);
  const [bg, setBg] = useState<Bg>("lines");
  const [offY, setOffY] = useState(0);
  const [phone, setPhone] = useState<{ url: string; qr: string } | null>(null);
  const [phoneErr, setPhoneErr] = useState("");
  const [phoneLinked, setPhoneLinked] = useState(false);
  const [saved, setSaved] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const cur = useRef<Stroke | null>(null);
  const live = useRef<Map<string, Stroke>>(new Map());
  const penSeen = useRef(false);
  const dirty = useRef(false);
  const st = useRef({ strokes, bg, rel });
  st.current = { strokes, bg, rel };

  // page list
  const loadPages = useCallback(
    () =>
      api
        .listTree(dir)
        .then((es: Entry[]) => es.filter((e) => !e.is_dir && /\.ink\.svg$/i.test(e.name)).map((e) => e.rel).sort().reverse())
        .catch(() => [] as string[]),
    [dir],
  );
  useEffect(() => {
    if (page) {
      setRel(page);
      return;
    }
    loadPages().then((ps) => {
      setPages(ps);
      setRel((r) => (r && ps.includes(r) ? r : ps[0] ?? `${dir}/ink-${stamp()}.ink.svg`));
    });
  }, [loadPages, refreshKey, dir, page]);

  // open a page
  useEffect(() => {
    if (!rel) return;
    setRedo([]);
    setOffY(0);
    api
      .readText(rel)
      .then((t) => {
        const m = META.exec(t);
        const d = m ? (JSON.parse(m[1]) as { strokes: Stroke[]; bg?: Bg }) : { strokes: [] };
        setStrokes(d.strokes ?? []);
        setBg(d.bg ?? "lines");
      })
      .catch(() => setStrokes([]));
  }, [rel]);

  const save = useCallback(async () => {
    const { strokes: s, bg: b, rel: r } = st.current;
    if (!r || !dirty.current) return;
    dirty.current = false;
    await api.writeText(r, toSvg(s, b));
    setSaved("saved");
    if (!pages.includes(r)) setPages((p) => [r, ...p]);
  }, [pages]);

  // autosave a moment after the last change
  useEffect(() => {
    if (!dirty.current) return;
    setSaved("…");
    const id = window.setTimeout(() => void save(), 900);
    return () => window.clearTimeout(id);
  }, [strokes, bg, save]);
  useEffect(() => () => void save(), [rel]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (s: Stroke[]) => {
    dirty.current = true;
    setStrokes(s);
  };

  // drawing
  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const scale = w / 1000;
    ctx.fillStyle = "#fdfdfb";
    ctx.fillRect(0, 0, w, h);
    if (bg !== "blank") {
      ctx.strokeStyle = "#e6ebf2";
      ctx.lineWidth = 1;
      for (let y = 40 - (offY % 40); y < h / scale; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y * scale);
        ctx.lineTo(w, y * scale);
        ctx.stroke();
      }
      if (bg === "grid")
        for (let x = 40; x < 1000; x += 40) {
          ctx.beginPath();
          ctx.moveTo(x * scale, 0);
          ctx.lineTo(x * scale, h);
          ctx.stroke();
        }
    }
    strokes.forEach((s) => paint(ctx, s, scale, offY));
    live.current.forEach((s) => paint(ctx, s, scale, offY));
    if (cur.current) paint(ctx, cur.current, scale, offY);
  }, [strokes, bg, offY]);

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(draw);
    if (canvas.current) ro.observe(canvas.current);
    return () => ro.disconnect();
  }, [draw]);

  const toPt = (e: PointerEvent | React.PointerEvent): Pt => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    const scale = c.clientWidth / 1000;
    const pressure = e.pointerType === "pen" ? e.pressure || 0.5 : 0.5;
    return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale + offY, pressure];
  };

  const eraseAt = (p: Pt) => {
    const hit = strokes.filter((s) => s.pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 10 + s.width * 2));
    if (hit.length) change(strokes.filter((s) => !hit.includes(s)));
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "pen") penSeen.current = true;
    if (penSeen.current && e.pointerType === "touch") return; // palm rejection
    if (e.button === 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // pen's eraser end, or the eraser tool
    if (tool === "eraser" || e.buttons === 32) {
      cur.current = { id: "eraser", color: "", width: 0, tool: "pen", pts: [] };
      eraseAt(toPt(e));
      return;
    }
    cur.current = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, color: colour, width, tool: tool === "hl" ? "hl" : "pen", pts: [toPt(e)] };
    draw();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = cur.current;
    if (!s) return;
    const evs = (e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) as PointerEvent[];
    if (s.id === "eraser") {
      eraseAt(toPt(e));
      return;
    }
    evs.forEach((ev) => s.pts.push(toPt(ev)));
    draw();
  };
  const up = () => {
    const s = cur.current;
    cur.current = null;
    if (!s || s.id === "eraser") return;
    change([...strokes, s]);
    setRedo([]);
  };

  // phone link events
  useEffect(() => {
    const un = listen<{ type: string; stroke?: Stroke; url?: string }>("ink://phone", (e) => {
      const ev = e.payload;
      if (ev.type === "server") return; // server started; no phone yet
      setPhoneLinked((was) => {
        if (!was) buddySay("Phone linked. Write on it and I'll copy it here.", "wow");
        return true;
      });
      if (ev.type === "live" && ev.stroke) {
        live.current.set(ev.stroke.id, { ...ev.stroke, from: "phone" });
        draw();
      } else if (ev.type === "stroke" && ev.stroke) {
        live.current.delete(ev.stroke.id);
        dirty.current = true;
        setStrokes((s) => [...s, { ...ev.stroke!, from: "phone" }]);
      } else if (ev.type === "undo") {
        dirty.current = true;
        setStrokes((s) => {
          const i = s.map((x) => x.from).lastIndexOf("phone");
          return i < 0 ? s : [...s.slice(0, i), ...s.slice(i + 1)];
        });
      } else if (ev.type === "clear") {
        dirty.current = true;
        setStrokes((s) => s.filter((x) => x.from !== "phone"));
      }
    });
    return () => void un.then((f) => f());
  }, [draw]);

  const linkPhone = async () => {
    setPhoneErr("");
    try {
      const url = await api.inkServerStart();
      setPhone({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }) });
    } catch (e) {
      setPhoneErr(String((e as Error).message ?? e));
      setPhone({ url: "", qr: "" });
    }
  };

  const sendToAgent = async () => {
    if (!rel) return;
    dirty.current = true;
    await save();
    // render the whole page to PNG for the agent
    const h = Math.max(800, ...strokes.flatMap((s) => s.pts.map((p) => p[1] + 60)));
    const c = document.createElement("canvas");
    c.width = 1400;
    c.height = Math.round(h * 1.4);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    strokes.forEach((s) => paint(ctx, s, 1.4, 0));
    const png = rel.replace(/\.ink\.svg$/i, ".png");
    const b64 = c.toDataURL("image/png").split(",")[1];
    await api.writeBase64(png, b64);
    const local = track?.rel ? png.slice(track.rel.length + 1) : png;
    if (onPng) {
      await onPng(local);
      return;
    }
    buddySay("Sent your page to the agent. Let's see.", "think");
    onAsk(`Look at my handwritten work in the image ${local}. Read it carefully (it's maths/working written by hand), write out what I wrote in clean form, then check it step by step against my notes and sources. Tell me where I went wrong, if anywhere, without giving the full solution unless I ask.`, track);
  };

  const name = rel ? rel.split("/").pop()!.replace(/\.ink\.svg$/i, "") : "";

  return (
    <div className="ink">
      <div className="ink-bar">
        <div className="segmented">
          <button className={tool === "pen" ? "on" : ""} onClick={() => setTool("pen")} title="Pen">
            <Pen size={14} />
          </button>
          <button className={tool === "hl" ? "on" : ""} onClick={() => setTool("hl")} title="Highlighter">
            <Highlighter size={14} />
          </button>
          <button className={tool === "eraser" ? "on" : ""} onClick={() => setTool("eraser")} title="Eraser (removes whole strokes)">
            <Eraser size={14} />
          </button>
        </div>
        <div className="ink-colours">
          {COLOURS.map((c) => (
            <button key={c} className={colour === c ? "on" : ""} style={{ background: c }} title="Pen colour" onClick={() => (setColour(c), tool === "eraser" && setTool("pen"))} />
          ))}
          <label className={`ink-custom ${COLOURS.includes(colour) ? "" : "on"}`} title="Any colour" style={COLOURS.includes(colour) ? undefined : { background: colour }}>
            <input type="color" value={colour} onChange={(e) => (setColour(e.target.value), tool === "eraser" && setTool("pen"))} />
          </label>
        </div>
        <div className="segmented">
          {[1.2, 2.2, 4].map((w, i) => (
            <button key={w} className={width === w ? "on" : ""} onClick={() => setWidth(w)}>
              {["S", "M", "L"][i]}
            </button>
          ))}
        </div>
        <button className="icon-btn" disabled={!strokes.length} onClick={() => (setRedo([strokes[strokes.length - 1], ...redo]), change(strokes.slice(0, -1)))} title="Undo (Ctrl+Z)">
          <Undo2 size={16} />
        </button>
        <button className="icon-btn" disabled={!redo.length} onClick={() => (change([...strokes, redo[0]]), setRedo(redo.slice(1)))} title="Redo">
          <Redo2 size={16} />
        </button>
        <select value={bg} onChange={(e) => ((dirty.current = true), setBg(e.target.value as Bg))} title="Paper">
          <option value="lines">Lined</option>
          <option value="grid">Grid</option>
          <option value="blank">Blank</option>
        </select>
        <div className="spacer" />
        <span className="saved">{saved}</span>
        <button className={`btn small ${phoneLinked ? "primary" : ""}`} onClick={linkPhone} title="Write on your phone and see it here">
          <Smartphone size={13} /> {phoneLinked ? "Phone linked" : "Use my phone"}
        </button>
        <button className="btn small primary" disabled={!strokes.length} onClick={() => void sendToAgent()}>
          <Bot size={13} /> {sendLabel ?? "Send to agent"}
        </button>
      </div>
      <div className="ink-body">
        {!page && <div className="ink-pages">
          <button
            className="btn small"
            onClick={() => {
              void save();
              const r = `${dir}/ink-${stamp()}.ink.svg`;
              setRel(r);
              setStrokes([]);
            }}
          >
            <FilePlus2 size={13} /> New page
          </button>
          {(rel && !pages.includes(rel) ? [rel, ...pages] : pages).map((p) => (
            <button key={p} className={`ink-page ${p === rel ? "on" : ""}`} onClick={() => (void save(), setRel(p))}>
              {p.split("/").pop()!.replace(/\.ink\.svg$/i, "")}
            </button>
          ))}
        </div>}
        <div className="ink-canvas-wrap" ref={wrap} onWheel={(e) => setOffY((y) => Math.max(0, y + e.deltaY / ((canvas.current?.clientWidth ?? 1000) / 1000)))}>
          <canvas ref={canvas} className="ink-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          <div className="ink-name">
            {name} · scroll for more paper{offY > 0 ? ` · ${Math.round(offY)}` : ""}
            {strokes.length > 0 && (
              <button className="icon-btn" title="Clear page" onClick={() => change([])}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
      {phone && (
        <div className="overlay" onMouseDown={() => setPhone(null)}>
          <div className="dialog phone-dialog" onMouseDown={(e) => e.stopPropagation()}>
            <div className="row-between" style={{ margin: 0 }}>
              <h2 style={{ margin: 0 }}>Write on your phone</h2>
              <button className="icon-btn" onClick={() => setPhone(null)}>
                <X size={16} />
              </button>
            </div>
            {phoneErr ? (
              <div className="error">{phoneErr}</div>
            ) : (
              <>
                <p className="saved">Phone and laptop must be on the same Wi-Fi. Scan this with your phone's camera; what you write there appears on this page live.</p>
                <img src={phone.qr} alt="QR code" className="qr" />
                <code className="install" style={{ alignSelf: "center" }}>
                  {phone.url}
                </code>
                <p className="saved" style={{ fontSize: 12 }}>
                  The link only works while Rhetoric is open.{" "}
                  {isWindows ? (
                    <>If Windows asks whether Rhetoric may use the network, allow it on private networks.</>
                  ) : (
                    <>If the phone can't connect, Fedora's firewall may be blocking it: <code>sudo firewall-cmd --add-port=8765-8784/tcp</code></>
                  )}
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
