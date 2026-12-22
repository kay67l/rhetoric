import { useEffect, useState } from "react";
import { api, type Track, type TrackSettings } from "../api";

const COLOURS = ["#5B7CFA", "#E0795B", "#3FA37C", "#B26BD6", "#D9A23B", "#3B9FC4", "#D35D8C", "#7A8B3C", "#6B7280"];

type Layer = "sources" | "wiki" | "notes" | "practice";
const LAYERS: { key: Layer; label: string }[] = [
  { key: "sources", label: "Sources (books, PDFs; the agent never edits these)" },
  { key: "wiki", label: "Wiki (pages the agent keeps)" },
  { key: "notes", label: "Your notes" },
  { key: "practice", label: "Questions and practice" },
];
const AUTO = "__auto";

export default function TrackDialog({ track, onSave, onClose }: { track: Track; onSave: (s: TrackSettings) => void; onClose: () => void }) {
  const [name, setName] = useState(track.name);
  const [colour, setColour] = useState(track.colour.toUpperCase());
  const [dirs, setDirs] = useState<string[]>([]);
  const [layers, setLayers] = useState<Record<Layer, string>>({ sources: AUTO, wiki: AUTO, notes: AUTO, practice: AUTO });

  useEffect(() => {
    api.listDirs().then(setDirs).catch(() => setDirs([]));
  }, []);

  // Folders this Track can use: its own, plus shared ones higher up (like a vault-wide concepts/).
  const options = dirs.filter((d) => track.rel === "" || d.startsWith(`${track.rel}/`) || !d.includes("/") || track.rel.startsWith(`${d.split("/")[0]}/`));

  return (
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="dialog"
        style={{ width: "min(540px, 92vw)" }}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          const s: TrackSettings = { name: name.trim() || null, colour, icon: track.icon };
          for (const l of LAYERS) if (layers[l.key] !== AUTO) s[l.key] = layers[l.key];
          onSave(s);
        }}
      >
        <h2>Track settings</h2>
        <div className="field">
          <label>Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Colour</label>
          <div className="swatches">
            {COLOURS.map((c) => (
              <button type="button" key={c} className={`swatch ${colour === c ? "on" : ""}`} style={{ background: c }} onClick={() => setColour(c)} />
            ))}
          </div>
        </div>
        {LAYERS.map((l) => (
          <div className="field" key={l.key}>
            <label>{l.label}</label>
            <select value={layers[l.key]} onChange={(e) => setLayers({ ...layers, [l.key]: e.target.value })}>
              <option value={AUTO}>Keep: {track[l.key] ?? "none"}</option>
              <option value="">None</option>
              {options.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        ))}
        <div className="saved">Agent rules: {track.schema ?? "none found"}</div>
        <div className="row-end">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
