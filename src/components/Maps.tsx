import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { Track } from "../api";
import { boxOf, colorOf, listMaps, mapFor, type ConceptMap, type MapFile } from "../maps";
import { TrackDot } from "./Sidebar";

/** A map, very small. */
function Mini({ map }: { map: ConceptMap }) {
  const boxes = new Map(map.ideas.map((i) => [i.id, boxOf(i)]));
  const all = [...boxes.values(), ...map.groups];
  if (!all.length) return <svg aria-hidden />;
  const [x0, y0] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))];
  const [w, h] = [Math.max(...all.map((b) => b.x + b.w)) - x0, Math.max(...all.map((b) => b.y + b.h)) - y0];
  const pad = Math.max(w, h * 1.7) * 0.07 + 20;
  const c = (id: string) => {
    const b = boxes.get(id);
    return b && { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  };
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${w + 2 * pad} ${h + 2 * pad}`} aria-hidden>
      {map.groups.map((g) => (
        <rect key={g.id} x={g.x} y={g.y} width={g.w} height={g.h} rx={16} fill={colorOf(g.color) ?? "var(--muted)"} fillOpacity={0.12} />
      ))}
      {map.arrows.map((a) => {
        const [p, q] = [c(a.from), c(a.to)];
        return p && q ? <line key={a.id} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="var(--muted)" strokeWidth={a.strong ? 5 : 3} strokeOpacity={0.6} /> : null;
      })}
      {map.ideas.map((i) => {
        const b = boxes.get(i.id)!;
        return <rect key={i.id} x={b.x} y={b.y} width={b.w} height={b.h} rx={11} fill={colorOf(i.color) ?? (i.main ? "var(--accent)" : "var(--panel)")} stroke={colorOf(i.color) ?? "var(--accent)"} strokeWidth={3} />;
      })}
    </svg>
  );
}

const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;

/** The maps of one Track, or of all of them. */
export default function Maps({ tracks, track, refreshKey, onOpen }: { tracks: Track[]; track?: Track; refreshKey: number; onOpen: (rel: string) => void }) {
  const [maps, setMaps] = useState<{ t: Track; list: MapFile[] }[] | null>(null);
  const [title, setTitle] = useState("");
  const [into, setInto] = useState(track?.id ?? tracks[0]?.id ?? "");
  useEffect(() => {
    let alive = true;
    void Promise.all((track ? [track] : tracks).map(async (t) => ({ t, list: await listMaps(t) }))).then((m) => alive && setMaps(m));
    return () => {
      alive = false;
    };
  }, [track, tracks, refreshKey]);
  const some = maps?.filter((m) => m.list.length) ?? [];
  return (
    <div className="maps">
      <p className="maps-why">
        Close the book and draw how a topic hangs together: a few words for each idea, arrows for what causes what, a box round what belongs together. Then your agent asks about the weak links. It never draws the map for you, because drawing it is how you learn it.
      </p>
      <form
        className="maps-new"
        onSubmit={(e) => {
          e.preventDefault();
          const t = track ?? tracks.find((x) => x.id === into);
          if (title.trim() && t) void mapFor({ track: t, title: title.trim() }).then(onOpen);
        }}
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A chapter or topic, for example: Newton's laws" aria-label="What the map is about" maxLength={80} />
        {!track && (
          <select value={into} onChange={(e) => setInto(e.target.value)} aria-label="Track">
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        <button className="btn primary" disabled={!title.trim()}>
          <Plus size={15} /> New map
        </button>
      </form>
      {some.map(({ t, list }) => (
        <section key={t.id}>
          {!track && (
            <div className="section-title">
              <TrackDot track={t} /> {t.name}
            </div>
          )}
          <div className="maps-grid">
            {list.map((m) => (
              <button key={m.rel} className="maps-card" onClick={() => onOpen(m.rel)}>
                <Mini map={m.map} />
                <div>
                  <b>{m.name}</b>
                  <small>
                    {n(m.map.ideas.length, "idea")}, {n(m.map.arrows.length, "arrow")}
                  </small>
                  {m.open > 0 && <small className="open">{n(m.open, "open question")}</small>}
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}
      {maps && !some.length && <div className="empty">No maps yet. Type a topic above to draw your first one.</div>}
    </div>
  );
}
