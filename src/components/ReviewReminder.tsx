import { useEffect } from "react";
import type { Track } from "../api";
import { buddySay } from "../buddy";
import { dueSummary, loadPlan } from "../reviewPlan";
import { whenArrived } from "../splash";
import { today } from "../study";

/** Once a day (when the app opens, then checked hourly), say what is due for review. */
export default function ReviewReminder({ tracks, onOpenReview }: { tracks: Track[]; onOpenReview: () => void }) {
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const day = today();
      if (localStorage.getItem("rhetoric.reminded") === day || document.querySelector(".checkin")) return;
      const s = dueSummary(await loadPlan(tracks));
      if (!alive || s.total === s.fresh) return; // new cards alone can wait
      localStorage.setItem("rhetoric.reminded", day);
      const parts = [s.topics && `a short quiz on ${s.topics} finished topic${s.topics > 1 ? "s" : ""}`, s.cards && `${s.cards} flashcard${s.cards > 1 ? "s" : ""}`, s.questions && `${s.questions} question${s.questions > 1 ? "s" : ""}`, s.mistakes && `${s.mistakes} mistake${s.mistakes > 1 ? "s" : ""}`].filter(Boolean).join(", ");
      buddySay(`Review due today: ${parts}. Practice → Review.`, "wow", 12000);
      if (!document.hasFocus()) {
        try {
          const n = new Notification("Rhetoric: review due today", { body: parts });
          n.onclick = () => {
            window.focus();
            onOpenReview();
          };
        } catch {
          /* notifications unavailable */
        }
      }
    };
    let first = 0;
    const off = whenArrived(() => (first = window.setTimeout(() => void check(), 6000))); // after Bit's greeting
    const id = window.setInterval(() => void check(), 3600_000);
    return () => {
      alive = false;
      off();
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [tracks]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
