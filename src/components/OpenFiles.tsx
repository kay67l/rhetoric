import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { extOf, stem, trackOf, type Track } from "../api";

/** The files you have open, side by side like in a browser. */
export default function OpenFiles({ files, current, tracks, onOpen, onClose }: { files: string[]; current: string | null; tracks: Track[]; onOpen: (rel: string) => void; onClose: (rel: string) => void }) {
  const on = useRef<HTMLDivElement>(null);
  useEffect(() => {
    on.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, files.length]);
  if (!files.length) return null;
  return (
    <div className="open-files" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
      {files.map((rel) => (
        <div
          key={rel}
          ref={rel === current ? on : undefined}
          className={`open-file ${rel === current ? "on" : ""}`}
          title={rel}
          onClick={() => onOpen(rel)}
          onMouseDown={(e) => e.button === 1 && e.preventDefault()}
          onAuxClick={(e) => e.button === 1 && onClose(rel)}
        >
          <span className="dot" style={{ background: trackOf(tracks, rel)?.colour }} />
          <span className="open-name">{stem(rel).replace(/\.[a-z0-9]{1,6}$/i, "")}</span>
          {!["md", "markdown", ""].includes(extOf(rel)) && <small>{extOf(rel) === "canvas" ? "map" : extOf(rel)}</small>}
          <button className="icon-btn" title="Close (or click with the middle button)" onClick={(e) => (e.stopPropagation(), onClose(rel))}>
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}
