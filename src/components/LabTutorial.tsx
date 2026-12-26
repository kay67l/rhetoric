import { useEffect, useState } from "react";
import { Check, Clapperboard, Copy, GraduationCap, Loader2, X } from "lucide-react";
import { doneOf, guidePrompt, hasGuide, loadTicks, readGuide, saveTick, type Guide } from "../labGuide";
import { renderMarkdown } from "../markdown";

export interface LabInfo {
  id: string;
  title: string;
  about: string;
  url: string;
}

const line = (md: string) => {
  const html = renderMarkdown(md).html.trim();
  return html.replace(/^<p[^>]*>([\s\S]*)<\/p>$/, "$1");
};

/** How to use one lab to the fullest: steps to tick, everything it can do, and things to try. */
export default function LabTutorial({ lab, vaultPath, refreshKey, onAsk, onVideo, onClose }: { lab: LabInfo; vaultPath: string; refreshKey: number; onAsk: (p: string) => void; onVideo?: () => void; onClose?: () => void }) {
  const [guide, setGuide] = useState<Guide | null | undefined>(undefined);
  const [ticks, setTicks] = useState<string[]>([]);
  const [asked, setAsked] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    setGuide(undefined);
    setOpen(new Set());
    setAsked(false);
    void loadTicks().then((t) => setTicks(t[lab.id] ?? []));
  }, [lab.id]);
  useEffect(() => {
    let alive = true;
    const look = () => void readGuide(lab.id).then((g) => alive && setGuide(g));
    look();
    // the agent is writing one
    const id = asked ? window.setInterval(look, 1500) : 0;
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [lab.id, refreshKey, asked]);

  const n = guide ? doneOf(guide, ticks) : null;
  return (
    <aside className="lab-guide" key={lab.id}>
      <div className="lab-guide-head">
        <GraduationCap size={16} /> <b>{onClose ? "Tutorial" : lab.title}</b>
        <div className="spacer" />
        {n && n.of > 0 && (
          <span className="saved">
            {n.done} of {n.of} done
          </span>
        )}
        {onClose && (
          <button className="icon-btn" title="Hide the tutorial" onClick={onClose}>
            <X size={15} />
          </button>
        )}
      </div>
      {n && n.of > 0 && (
        <div className="lab-bar">
          <i style={{ width: `${(100 * n.done) / n.of}%` }} />
        </div>
      )}
      <div className="lab-guide-body">
        {guide === null && (
          <div className="lab-guide-none">
            <p>{asked ? "Your agent is writing it. It shows here when it is saved." : "There is no tutorial for this lab yet, because you added it yourself."}</p>
            {asked ? (
              <Loader2 size={18} className="spin" />
            ) : (
              <button
                className="btn small primary"
                onClick={() => {
                  setAsked(true);
                  onAsk(guidePrompt(vaultPath, lab));
                }}
              >
                Ask the agent for one
              </button>
            )}
          </div>
        )}
        {guide && (
          <p className="lab-guide-for">
            {guide.about && (
              <>
                Good for {guide.about}.{" "}
              </>
            )}
            {guide.minutes && <span className="saved">About {guide.minutes} minutes for the first steps.</span>}
          </p>
        )}
        {onVideo && (
          <button className="btn small primary" onClick={onVideo}>
            <Clapperboard size={13} /> Make a video
          </button>
        )}
        {guide?.parts.map((p) => (
          <section key={p.title}>
            <h3>{p.title}</h3>
            {p.words && <div className="lab-words" dangerouslySetInnerHTML={{ __html: renderMarkdown(p.words).html }} />}
            <ul className={p.items.some((i) => i.tick) ? "ticks" : ""}>
              {p.items.map((i) => {
                const done = ticks.includes(i.key);
                const body = <span dangerouslySetInnerHTML={{ __html: line(i.text) }} />;
                return (
                  <li key={i.key} className={done ? "done" : ""}>
                    {i.tick ? (
                      <label>
                        <input type="checkbox" checked={done} onChange={(e) => void saveTick(lab.id, i.key, e.target.checked).then((t) => setTicks(t[lab.id] ?? []))} />
                        {body}
                      </label>
                    ) : (
                      body
                    )}
                    <Commands text={i.text} />
                    {i.see &&
                      (open.has(i.key) ? (
                        <div className="lab-see" dangerouslySetInnerHTML={{ __html: line(i.see) }} />
                      ) : (
                        <button className="linkish" onClick={() => setOpen(new Set([...open, i.key]))}>
                          Show what you should see
                        </button>
                      ))}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {guide && (
          <button className="btn small lab-more" onClick={() => onAsk(`I am working in the lab "${lab.title}"${lab.url ? ` (${lab.url})` : ""}. Set me one new experiment there that fits what I am studying now, with numbers that I can work out first. Give me only the task and wait for my answer, then tell me what I should see and why.`)}>
            Ask the agent for another experiment
          </button>
        )}
        {!hasGuide(lab.id) && guide && <p className="saved">Written by your agent: check anything that looks odd.</p>}
      </div>
    </aside>
  );
}

/** Lines for the terminal are easier to copy than to type. */
function Commands({ text }: { text: string }) {
  const [copied, setCopied] = useState("");
  const list = [...text.matchAll(/`((?:sudo|uvx|dnf) [^`]+)`/g)].map((m) => m[1]);
  return (
    <>
      {list.map((c) => (
        <button
          key={c}
          className="btn small ghost"
          onClick={() => {
            void navigator.clipboard.writeText(c);
            setCopied(c);
            window.setTimeout(() => setCopied(""), 1500);
          }}
        >
          {copied === c ? <Check size={12} /> : <Copy size={12} />} {copied === c ? "Copied" : "Copy the command"}
        </button>
      ))}
    </>
  );
}
