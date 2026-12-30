import { countStatuses, STATUS_COLOUR, STATUSES, type BankQuestion, type Status } from "../banks";

/** Mastered, solved, started and to try again, as one bar. */
export function StatusBar({ qs }: { qs: BankQuestion[] }) {
  const c = countStatuses(qs);
  const n = qs.length || 1;
  return (
    <div className="progress status-bar" title={STATUSES.map((s) => `${c[s]} ${s}`).join(" · ")}>
      {(["mastered", "solved", "attempted", "review"] as Status[]).map((s) => (
        <i key={s} style={{ width: `${(100 * c[s]) / n}%`, background: STATUS_COLOUR[s] }} />
      ))}
    </div>
  );
}
