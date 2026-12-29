import { Check, X } from "lucide-react";
import type { Step } from "../steps";
import Md from "./Md";

/** What was written by hand, line by line, with a mark on each step. */
export default function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={i} className={s.ok === null ? "" : s.ok ? "right" : "wrong"} style={{ animationDelay: `${i * 0.06}s` }}>
          <i aria-label={s.ok === null ? "not marked" : s.ok ? "right" : "wrong"}>{s.ok === null ? i + 1 : s.ok ? <Check size={13} /> : <X size={13} />}</i>
          <Md text={s.text} />
          {s.note && s.note !== "(follows)" && <Md text={s.note} />}
          {s.note === "(follows)" && <small>right, but it goes on from the mistake above</small>}
        </li>
      ))}
    </ol>
  );
}
