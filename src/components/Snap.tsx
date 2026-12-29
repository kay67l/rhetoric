import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, RotateCw, Smartphone, X } from "lucide-react";
import { buddySay } from "../buddy";
import { loadSettings } from "../settings";
import { dropPhoto, photoUrl, turnPhoto, usePhone, usePhotos, useSnapTarget } from "../snap";
import PhoneLink from "./PhoneLink";

/** Snap an answer on paper with the phone. */
export function SnapButton({ id, label, question }: { id: string; label: string; question: string }) {
  const linked = usePhone();
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState(false); // the phone is ready: say where to look
  useSnapTarget(id, label, question);
  useEffect(() => {
    if (!linked || !open) return;
    setOpen(false);
    buddySay("Your phone is linked. Snap your paper and it lands here.", "wow");
  }, [linked, open]);
  useEffect(() => {
    if (!point) return;
    const t = window.setTimeout(() => setPoint(false), 6000);
    return () => window.clearTimeout(t);
  }, [point]);
  return (
    <>
      <button className="btn small" onClick={() => (linked ? setPoint(true) : setOpen(true))}>{/* no title: its tooltip would lie across the QR code */}
        {linked ? <Smartphone size={13} /> : <Camera size={13} />} {linked ? "Phone ready" : "Snap it from paper"}
      </button>
      {linked && <span className={`saved snap-hint ${point ? "look" : ""}`}>Press the green button on your phone. The photo lands here.</span>}
      {open && (
        <PhoneLink
          page="/snap"
          title="Snap your answer"
          text="Scan this with your phone's camera, on the same Wi-Fi as this laptop. Then take photos of your paper there. They come straight here and aren't kept on your phone."
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const blind = () => {
  const s = loadSettings();
  return s.defaultAgent === "opencode";
};

/** The photos that belong to an answer. */
export function Snaps({ id, locked, hint }: { id: string; /** Look, don't touch. */ locked?: boolean; hint?: boolean }) {
  const rels = usePhotos()[id]?.rels ?? [];
  const [big, setBig] = useState<string | null>(null);
  useEffect(() => {
    if (!big) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setBig(null);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [big]);
  if (!rels.length) return null;
  return (
    <>
      <div className="snaps">
        {rels.map((rel, i) => (
          <Photo key={rel} rel={rel} n={i + 1} onOpen={setBig}>
            {!locked && (
              <>
                <button className="icon-btn" title="Turn it" onClick={() => void turnPhoto(id, rel)}>
                  <RotateCw size={14} />
                </button>
                <button className="icon-btn" title="Leave this photo out" onClick={() => dropPhoto(id, rel)}>
                  <X size={15} />
                </button>
              </>
            )}
          </Photo>
        ))}
      </div>
      {hint && blind() && <p className="saved">OpenCode needs a model that can see pictures, such as DeepSeek V4.1 Flash Free. Big Pickle can't. Type /models in the agent to choose one.</p>}
      {big &&
        createPortal(
          <div className="overlay on-top snap-big" onMouseDown={() => setBig(null)}>
            <img src={big} alt="Your answer on paper" />
          </div>,
          document.body,
        )}
    </>
  );
}

function Photo({ rel, n, onOpen, children }: { rel: string; n: number; onOpen: (url: string) => void; children?: React.ReactNode }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let mine: string | null = null;
    let alive = true;
    void photoUrl(rel).then(
      (u) => (alive ? setUrl((mine = u)) : URL.revokeObjectURL(u)),
      () => undefined,
    );
    return () => {
      alive = false;
      if (mine) URL.revokeObjectURL(mine);
    };
  }, [rel]);
  return (
    <figure className="snap">
      <button className="snap-pic" onClick={() => url && onOpen(url)} title="Look at it closely">
        {url && <img src={url} alt={`Your answer on paper, photo ${n}`} />}
      </button>
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}
