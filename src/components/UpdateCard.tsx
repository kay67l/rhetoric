import { useEffect, useState } from "react";
import { ArrowDownToLine, RotateCw, X } from "lucide-react";
import Md from "./Md";
import { download, install, notNow, skipVersion, useUpdate, watchForUpdates } from "../updates";

/** "A new version is out. Do you want it?" */
export default function UpdateCard() {
  const u = useUpdate();
  const [clear, setClear] = useState(true);
  useEffect(watchForUpdates, []);
  // Never on top of the check-in or a quiz.
  useEffect(() => {
    if (u.stage === "none") return;
    const look = () => setClear(!document.querySelector(".checkin, .calm, .quiz, #splash"));
    look();
    const id = window.setInterval(look, 1000);
    return () => window.clearInterval(id);
  }, [u.stage]);
  if (u.stage === "none" || u.away || !clear) return null;

  return (
    <section className="update-card" role="dialog" aria-label="New version of Rhetoric">
      <header>
        <h2>{u.stage === "ready" ? `Rhetoric ${u.version} is downloaded` : u.stage === "installing" ? `Installing Rhetoric ${u.version}` : `Rhetoric ${u.version} is out`}</h2>
        {(u.stage === "found" || u.stage === "ready") && (
          <button className="icon-btn" title={u.stage === "found" ? "Not now" : "Later"} onClick={notNow}>
            <X size={15} />
          </button>
        )}
      </header>
      {u.stage === "found" && (
        <>
          <p>Do you want to update? Your notes stay as they are.</p>
          {u.notes.trim() && (
            <div className="update-notes">
              <Md text={u.notes} />
            </div>
          )}
        </>
      )}
      {u.stage === "downloading" && (
        <>
          <p>Downloading. You can keep working.</p>
          <div className="update-bar" role="progressbar" aria-valuenow={u.share} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${Math.max(3, u.share)}%` }} />
          </div>
        </>
      )}
      {u.stage === "ready" && (
        <p>
          Rhetoric closes and opens again as the new version. Your notes are saved, but anything an agent is doing right now stops.
          {u.kind === "rpm" && " Fedora will ask for your password."}
        </p>
      )}
      {u.stage === "installing" && <p>{u.kind === "rpm" ? "Type your password when Fedora asks for it. " : ""}Rhetoric opens again by itself in a moment.</p>}
      {u.error && <p className="update-error">{u.error}</p>}
      {u.stage === "found" && (
        <div className="update-actions">
          <button className="btn primary" onClick={() => void download()}>
            <ArrowDownToLine size={15} /> Update
          </button>
          <button className="btn" onClick={notNow}>
            Not now
          </button>
          <button className="linkish" onClick={skipVersion}>
            Skip this version
          </button>
        </div>
      )}
      {u.stage === "ready" && (
        <div className="update-actions">
          <button className="btn primary" onClick={() => void install()}>
            <RotateCw size={15} /> Restart and install
          </button>
          <button className="btn" onClick={notNow}>
            Later
          </button>
        </div>
      )}
    </section>
  );
}
